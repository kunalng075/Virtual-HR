from fastapi import APIRouter, Depends

from ..database import get_db
from ..schemas import VirtualHrUserOut
from ..security import require_employer

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/virtual-hr", response_model=list[VirtualHrUserOut])
def list_virtual_hr_users(_=Depends(require_employer), db=Depends(get_db)):
    rows = db.execute(
        "SELECT id, name, email, job_title FROM users WHERE role = 'virtual_hr' ORDER BY id ASC"
    ).fetchall()
    return [VirtualHrUserOut(id=r["id"], name=r["name"], email=r["email"], job_title=r["job_title"]) for r in rows]
