from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.models.database_models import Course
from app.schemas.course_schema import CourseCreate, CourseUpdate


router = APIRouter(
    prefix="/courses",
    tags=["Courses"]
)


# GET ALL COURSES
@router.get("/")
def get_courses(db: Session = Depends(get_db)):

    courses = db.query(Course).all()

    return courses


# GET COURSE BY ID
@router.get("/{course_id}")
def get_course(
    course_id: int,
    db: Session = Depends(get_db)
):

    course = db.query(Course).filter(
        Course.id == course_id
    ).first()

    if not course:
        raise HTTPException(
            status_code=404,
            detail="Course not found"
        )

    return course


# CREATE COURSE
@router.post("/", dependencies=[Depends(require_admin)])
def create_course(
    course_data: CourseCreate,
    db: Session = Depends(get_db)
):

    existing = db.query(Course).filter(
        Course.course_code == course_data.course_code
    ).first()

    if existing:
        raise HTTPException(
            status_code=400,
            detail="Course code already exists"
        )

    course = Course(
        course_code=course_data.course_code,
        course_name=course_data.course_name,
        description=course_data.description,
        total_training_hours=course_data.total_training_hours,
        required_lab_type=course_data.required_lab_type,
        required_equipment=course_data.required_equipment,
        maximum_batch_size=course_data.maximum_batch_size
    )

    db.add(course)
    db.commit()
    db.refresh(course)

    return {
        "message": "Course created successfully",
        "course": course
    }


# UPDATE COURSE
@router.put("/{course_id}", dependencies=[Depends(require_admin)])
def update_course(
    course_id: int,
    course_data: CourseUpdate,
    db: Session = Depends(get_db)
):

    course = db.query(Course).filter(
        Course.id == course_id
    ).first()

    if not course:
        raise HTTPException(
            status_code=404,
            detail="Course not found"
        )

    update_data = course_data.model_dump(
        exclude_unset=True
    )

    for field, value in update_data.items():
        setattr(course, field, value)

    db.commit()
    db.refresh(course)

    return {
        "message": "Course updated successfully",
        "course": course
    }


# DELETE COURSE
@router.delete("/{course_id}", dependencies=[Depends(require_admin)])
def delete_course(
    course_id: int,
    db: Session = Depends(get_db)
):

    course = db.query(Course).filter(
        Course.id == course_id
    ).first()

    if not course:
        raise HTTPException(
            status_code=404,
            detail="Course not found"
        )

    db.delete(course)
    db.commit()

    return {
        "message": "Course deleted successfully",
        "course_id": course_id
    }