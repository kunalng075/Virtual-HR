from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..database import get_db, utc_now_iso
from ..realtime import ws_manager
from ..schemas import (
    InterviewCreate,
    InterviewMessageCreate,
    InterviewMessageOut,
    InterviewMode,
    InterviewOut,
    InterviewStatus,
    InterviewUpdate,
)
from ..security import get_current_user, require_virtual_hr

router = APIRouter(prefix="/interviews", tags=["interviews"])

INTERVIEW_SELECT = """
SELECT
    i.id,
    i.candidate_id,
    c.name AS candidate_name,
    c.contact_details AS candidate_contact,
    i.task_id,
    t.title AS task_title,
    i.scheduled_by_id,
    u.name AS scheduled_by_name,
    t.created_by_id AS task_created_by_id,
    i.interview_date,
    i.interview_time,
    i.interview_mode,
    i.status,
    i.notes,
    i.updated_at
FROM interviews i
JOIN candidates c ON c.id = i.candidate_id
JOIN users u ON u.id = i.scheduled_by_id
LEFT JOIN tasks t ON t.id = i.task_id
"""


def _row_to_interview(row) -> InterviewOut:
    return InterviewOut(
        id=row["id"],
        candidate_id=row["candidate_id"],
        candidate_name=row["candidate_name"],
        candidate_contact=row["candidate_contact"],
        task_id=row["task_id"],
        task_title=row["task_title"],
        scheduled_by_name=row["scheduled_by_name"],
        interview_date=row["interview_date"],
        interview_time=row["interview_time"],
        interview_mode=row["interview_mode"],
        status=row["status"],
        notes=row["notes"],
        updated_at=row["updated_at"],
    )


