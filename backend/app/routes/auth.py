from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import hmac
import logging
import os
import secrets
import smtplib

from fastapi import APIRouter, Depends, HTTPException, status

from ..config import get_settings
from ..database import get_db, utc_now_iso
from ..realtime import ws_manager
from ..schemas import (
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LoginResponse,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserOut,
)
from ..security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)

RESET_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
RESET_TTL_MINUTES = 15
MAX_RESET_ATTEMPTS = 5


def _hash_reset_code(email: str, code: str) -> str:
    secret = get_settings().jwt_secret_key
    normalized = code.replace("-", "").strip().upper()
    return hashlib.sha256(f"{secret}:{email}:{normalized}".encode("utf-8")).hexdigest()


def _generate_reset_code() -> str:
    raw = "".join(secrets.choice(RESET_ALPHABET) for _ in range(8))
    return f"{raw[:4]}-{raw[4:]}"


def _send_reset_email(recipient: str, code: str) -> bool:
    smtp_host = os.getenv("SMTP_HOST", "").strip()
    if not smtp_host:
        return False
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_password = os.getenv("SMTP_PASSWORD", "")
    smtp_from = os.getenv("SMTP_FROM", smtp_user or "no-reply@virtualhr.io")

    msg = EmailMessage()
    msg["Subject"] = "Virtual HR — Password Reset Code"
    msg["From"] = smtp_from
    msg["To"] = recipient
    msg.set_content(
        f"Your single-use password reset code is: {code}\n"
        f"This code expires in {RESET_TTL_MINUTES} minutes. If you did not request this reset, ignore this email."
    )

    with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
        server.starttls()
        if smtp_user:
            server.login(smtp_user, smtp_password)
        server.send_message(msg)
    return True


def _build_user_out(db, user_row) -> UserOut:
    uid = user_row["id"]
    role = user_row["role"]
    if role == "employer":
        task_rows = db.execute("SELECT status, COUNT(*) AS cnt FROM tasks WHERE created_by_id = ? GROUP BY status", (uid,)).fetchall()
        interviews_count = db.execute(
            """
            SELECT COUNT(*) FROM interviews i
            LEFT JOIN tasks t ON t.id = i.task_id
            WHERE i.task_id IS NULL OR t.created_by_id = ?
            """,
            (uid,),
        ).fetchone()[0]
        candidates_count = db.execute(
            """
            SELECT COUNT(DISTINCT i.candidate_id) FROM interviews i
            LEFT JOIN tasks t ON t.id = i.task_id
            WHERE i.task_id IS NULL OR t.created_by_id = ?
            """,
            (uid,),
        ).fetchone()[0]
        team_hr_count = db.execute("SELECT COUNT(*) FROM users WHERE role = 'virtual_hr'").fetchone()[0]
    else:
        task_rows = db.execute("SELECT status, COUNT(*) AS cnt FROM tasks WHERE assigned_to_id = ? GROUP BY status", (uid,)).fetchall()
        interviews_count = db.execute("SELECT COUNT(*) FROM interviews WHERE scheduled_by_id = ?", (uid,)).fetchone()[0]
        candidates_count = db.execute("SELECT COUNT(*) FROM candidates").fetchone()[0]
        team_hr_count = 0

    counts = {r["status"]: r["cnt"] for r in task_rows}
    pending_tasks_count = counts.get("Pending", 0)
    in_progress_tasks_count = counts.get("In Progress", 0)
    completed_tasks_count = counts.get("Completed", 0)
    tasks_count = pending_tasks_count + in_progress_tasks_count + completed_tasks_count

    return UserOut(
        id=uid,
        name=user_row["name"],
        email=user_row["email"],
        role=role,
        job_title=user_row["job_title"],
        phone=user_row["phone"],
        created_at=user_row["created_at"],
        tasks_count=tasks_count,
        pending_tasks_count=pending_tasks_count,
        in_progress_tasks_count=in_progress_tasks_count,
        completed_tasks_count=completed_tasks_count,
        candidates_count=candidates_count,
        interviews_count=interviews_count,
        team_hr_count=team_hr_count,
    )


