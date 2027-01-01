from pydantic import BaseModel


class CourseCreate(BaseModel):
    course_code: str
    course_name: str
    description: str | None = None
    total_training_hours: int | None = None
    required_lab_type: str | None = None
    required_equipment: str | None = None
    maximum_batch_size: int | None = None


class CourseUpdate(BaseModel):
    course_code: str | None = None
    course_name: str | None = None
    description: str | None = None
    total_training_hours: int | None = None
    required_lab_type: str | None = None
    required_equipment: str | None = None
    maximum_batch_size: int | None = None