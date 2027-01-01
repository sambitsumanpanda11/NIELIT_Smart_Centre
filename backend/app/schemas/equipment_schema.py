from datetime import date
from typing import Optional
from pydantic import BaseModel, Field, field_validator


ALLOWED_EQUIPMENT_STATUSES = {"Active", "Under Maintenance", "Inactive", "Retired"}
ALLOWED_EQUIPMENT_ROLES = {"WORKSTATION", "MASTER"}


class EquipmentCreate(BaseModel):
    asset_code: str = Field(..., min_length=2, max_length=50)
    equipment_name: str = Field(..., min_length=2, max_length=100)
    category: str = Field(..., min_length=2, max_length=50)
    brand: Optional[str] = Field(default=None, max_length=100)
    model: Optional[str] = Field(default=None, max_length=100)
    room_id: Optional[int] = None
    purchase_date: Optional[date] = None
    status: str = Field(default="Active", max_length=30)
    equipment_role: str = Field(default="WORKSTATION", max_length=20)
    cpu_model: Optional[str] = Field(default=None, max_length=120)
    cpu_cores: Optional[int] = Field(default=None, ge=1, le=256)
    cpu_boost_ghz: Optional[float] = Field(default=None, gt=0, le=10)
    ram_gb: Optional[int] = Field(default=None, ge=1, le=4096)
    storage_tb: Optional[float] = Field(default=None, gt=0, le=100)
    storage_type: Optional[str] = Field(default=None, max_length=30)
    gpu_spec: Optional[str] = Field(default=None, max_length=120)
    os_name: Optional[str] = Field(default=None, max_length=80)
    rack_code: Optional[str] = Field(default=None, max_length=30)
    u_start: Optional[int] = Field(default=None, ge=1, le=42)
    u_height: Optional[int] = Field(default=None, ge=1, le=42)

    @field_validator("asset_code", "equipment_name", "category")
    @classmethod
    def clean_required(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Field must be at least 2 characters.")
        return cleaned

    @field_validator("brand", "model")
    @classmethod
    def clean_optional(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        cleaned = (v or "Active").strip()
        if cleaned not in ALLOWED_EQUIPMENT_STATUSES:
            raise ValueError(
                f"Status must be one of: {', '.join(sorted(ALLOWED_EQUIPMENT_STATUSES))}."
            )
        return cleaned

    @field_validator("equipment_role")
    @classmethod
    def validate_equipment_role(cls, v: str) -> str:
        cleaned = (v or "WORKSTATION").strip().upper()
        if cleaned not in ALLOWED_EQUIPMENT_ROLES:
            raise ValueError(
                f"Equipment role must be one of: {', '.join(sorted(ALLOWED_EQUIPMENT_ROLES))}."
            )
        return cleaned


class EquipmentUpdate(BaseModel):
    asset_code: Optional[str] = Field(default=None, min_length=2, max_length=50)
    equipment_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    category: Optional[str] = Field(default=None, min_length=2, max_length=50)
    brand: Optional[str] = Field(default=None, max_length=100)
    model: Optional[str] = Field(default=None, max_length=100)
    room_id: Optional[int] = None
    purchase_date: Optional[date] = None
    status: Optional[str] = Field(default=None, max_length=30)
    equipment_role: Optional[str] = Field(default=None, max_length=20)
    cpu_model: Optional[str] = Field(default=None, max_length=120)
    cpu_cores: Optional[int] = Field(default=None, ge=1, le=256)
    cpu_boost_ghz: Optional[float] = Field(default=None, gt=0, le=10)
    ram_gb: Optional[int] = Field(default=None, ge=1, le=4096)
    storage_tb: Optional[float] = Field(default=None, gt=0, le=100)
    storage_type: Optional[str] = Field(default=None, max_length=30)
    gpu_spec: Optional[str] = Field(default=None, max_length=120)
    os_name: Optional[str] = Field(default=None, max_length=80)
    rack_code: Optional[str] = Field(default=None, max_length=30)
    u_start: Optional[int] = Field(default=None, ge=1, le=42)
    u_height: Optional[int] = Field(default=None, ge=1, le=42)

    @field_validator("asset_code", "equipment_name", "category")
    @classmethod
    def clean_text(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = " ".join(v.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Field must be at least 2 characters.")
        return cleaned

    @field_validator("brand", "model")
    @classmethod
    def clean_opt(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if cleaned not in ALLOWED_EQUIPMENT_STATUSES:
            raise ValueError(
                f"Status must be one of: {', '.join(sorted(ALLOWED_EQUIPMENT_STATUSES))}."
            )
        return cleaned

    @field_validator("equipment_role")
    @classmethod
    def validate_equipment_role(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip().upper()
        if cleaned not in ALLOWED_EQUIPMENT_ROLES:
            raise ValueError(
                f"Equipment role must be one of: {', '.join(sorted(ALLOWED_EQUIPMENT_ROLES))}."
            )
        return cleaned
