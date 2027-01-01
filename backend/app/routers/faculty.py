
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.models.database_models import Faculty
from app.schemas.faculty_schema import (
    FacultyCreate,
    FacultyUpdate,
    FacultyResponse,
    FacultyMutationResponse,
)


router = APIRouter(
    prefix="/faculty",
    tags=["Faculty"]
)


# GET ALL FACULTY
@router.get("/", response_model=list[FacultyResponse])
def get_faculty(db: Session = Depends(get_db)):
    return db.query(Faculty).all()


# GET FACULTY BY ID
@router.get("/{faculty_id}", response_model=FacultyResponse)
def get_faculty_by_id(
    faculty_id: int,
    db: Session = Depends(get_db)
):
    faculty = db.query(Faculty).filter(
        Faculty.id == faculty_id
    ).first()

    if not faculty:
        raise HTTPException(
            status_code=404,
            detail="Faculty member not found"
        )

    return faculty


# CREATE FACULTY
@router.post(
    "/",
    dependencies=[Depends(require_admin)],
    response_model=FacultyMutationResponse
)
def create_faculty(
    faculty_data: FacultyCreate,
    db: Session = Depends(get_db)
):
    existing = db.query(Faculty).filter(
        Faculty.employee_code == faculty_data.employee_code
    ).first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="Employee code already exists"
        )

    faculty = Faculty(
        employee_code=faculty_data.employee_code,
        full_name=faculty_data.full_name,
        email=faculty_data.email,
        phone=faculty_data.phone,
        designation=faculty_data.designation,
        specialization=faculty_data.specialization,
        availability_status=faculty_data.availability_status
    )

    db.add(faculty)
    db.commit()
    db.refresh(faculty)

    return {
        "message": "Faculty created successfully",
        "faculty": faculty
    }


# UPDATE FACULTY
@router.put(
    "/{faculty_id}",
    dependencies=[Depends(require_admin)],
    response_model=FacultyMutationResponse
)
def update_faculty(
    faculty_id: int,
    faculty_data: FacultyUpdate,
    db: Session = Depends(get_db)
):
    faculty = db.query(Faculty).filter(
        Faculty.id == faculty_id
    ).first()

    if not faculty:
        raise HTTPException(
            status_code=404,
            detail="Faculty member not found"
        )

    update_data = faculty_data.model_dump(exclude_unset=True)

    for field, value in update_data.items():
        setattr(faculty, field, value)

    db.commit()
    db.refresh(faculty)

    return {
        "message": "Faculty updated successfully",
        "faculty": faculty
    }


# DELETE FACULTY
@router.delete("/{faculty_id}")
def delete_faculty(
    faculty_id: int,
    db: Session = Depends(get_db),
    _user=Depends(require_admin),
):
    faculty = db.query(Faculty).filter(
        Faculty.id == faculty_id
    ).first()

    if not faculty:
        raise HTTPException(
            status_code=404,
            detail="Faculty member not found"
        )

    db.delete(faculty)
    db.commit()

    return {
        "message": "Faculty deleted successfully",
        "faculty_id": faculty_id
    }
