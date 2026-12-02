from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..database import get_db, utc_now_iso
from ..realtime import ws_manager
from ..schemas import TaskCreate, TaskOut, TaskStatus, TaskStatusUpdate, TaskUpdate
from ..security import get_current_user, require_employer, require_virtual_hr

router = APIRouter(prefix="/tasks", tags=["tasks"])

TASK_SELECT = """
SELECT
    t.id,
    t.title,
    t.description,
    t.assigned_to_id,
    u.name AS assigned_person_name,
    t.due_date,
    t.status,
    t.progress_note,
    t.updated_at
FROM tasks t
JOIN users u ON u.id = t.assigned_to_id
"""


def _row_to_task(row) -> TaskOut:
    return TaskOut(
        id=row["id"],
        title=row["title"],
        description=row["description"],
        assigned_to_id=row["assigned_to_id"],
        assigned_person_name=row["assigned_person_name"],
        due_date=row["due_date"],
        status=row["status"],
        progress_note=row["progress_note"],
        updated_at=row["updated_at"],
    )


@router.get("", response_model=list[TaskOut])
def list_tasks(
    status_filter: TaskStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    current_user=Depends(get_current_user),
    db=Depends(get_db),
):
    conditions = []
    params: list = []

    if current_user["role"] == "employer":
        conditions.append("t.created_by_id = ?")
        params.append(current_user["id"])
    else:
        conditions.append("t.assigned_to_id = ?")
        params.append(current_user["id"])

    if status_filter:
        conditions.append("t.status = ?")
        params.append(status_filter)

    if search and search.strip():
        like = f"%{search.strip().lower()}%"
        conditions.append("(LOWER(t.title) LIKE ? OR LOWER(t.description) LIKE ? OR LOWER(u.name) LIKE ?)")
        params.extend([like, like, like])

    where_clause = " WHERE " + " AND ".join(conditions)
    rows = db.execute(f"{TASK_SELECT}{where_clause} ORDER BY t.id DESC", tuple(params)).fetchall()
    return [_row_to_task(r) for r in rows]


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskCreate, current_user=Depends(require_employer), db=Depends(get_db)):
    assignee = db.execute(
        "SELECT id FROM users WHERE id = ? AND role = 'virtual_hr'",
        (payload.assigned_to_id,),
    ).fetchone()
    if not assignee:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Assigned person must be a valid Virtual HR user.",
        )

    now = utc_now_iso()
    cur = db.execute(
        """
        INSERT INTO tasks (title, description, assigned_to_id, created_by_id, due_date, status, progress_note, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'Pending', '', ?, ?)
        """,
        (payload.title, payload.description, payload.assigned_to_id, current_user["id"], payload.due_date, now, now),
    )
    db.commit()
    ws_manager.notify("tasks")

    created = db.execute(f"{TASK_SELECT} WHERE t.id = ?", (cur.lastrowid,)).fetchone()
    return _row_to_task(created)


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(task_id: int, payload: TaskUpdate, current_user=Depends(require_employer), db=Depends(get_db)):
    existing = db.execute("SELECT id, created_by_id FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    if existing["created_by_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only edit tasks you created.")

    assignee = db.execute(
        "SELECT id FROM users WHERE id = ? AND role = 'virtual_hr'",
        (payload.assigned_to_id,),
    ).fetchone()
    if not assignee:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Assigned person must be a valid Virtual HR user.",
        )

    now = utc_now_iso()
    db.execute(
        """
        UPDATE tasks
        SET title = ?, description = ?, assigned_to_id = ?, due_date = ?, updated_at = ?
        WHERE id = ?
        """,
        (payload.title, payload.description, payload.assigned_to_id, payload.due_date, now, task_id),
    )
    db.commit()
    ws_manager.notify("tasks")

    updated = db.execute(f"{TASK_SELECT} WHERE t.id = ?", (task_id,)).fetchone()
    return _row_to_task(updated)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, current_user=Depends(require_employer), db=Depends(get_db)):
    existing = db.execute("SELECT id, created_by_id FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    if existing["created_by_id"] != current_user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete tasks you created.")

    db.execute("UPDATE interviews SET task_id = NULL WHERE task_id = ?", (task_id,))
    db.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    db.commit()
    ws_manager.notify("tasks")


@router.patch("/{task_id}/status", response_model=TaskOut)
def update_task_status(
    task_id: int,
    payload: TaskStatusUpdate,
    current_user=Depends(require_virtual_hr),
    db=Depends(get_db),
):
    existing = db.execute("SELECT id, assigned_to_id FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    if existing["assigned_to_id"] != current_user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only update tasks assigned to your Virtual HR account.",
        )

    now = utc_now_iso()
    db.execute(
        "UPDATE tasks SET status = ?, progress_note = ?, updated_at = ? WHERE id = ?",
        (payload.status, payload.progress_note, now, task_id),
    )
    db.commit()
    ws_manager.notify("tasks")

    updated = db.execute(f"{TASK_SELECT} WHERE t.id = ?", (task_id,)).fetchone()
    return _row_to_task(updated)
