from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.models.database_models import Batch, Faculty
from app.schemas.batch_schema import BatchCreate, BatchUpdate


router = APIRouter(
    prefix="/batches",
    tags=["Batches"]
)


# GET ALL BATCHES
@router.get("/")
def get_batches(db: Session = Depends(get_db)):

    batches = db.query(Batch).all()

    return batches


# GET BATCH BY ID
@router.get("/{batch_id}")
def get_batch(
    batch_id: int,
    db: Session = Depends(get_db)
):

    batch = db.query(Batch).filter(
        Batch.id == batch_id
    ).first()

    if not batch:
        raise HTTPException(
            status_code=404,
            detail="Batch not found"
        )

    return batch


# CREATE BATCH
@router.post("/", dependencies=[Depends(require_admin)])
def create_batch(
    batch_data: BatchCreate,
    db: Session = Depends(get_db)
):

    existing = db.query(Batch).filter(
        Batch.batch_code == batch_data.batch_code
    ).first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="Batch code already exists"
        )

    if batch_data.faculty_id is not None:
        if not db.query(Faculty).filter(Faculty.id == batch_data.faculty_id).first():
            raise HTTPException(status_code=404, detail="Assigned faculty member not found")

    batch = Batch(
        batch_code=batch_data.batch_code,
        course_id=batch_data.course_id,
        room_id=batch_data.room_id,
        faculty_id=batch_data.faculty_id,
        batch_name=batch_data.batch_name,
        student_count=batch_data.student_count,
        start_date=batch_data.start_date,
        end_date=batch_data.end_date,
        status=batch_data.status
    )

    db.add(batch)
    db.commit()
    db.refresh(batch)

    return {
        "message": "Batch created successfully",
        "batch": batch
    }


# UPDATE BATCH
@router.put("/{batch_id}", dependencies=[Depends(require_admin)])
def update_batch(
    batch_id: int,
    batch_data: BatchUpdate,
    db: Session = Depends(get_db)
):

    batch = db.query(Batch).filter(
        Batch.id == batch_id
    ).first()

    if not batch:
        raise HTTPException(
            status_code=404,
            detail="Batch not found"
        )

    update_data = batch_data.model_dump(
        exclude_unset=True
    )

    if "faculty_id" in update_data and update_data["faculty_id"] is not None:
        if not db.query(Faculty).filter(Faculty.id == update_data["faculty_id"]).first():
            raise HTTPException(status_code=404, detail="Assigned faculty member not found")

    for field, value in update_data.items():
        setattr(batch, field, value)

    db.commit()
    db.refresh(batch)

    return {
        "message": "Batch updated successfully",
        "batch": batch
    }


# DELETE BATCH
@router.delete("/{batch_id}", dependencies=[Depends(require_admin)])
def delete_batch(
    batch_id: int,
    db: Session = Depends(get_db)
):

    batch = db.query(Batch).filter(
        Batch.id == batch_id
    ).first()

    if not batch:
        raise HTTPException(
            status_code=404,
            detail="Batch not found"
        )

    db.delete(batch)
    db.commit()

    return {
        "message": "Batch deleted successfully",
        "batch_id": batch_id
    }