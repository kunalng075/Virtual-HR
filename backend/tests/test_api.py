from fastapi.testclient import TestClient
import pytest

from backend.app.main import create_app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_file = tmp_path / "test_virtualhr.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-pytest-only-32bytes")

    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


def _auth_headers(client: TestClient, email: str, password: str) -> dict[str, str]:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_health_auth_register_and_profile_flow(client: TestClient):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    assert client.get("/api/tasks").status_code == 401
    assert client.post("/api/auth/login", json={"email": "employer@virtualhr.io", "password": "wrong"}).status_code == 401

    # Reject malformed emails, weak passwords, and mismatched confirm_password
    for bad_email in ("not-an-email", "user@nodot", "bad..dot@example.com", "user@domain.c"):
        resp = client.post(
            "/api/auth/register",
            json={
                "name": "Bad Email",
                "email": bad_email,
                "password": "Password@123",
                "confirm_password": "Password@123",
                "role": "virtual_hr",
            },
        )
        assert resp.status_code == 422, f"Expected 422 for {bad_email}, got {resp.status_code}"

    for weak_pw in ("short1!", "lowercase123!", "UPPERCASE123!", "NoDigitsHere!", "NoSpecialChar123"):
        resp = client.post(
            "/api/auth/register",
            json={
                "name": "Weak PW",
                "email": "valid@company.com",
                "password": weak_pw,
                "confirm_password": weak_pw,
                "role": "virtual_hr",
            },
        )
        assert resp.status_code == 422, f"Expected 422 for weak password {weak_pw}"

    mismatch = client.post(
        "/api/auth/register",
        json={
            "name": "Mismatch User",
            "email": "valid@company.com",
            "password": "Password@123",
            "confirm_password": "Password@999",
            "role": "virtual_hr",
        },
    )
    assert mismatch.status_code == 422

    # Register a new Virtual HR user and reject duplicate email
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Jordan Lee",
            "email": "jordan@virtualhr.io",
            "password": "Password@123",
            "confirm_password": "Password@123",
            "role": "virtual_hr",
            "job_title": "Technical Recruiter",
        },
    )
    assert reg.status_code == 201
    reg_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    dup = client.post(
        "/api/auth/register",
        json={
            "name": "Jordan Duplicate",
            "email": "jordan@virtualhr.io",
            "password": "Password@123",
            "confirm_password": "Password@123",
            "role": "employer",
        },
    )
    assert dup.status_code == 409

    # Update profile fields and password
    upd = client.patch(
        "/api/auth/profile",
        headers=reg_headers,
        json={
            "name": "Jordan Lee-Updated",
            "email": "jordan.updated@virtualhr.io",
            "job_title": "Senior Recruiter",
            "phone": "+1-555-0199",
            "current_password": "Password@123",
            "new_password": "NewPassword@456",
            "confirm_password": "NewPassword@456",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Jordan Lee-Updated"
    assert upd.json()["phone"] == "+1-555-0199"

    assert (
        client.post("/api/auth/login", json={"email": "jordan.updated@virtualhr.io", "password": "NewPassword@456"}).status_code
        == 200
    )


def test_password_reset_flow_security_and_replay_protection(client: TestClient):
    # Register a fresh account
    reg = client.post(
        "/api/auth/register",
        json={
            "name": "Reset Tester",
            "email": "reset.user@company.com",
            "password": "InitialPass@123",
            "confirm_password": "InitialPass@123",
            "role": "employer",
        },
    )
    assert reg.status_code == 201

    # Unknown email returns safe generic response without leaking verification_code
    unknown = client.post("/api/auth/forgot-password", json={"email": "nobody@company.com"})
    assert unknown.status_code == 200
    assert unknown.json()["verification_code"] is None

    # Request reset code for valid user
    req = client.post("/api/auth/forgot-password", json={"email": "reset.user@company.com"})
    assert req.status_code == 200
    code = req.json()["verification_code"]
    assert code is not None

    # Wrong code fails cleanly with remaining attempts
    bad = client.post(
        "/api/auth/reset-password",
        json={
            "email": "reset.user@company.com",
            "verification_code": "WRONG-CODE",
            "new_password": "ResetStrong@999",
            "confirm_password": "ResetStrong@999",
        },
    )
    assert bad.status_code == 400

    # Weak or mismatched password on reset is rejected (422)
    weak = client.post(
        "/api/auth/reset-password",
        json={
            "email": "reset.user@company.com",
            "verification_code": code,
            "new_password": "weak",
            "confirm_password": "weak",
        },
    )
    assert weak.status_code == 422

    # Valid reset succeeds and single-use code cannot be replayed
    ok = client.post(
        "/api/auth/reset-password",
        json={
            "email": "reset.user@company.com",
            "verification_code": code,
            "new_password": "ResetStrong@999",
            "confirm_password": "ResetStrong@999",
        },
    )
    assert ok.status_code == 200

    replay = client.post(
        "/api/auth/reset-password",
        json={
            "email": "reset.user@company.com",
            "verification_code": code,
            "new_password": "AnotherPass@111",
            "confirm_password": "AnotherPass@111",
        },
    )
    assert replay.status_code == 400

    # Old password fails, new password logs in
    assert (
        client.post("/api/auth/login", json={"email": "reset.user@company.com", "password": "InitialPass@123"}).status_code
        == 401
    )
    assert (
        client.post("/api/auth/login", json={"email": "reset.user@company.com", "password": "ResetStrong@999"}).status_code
        == 200
    )


def test_full_task_candidate_interview_and_websocket_flow(client: TestClient):
    emp_headers = _auth_headers(client, "employer@virtualhr.io", "Employer@123")
    hr_headers = _auth_headers(client, "hr@virtualhr.io", "VirtualHR@123")

    hr_users = client.get("/api/users/virtual-hr", headers=emp_headers).json()
    assert len(hr_users) >= 1
    hr_id = hr_users[0]["id"]

    # Employer assigns, edits, filters, and monitors tasks
    created_task = client.post(
        "/api/tasks",
        headers=emp_headers,
        json={
            "title": "Screen React Engineers",
            "description": "Shortlist frontend applicants.",
            "assigned_to_id": hr_id,
            "due_date": "2026-12-15",
        },
    )
    assert created_task.status_code == 201
    task = created_task.json()
    assert task["status"] == "Pending"

    edited_task = client.patch(
        f"/api/tasks/{task['id']}",
        headers=emp_headers,
        json={
            "title": "Screen Senior React Engineers",
            "description": "Shortlist and coordinate first rounds.",
            "assigned_to_id": hr_id,
            "due_date": "2026-12-16",
        },
    )
    assert edited_task.status_code == 200
    assert edited_task.json()["title"] == "Screen Senior React Engineers"

    # Virtual HR updates task status + progress note
    upd = client.patch(
        f"/api/tasks/{task['id']}/status",
        headers=hr_headers,
        json={"status": "In Progress", "progress_note": "Reviewed 8 portfolios so far."},
    )
    assert upd.status_code == 200
    assert upd.json()["progress_note"] == "Reviewed 8 portfolios so far."

    # Query filters work on GET /api/tasks
    assert len(client.get("/api/tasks?status=In%20Progress&search=Senior", headers=emp_headers).json()) == 1
    assert len(client.get("/api/tasks?status=Completed", headers=emp_headers).json()) == 0

    # Virtual HR manages candidates
    cand_resp = client.post(
        "/api/candidates",
        headers=hr_headers,
        json={"name": "Priya Nair", "contact_details": "priya@example.com", "notes": "5 yrs React"},
    )
    assert cand_resp.status_code == 201
    cand = cand_resp.json()

    cand_alt = client.post(
        "/api/candidates",
        headers=hr_headers,
        json={"name": "Rohan Verma", "contact_details": "rohan@example.com", "notes": "Full-stack"},
    ).json()

    cand_upd = client.patch(
        f"/api/candidates/{cand['id']}",
        headers=hr_headers,
        json={"name": "Priya Nair", "contact_details": "priya.nair@example.com", "notes": "6 yrs React"},
    )
    assert cand_upd.status_code == 200
    assert cand_upd.json()["notes"] == "6 yrs React"

    # Virtual HR schedules interview, edits all fields, exchanges messages, and verifies Employer visibility
    int_resp = client.post(
        "/api/interviews",
        headers=hr_headers,
        json={
            "candidate_id": cand["id"],
            "task_id": task["id"],
            "interview_date": "2026-12-17",
            "interview_time": "14:00",
            "interview_mode": "Video",
            "notes": "First technical screen",
        },
    )
    assert int_resp.status_code == 201
    interview = int_resp.json()
    assert interview["candidate_contact"] == "priya.nair@example.com"

    # Edit scheduled interview (date, time, mode, status, notes, candidate, and detaching linked task)
    int_full_edit = client.patch(
        f"/api/interviews/{interview['id']}",
        headers=hr_headers,
        json={
            "candidate_id": cand_alt["id"],
            "task_id": None,
            "interview_date": "2026-12-18",
            "interview_time": "16:30",
            "interview_mode": "Voice",
            "status": "In Progress",
            "notes": "Rescheduled with senior candidate",
        },
    )
    assert int_full_edit.status_code == 200
    edited_int = int_full_edit.json()
    assert edited_int["candidate_id"] == cand_alt["id"]
    assert edited_int["candidate_name"] == "Rohan Verma"
    assert edited_int["task_id"] is None
    assert edited_int["interview_date"] == "2026-12-18"
    assert edited_int["interview_time"] == "16:30"
    assert edited_int["interview_mode"] == "Voice"
    assert edited_int["status"] == "In Progress"

    # Candidate deletion cleanly deletes unlinked Priya directly (204)
    assert client.delete(f"/api/candidates/{cand['id']}", headers=hr_headers).status_code == 204
    assert all(c["id"] != cand["id"] for c in client.get("/api/candidates", headers=hr_headers).json())

    # Post and read interview messages from both Virtual HR and Employer
    msg1 = client.post(
        f"/api/interviews/{interview['id']}/messages",
        headers=hr_headers,
        json={"body": "Candidate joined the voice session."},
    )
    assert msg1.status_code == 201
    msgs_emp = client.get(f"/api/interviews/{interview['id']}/messages", headers=emp_headers)
    assert msgs_emp.status_code == 200
    assert len(msgs_emp.json()) == 1

    # Re-link task & mark Completed
    int_upd = client.patch(
        f"/api/interviews/{interview['id']}",
        headers=hr_headers,
        json={"task_id": task["id"], "status": "Completed", "notes": "Strong architecture skills."},
    )
    assert int_upd.status_code == 200
    assert int_upd.json()["status"] == "Completed"
    assert int_upd.json()["task_id"] == task["id"]

    # Interview query filters & coordinator metadata work for Employer
    filtered_interviews = client.get("/api/interviews?mode=Voice&status=Completed&search=Senior", headers=emp_headers).json()
    assert len(filtered_interviews) == 1
    assert filtered_interviews[0]["scheduled_by_name"] != ""
    assert len(client.get("/api/interviews?mode=Chat", headers=emp_headers).json()) == 0

    # Role-specific workspace summary metrics on /api/auth/me
    emp_me = client.get("/api/auth/me", headers=emp_headers).json()
    hr_me = client.get("/api/auth/me", headers=hr_headers).json()
    assert emp_me["in_progress_tasks_count"] == 1
    assert emp_me["team_hr_count"] >= 1
    assert emp_me["interviews_count"] == 1
    assert hr_me["candidates_count"] == 1
    assert hr_me["interviews_count"] == 1

    # WebSocket connection authenticates valid JWT + Employer/HR exchange interview chat messages smoothly
    emp_token = client.post("/api/auth/login", json={"email": "employer@virtualhr.io", "password": "Employer@123"}).json()["access_token"]
    with client.websocket_connect(f"/api/ws?token={emp_token}") as ws:
        assert ws is not None
        emp_msg = client.post(
            f"/api/interviews/{interview['id']}/messages",
            headers=emp_headers,
            json={"body": "Employer joined the interview chat room."},
        )
        assert emp_msg.status_code == 201
        ws_event = ws.receive_json()
        assert ws_event["type"] == "interviews"
        thread = client.get(f"/api/interviews/{interview['id']}/messages", headers=hr_headers).json()
        assert len(thread) == 2
        assert thread[-1]["body"] == "Employer joined the interview chat room."

    # Deleting candidate with scheduled interview removes candidate AND interview from both HR and Employer views
    assert client.delete(f"/api/candidates/{cand_alt['id']}", headers=hr_headers).status_code == 204
    assert len(client.get("/api/interviews", headers=emp_headers).json()) == 0
    assert len(client.get("/api/interviews", headers=hr_headers).json()) == 0
    assert len(client.get("/api/candidates", headers=hr_headers).json()) == 0

    # Also verify direct interview deletion workflow + subsequent candidate deletion
    cand2 = client.post(
        "/api/candidates",
        headers=hr_headers,
        json={"name": "Meera Iyer", "contact_details": "meera@example.com", "notes": "Backend"},
    ).json()
    int2 = client.post(
        "/api/interviews",
        headers=hr_headers,
        json={
            "candidate_id": cand2["id"],
            "interview_date": "2026-12-19",
            "interview_time": "11:00",
            "interview_mode": "Chat",
            "notes": "Screening chat",
        },
    ).json()
    assert client.delete(f"/api/interviews/{int2['id']}", headers=hr_headers).status_code == 204
    cands_after = client.get("/api/candidates", headers=hr_headers).json()
    assert cands_after[0]["interviews_count"] == 0
    assert len(client.get("/api/interviews", headers=emp_headers).json()) == 0
    assert client.delete(f"/api/candidates/{cand2['id']}", headers=hr_headers).status_code == 204
    assert client.delete(f"/api/tasks/{task['id']}", headers=emp_headers).status_code == 204


def test_role_isolation_validation_and_persistence(tmp_path, monkeypatch):
    from backend.app.database import init_db

    db_file = tmp_path / "persist.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-pytest-only-32bytes")

    with TestClient(create_app()) as c1:
        emp_headers = _auth_headers(c1, "employer@virtualhr.io", "Employer@123")
        hr_headers = _auth_headers(c1, "hr@virtualhr.io", "VirtualHR@123")
        hr_id = c1.get("/api/users/virtual-hr", headers=emp_headers).json()[0]["id"]

        assert c1.get("/api/candidates", headers=emp_headers).status_code == 403
        assert (
            c1.post(
                "/api/tasks",
                headers=hr_headers,
                json={"title": "X", "description": "Y", "assigned_to_id": hr_id, "due_date": "2026-12-20"},
            ).status_code
            == 403
        )
        assert (
            c1.post(
                "/api/tasks",
                headers=emp_headers,
                json={"title": "   ", "description": "Valid", "assigned_to_id": hr_id, "due_date": "2026-12-20"},
            ).status_code
            == 422
        )

        created = c1.post(
            "/api/tasks",
            headers=emp_headers,
            json={"title": "Persist Task", "description": "Check restart", "assigned_to_id": hr_id, "due_date": "2026-12-20"},
        )
        assert created.status_code == 201

    init_db()
    with TestClient(create_app()) as c2:
        emp_headers = _auth_headers(c2, "employer@virtualhr.io", "Employer@123")
        assert any(t["title"] == "Persist Task" for t in c2.get("/api/tasks", headers=emp_headers).json())


def test_spa_static_serving_when_built(client: TestClient):
    from backend.app.main import FRONTEND_DIST

    if not FRONTEND_DIST.is_dir():
        pytest.skip("frontend/dist not built")

    home = client.get("/")
    assert home.status_code == 200
    assert "text/html" in home.headers["content-type"]

    profile_route = client.get("/profile")
    assert profile_route.status_code == 200
    assert "text/html" in profile_route.headers["content-type"]

    assert client.get("/api/nonexistent").status_code == 404