def _check_interview_access(row, current_user) -> None:
    if current_user["role"] == "virtual_hr":
        if row["scheduled_by_id"] != current_user["id"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this interview.")
    elif row["task_id"] is not None and row["task_created_by_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this interview.")


@router.get("", response_model=list[InterviewOut])
def list_interviews(
    mode: InterviewMode | None = Query(default=None),
    interview_status: InterviewStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    current_user=Depends(get_current_user),
    db=Depends(get_db),
):
    conditions = []
    params: list = []

    if current_user["role"] == "virtual_hr":
        conditions.append("i.scheduled_by_id = ?")
        params.append(current_user["id"])
    else:
        conditions.append("(i.task_id IS NULL OR t.created_by_id = ?)")
        params.append(current_user["id"])

    if mode:
        conditions.append("i.interview_mode = ?")
        params.append(mode)

    if interview_status:
        conditions.append("i.status = ?")
        params.append(interview_status)

    if search and search.strip():
        like = f"%{search.strip().lower()}%"
        conditions.append(
            "(LOWER(c.name) LIKE ? OR LOWER(c.contact_details) LIKE ? OR LOWER(i.notes) LIKE ? OR LOWER(COALESCE(t.title, '')) LIKE ? OR LOWER(u.name) LIKE ?)"
        )
        params.extend([like, like, like, like, like])

    where_clause = " WHERE " + " AND ".join(conditions)
    rows = db.execute(f"{INTERVIEW_SELECT}{where_clause} ORDER BY i.id DESC", tuple(params)).fetchall()
    return [_row_to_interview(r) for r in rows]


@router.post("", response_model=InterviewOut, status_code=status.HTTP_201_CREATED)
def create_interview(payload: InterviewCreate, current_user=Depends(require_virtual_hr), db=Depends(get_db)):
    candidate = db.execute("SELECT id FROM candidates WHERE id = ?", (payload.candidate_id,)).fetchone()
    if not candidate:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found.")

    if payload.task_id is not None:
        task = db.execute("SELECT id, assigned_to_id FROM tasks WHERE id = ?", (payload.task_id,)).fetchone()
        if not task:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked task not found.")
        if task["assigned_to_id"] != current_user["id"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You can only link interviews to tasks assigned to your account.",
            )

    now = utc_now_iso()
    cur = db.execute(
        """
        INSERT INTO interviews (candidate_id, scheduled_by_id, task_id, interview_date, interview_time, interview_mode, status, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'Scheduled', ?, ?, ?)
        """,
        (
            payload.candidate_id,
            current_user["id"],
            payload.task_id,
            payload.interview_date,
            payload.interview_time,
            payload.interview_mode,
            payload.notes,
            now,
            now,
        ),
    )
    db.commit()
    ws_manager.notify("interviews")

    created = db.execute(f"{INTERVIEW_SELECT} WHERE i.id = ?", (cur.lastrowid,)).fetchone()
    return _row_to_interview(created)


@router.patch("/{interview_id}", response_model=InterviewOut)
def update_interview(
    interview_id: int,
    payload: InterviewUpdate,
    current_user=Depends(require_virtual_hr),
    db=Depends(get_db),
):
    existing = db.execute(
        """
        SELECT id, candidate_id, task_id, scheduled_by_id, interview_date, interview_time, interview_mode, status, notes
        FROM interviews
        WHERE id = ?
        """,
        (interview_id,),
    ).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview not found.")
    if existing["scheduled_by_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only update interviews you scheduled.")

    next_candidate_id = existing["candidate_id"]
    if payload.candidate_id is not None:
        candidate = db.execute("SELECT id FROM candidates WHERE id = ?", (payload.candidate_id,)).fetchone()
        if not candidate:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found.")
        next_candidate_id = payload.candidate_id

    next_task_id = existing["task_id"]
    if "task_id" in payload.model_fields_set:
        if payload.task_id is not None:
            task = db.execute("SELECT id, assigned_to_id FROM tasks WHERE id = ?", (payload.task_id,)).fetchone()
            if not task:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked task not found.")
            if task["assigned_to_id"] != current_user["id"]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You can only link interviews to tasks assigned to your account.",
                )
        next_task_id = payload.task_id

    now = utc_now_iso()
    db.execute(
        """
        UPDATE interviews
        SET candidate_id = ?, task_id = ?, interview_date = ?, interview_time = ?, interview_mode = ?, status = ?, notes = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            next_candidate_id,
            next_task_id,
            payload.interview_date if payload.interview_date is not None else existing["interview_date"],
            payload.interview_time if payload.interview_time is not None else existing["interview_time"],
            payload.interview_mode if payload.interview_mode is not None else existing["interview_mode"],
            payload.status if payload.status is not None else existing["status"],
            payload.notes if payload.notes is not None else existing["notes"],
            now,
            interview_id,
        ),
    )
    db.commit()
    ws_manager.notify("interviews")

    updated = db.execute(f"{INTERVIEW_SELECT} WHERE i.id = ?", (interview_id,)).fetchone()
    return _row_to_interview(updated)


@router.delete("/{interview_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_interview(interview_id: int, current_user=Depends(require_virtual_hr), db=Depends(get_db)):
    existing = db.execute("SELECT id, scheduled_by_id FROM interviews WHERE id = ?", (interview_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview not found.")
    if existing["scheduled_by_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete interviews you scheduled.")

    db.execute("DELETE FROM interview_messages WHERE interview_id = ?", (interview_id,))
    db.execute("DELETE FROM interviews WHERE id = ?", (interview_id,))
    db.commit()
    ws_manager.notify("interviews")


@router.get("/{interview_id}/messages", response_model=list[InterviewMessageOut])
def list_interview_messages(interview_id: int, current_user=Depends(get_current_user), db=Depends(get_db)):
    row = db.execute(f"{INTERVIEW_SELECT} WHERE i.id = ?", (interview_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview not found.")
    _check_interview_access(row, current_user)

    msgs = db.execute(
        "SELECT id, interview_id, sender_id, sender_name, body, created_at FROM interview_messages WHERE interview_id = ? ORDER BY id ASC",
        (interview_id,),
    ).fetchall()
    return [
        InterviewMessageOut(
            id=m["id"],
            interview_id=m["interview_id"],
            sender_id=m["sender_id"],
            sender_name=m["sender_name"],
            body=m["body"],
            created_at=m["created_at"],
        )
        for m in msgs
    ]


@router.post("/{interview_id}/messages", response_model=InterviewMessageOut, status_code=status.HTTP_201_CREATED)
def post_interview_message(
    interview_id: int,
    payload: InterviewMessageCreate,
    current_user=Depends(get_current_user),
    db=Depends(get_db),
):
    row = db.execute(f"{INTERVIEW_SELECT} WHERE i.id = ?", (interview_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Interview not found.")
    _check_interview_access(row, current_user)

    now = utc_now_iso()
    cur = db.execute(
        """
        INSERT INTO interview_messages (interview_id, sender_id, sender_name, body, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (interview_id, current_user["id"], current_user["name"], payload.body, now),
    )
    db.execute("UPDATE interviews SET updated_at = ? WHERE id = ?", (now, interview_id))
    db.commit()
    ws_manager.notify("interviews")

    return InterviewMessageOut(
        id=int(cur.lastrowid),
        interview_id=interview_id,
        sender_id=current_user["id"],
        sender_name=current_user["name"],
        body=payload.body,
        created_at=now,
    )
