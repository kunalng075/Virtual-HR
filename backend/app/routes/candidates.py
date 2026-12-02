from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..database import get_db, utc_now_iso
from ..realtime import ws_manager
from ..schemas import CandidateCreate, CandidateOut, CandidateUpdate
from ..security import require_virtual_hr

router = APIRouter(prefix="/candidates", tags=["candidates"])

CANDIDATE_SELECT = """
SELECT
    c.id,
    c.name,
    c.contact_details,
    c.notes,
    COUNT(i.id) AS interviews_count
FROM candidates c
LEFT JOIN interviews i ON i.candidate_id = c.id
"""


@router.get("", response_model=list[CandidateOut])
def list_candidates(search: str | None = Query(default=None), _=Depends(require_virtual_hr), db=Depends(get_db)):
    if search and search.strip():
        like = f"%{search.strip().lower()}%"
        rows = db.execute(
            f"""
            {CANDIDATE_SELECT}
            WHERE LOWER(c.name) LIKE ? OR LOWER(c.contact_details) LIKE ?
            GROUP BY c.id
            ORDER BY c.id DESC
            """,
            (like, like),
        ).fetchall()
    else:
        rows = db.execute(f"{CANDIDATE_SELECT} GROUP BY c.id ORDER BY c.id DESC").fetchall()

    return [
        CandidateOut(
            id=r["id"],
            name=r["name"],
            contact_details=r["contact_details"],
            notes=r["notes"],
            interviews_count=r["interviews_count"],
        )
        for r in rows
    ]


@router.post("", response_model=CandidateOut, status_code=status.HTTP_201_CREATED)
def create_candidate(payload: CandidateCreate, _=Depends(require_virtual_hr), db=Depends(get_db)):
    now = utc_now_iso()
    cur = db.execute(
        "INSERT INTO candidates (name, contact_details, notes, created_at) VALUES (?, ?, ?, ?)",
        (payload.name, payload.contact_details, payload.notes, now),
    )
    db.commit()
    ws_manager.notify("candidates")
    return CandidateOut(
        id=int(cur.lastrowid),
        name=payload.name,
        contact_details=payload.contact_details,
        notes=payload.notes,
        interviews_count=0,
    )


@router.patch("/{candidate_id}", response_model=CandidateOut)
def update_candidate(candidate_id: int, payload: CandidateUpdate, _=Depends(require_virtual_hr), db=Depends(get_db)):
    existing = db.execute("SELECT id FROM candidates WHERE id = ?", (candidate_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found.")

    db.execute(
        "UPDATE candidates SET name = ?, contact_details = ?, notes = ? WHERE id = ?",
        (payload.name, payload.contact_details, payload.notes, candidate_id),
    )
    db.commit()
    ws_manager.notify("candidates")

    row = db.execute(f"{CANDIDATE_SELECT} WHERE c.id = ? GROUP BY c.id", (candidate_id,)).fetchone()
    return CandidateOut(
        id=row["id"],
        name=row["name"],
        contact_details=row["contact_details"],
        notes=row["notes"],
        interviews_count=row["interviews_count"],
    )


@router.delete("/{candidate_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_candidate(candidate_id: int, current_user=Depends(require_virtual_hr), db=Depends(get_db)):
    existing = db.execute("SELECT id FROM candidates WHERE id = ?", (candidate_id,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found.")

    other_hr_interviews = db.execute(
        "SELECT COUNT(*) FROM interviews WHERE candidate_id = ? AND scheduled_by_id != ?",
        (candidate_id, current_user["id"]),
    ).fetchone()[0]
    if other_hr_interviews > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete candidate because another HR user has scheduled interviews with them.",
        )

    db.execute(
        "DELETE FROM interview_messages WHERE interview_id IN (SELECT id FROM interviews WHERE candidate_id = ?)",
        (candidate_id,),
    )
    db.execute("DELETE FROM interviews WHERE candidate_id = ?", (candidate_id,))
    db.execute("DELETE FROM candidates WHERE id = ?", (candidate_id,))
    db.commit()
    ws_manager.notify("candidates")