@router.post("/register", response_model=LoginResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db=Depends(get_db)):
    existing = db.execute("SELECT id FROM users WHERE email = ?", (payload.email,)).fetchone()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    now = utc_now_iso()
    cur = db.execute(
        """
        INSERT INTO users (email, password_hash, name, role, job_title, phone, created_at)
        VALUES (?, ?, ?, ?, ?, '', ?)
        """,
        (payload.email, hash_password(payload.password), payload.name, payload.role, payload.job_title, now),
    )
    db.commit()

    created = db.execute(
        "SELECT id, email, name, role, job_title, phone, created_at FROM users WHERE id = ?",
        (cur.lastrowid,),
    ).fetchone()
    token = create_access_token(int(created["id"]), created["role"])
    return LoginResponse(access_token=token, user=_build_user_out(db, created))


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db=Depends(get_db)):
    user = db.execute(
        "SELECT id, email, password_hash, name, role, job_title, phone, created_at FROM users WHERE email = ?",
        (payload.email,),
    ).fetchone()

    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password. Check your credentials or use Forgot Password to reset access.",
        )

    token = create_access_token(int(user["id"]), user["role"])
    return LoginResponse(access_token=token, user=_build_user_out(db, user))


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(payload: ForgotPasswordRequest, db=Depends(get_db)):
    user = db.execute("SELECT id, email FROM users WHERE email = ?", (payload.email,)).fetchone()
    smtp_configured = bool(os.getenv("SMTP_HOST", "").strip())

    if not user:
        return ForgotPasswordResponse(
            message="If an account matches that email, a single-use verification code has been issued.",
            delivery_channel="email" if smtp_configured else "local_preview",
            verification_code=None,
            expires_in_minutes=RESET_TTL_MINUTES,
        )

    now_dt = datetime.now(timezone.utc).replace(microsecond=0)
    expires_dt = now_dt + timedelta(minutes=RESET_TTL_MINUTES)
    code = _generate_reset_code()
    token_hash = _hash_reset_code(user["email"], code)

    # Invalidate prior unused reset requests for this account before creating a fresh code.
    db.execute(
        "UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
        (now_dt.isoformat(), user["id"]),
    )
    db.execute(
        """
        INSERT INTO password_resets (user_id, token_hash, expires_at, attempts, used_at, created_at)
        VALUES (?, ?, ?, 0, NULL, ?)
        """,
        (user["id"], token_hash, expires_dt.isoformat(), now_dt.isoformat()),
    )
    db.commit()

    if smtp_configured:
        try:
            _send_reset_email(user["email"], code)
        except Exception as exc:
            logger.exception("SMTP reset delivery failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to deliver reset email right now. Please try again shortly.",
            )
        return ForgotPasswordResponse(
            message="A verification code has been sent to your email address. Enter it below within 15 minutes.",
            delivery_channel="email",
            verification_code=None,
            expires_in_minutes=RESET_TTL_MINUTES,
        )

    return ForgotPasswordResponse(
        message="No outbound mail server is configured on this host. Use the single-use verification code shown below within 15 minutes.",
        delivery_channel="local_preview",
        verification_code=code,
        expires_in_minutes=RESET_TTL_MINUTES,
    )


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db=Depends(get_db)):
    user = db.execute("SELECT id, email FROM users WHERE email = ?", (payload.email,)).fetchone()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code. Request a new reset code and try again.",
        )

    reset_row = db.execute(
        """
        SELECT id, token_hash, expires_at, attempts
        FROM password_resets
        WHERE user_id = ? AND used_at IS NULL
        ORDER BY id DESC
        LIMIT 1
        """,
        (user["id"],),
    ).fetchone()

    if not reset_row:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active reset request found. Request a new verification code.",
        )

    now_dt = datetime.now(timezone.utc).replace(microsecond=0)
    expires_dt = datetime.fromisoformat(reset_row["expires_at"])
    if now_dt > expires_dt:
        db.execute("UPDATE password_resets SET used_at = ? WHERE id = ?", (now_dt.isoformat(), reset_row["id"]))
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Request a new reset code.",
        )

    if reset_row["attempts"] >= MAX_RESET_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many invalid verification attempts. Request a new reset code.",
        )

    expected_hash = _hash_reset_code(user["email"], payload.verification_code)
    if not hmac.compare_digest(expected_hash, reset_row["token_hash"]):
        next_attempts = reset_row["attempts"] + 1
        db.execute("UPDATE password_resets SET attempts = ? WHERE id = ?", (next_attempts, reset_row["id"]))
        if next_attempts >= MAX_RESET_ATTEMPTS:
            db.execute("UPDATE password_resets SET used_at = ? WHERE id = ?", (now_dt.isoformat(), reset_row["id"]))
        db.commit()
        remaining = max(0, MAX_RESET_ATTEMPTS - next_attempts)
        detail = (
            "Too many invalid verification attempts. Request a new reset code."
            if remaining == 0
            else f"Verification code is incorrect ({remaining} attempt{'s' if remaining != 1 else ''} remaining)."
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)

    db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(payload.new_password), user["id"]))
    db.execute("UPDATE password_resets SET used_at = ? WHERE id = ?", (now_dt.isoformat(), reset_row["id"]))
    db.commit()
    return {"message": "Password reset complete. You can now sign in with your new password."}


@router.get("/me", response_model=UserOut)
def get_me(current_user=Depends(get_current_user), db=Depends(get_db)):
    return _build_user_out(db, current_user)


@router.patch("/profile", response_model=UserOut)
def update_profile(payload: ProfileUpdateRequest, current_user=Depends(get_current_user), db=Depends(get_db)):
    conflict = db.execute(
        "SELECT id FROM users WHERE email = ? AND id != ?",
        (payload.email, current_user["id"]),
    ).fetchone()
    if conflict:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Another account already uses this email.")

    new_password_hash = None
    if payload.new_password:
        user_auth = db.execute("SELECT password_hash FROM users WHERE id = ?", (current_user["id"],)).fetchone()
        if not user_auth or not verify_password(payload.current_password or "", user_auth["password_hash"]):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")
        new_password_hash = hash_password(payload.new_password)

    if new_password_hash:
        db.execute(
            "UPDATE users SET name = ?, email = ?, job_title = ?, phone = ?, password_hash = ? WHERE id = ?",
            (payload.name, payload.email, payload.job_title, payload.phone, new_password_hash, current_user["id"]),
        )
    else:
        db.execute(
            "UPDATE users SET name = ?, email = ?, job_title = ?, phone = ? WHERE id = ?",
            (payload.name, payload.email, payload.job_title, payload.phone, current_user["id"]),
        )
    db.commit()
    ws_manager.notify("profile")

    updated = db.execute(
        "SELECT id, email, name, role, job_title, phone, created_at FROM users WHERE id = ?",
        (current_user["id"],),
    ).fetchone()
    return _build_user_out(db, updated)
