"""
VLSI Lab equipment inventory, board issue/return loans, and EDA software licences router.

Rules enforced:
- Only admins can view loan history and borrower names.
- Issuing a board that is faulty, inactive, or under maintenance is rejected (400).
- One active ISSUED loan per physical board (DB partial unique index + row lock).
- Loan history is never deleted (no DELETE endpoint; FK RESTRICT on equipment_loans).
- Software licences do NOT store status: Active / Expired is computed dynamically from
  expiry_date in Asia/Kolkata; with no expiry_date, status is "Not recorded".
- seats must be NULL or >= 0.
- Zero seeded records.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.core.deps import require_admin, require_authenticated
from app.database import get_db
from app.models.database_models import Equipment, EquipmentLoan, Room, SoftwareLicense

try:
    from zoneinfo import ZoneInfo
    IST_TZ = ZoneInfo("Asia/Kolkata")
except Exception:
    IST_TZ = timezone(timedelta(hours=5, minutes=30))

router = APIRouter(prefix="/vlsi-lab", tags=["VLSI Lab Inventory"])


def _now_ist() -> datetime:
    return datetime.now(IST_TZ).replace(tzinfo=None)


def _today_ist() -> date:
    return _now_ist().date()


def _is_admin(user) -> bool:
    role = str(getattr(user, "role", "") or "").lower()
    return "admin" in role


def _actor(user) -> str:
    return (
        getattr(user, "full_name", None)
        or getattr(user, "username", None)
        or f"user:{getattr(user, 'id', 'unknown')}"
    )


def _compute_license_status(expiry_date: Optional[date]) -> str:
    if expiry_date is None:
        return "Not recorded"
    return "Active" if expiry_date >= _today_ist() else "Expired"


def _serialize_license(lic: SoftwareLicense) -> dict:
    return {
        "id": lic.id,
        "room_id": lic.room_id,
        "tool_name": lic.tool_name,
        "vendor": lic.vendor,
        "license_type": lic.license_type,
        "seats": lic.seats,
        "expiry_date": lic.expiry_date.isoformat() if lic.expiry_date else None,
        "status": _compute_license_status(lic.expiry_date),
        "notes": lic.notes,
        "updated_at": lic.updated_at.isoformat() if lic.updated_at else None,
    }


def _serialize_loan(loan: EquipmentLoan, eq_map: dict[int, Equipment]) -> dict:
    eq = eq_map.get(loan.equipment_id)
    return {
        "id": loan.id,
        "equipment_id": loan.equipment_id,
        "asset_code": eq.asset_code if eq else None,
        "equipment_name": eq.equipment_name if eq else None,
        "room_id": loan.room_id,
        "issued_to": loan.issued_to,
        "purpose": loan.purpose,
        "issued_at": loan.issued_at.isoformat() if loan.issued_at else None,
        "returned_at": loan.returned_at.isoformat() if loan.returned_at else None,
        "status": loan.status,
        "performed_by": loan.performed_by,
        "notes": loan.notes,
    }


class BoardIssueRequest(BaseModel):
    issued_to: str = Field(..., min_length=1, max_length=120)
    purpose: Optional[str] = Field(default=None, max_length=200)
    notes: Optional[str] = Field(default=None, max_length=300)

    @field_validator("issued_to")
    @classmethod
    def clean_issued_to(cls, v: str) -> str:
        s = " ".join(v.strip().split())
        if not s:
            raise ValueError("Borrower name/ID is required.")
        return s


class BoardReturnRequest(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=300)


class SoftwareLicenseCreate(BaseModel):
    tool_name: str = Field(..., min_length=1, max_length=120)
    vendor: Optional[str] = Field(default=None, max_length=120)
    license_type: Optional[str] = Field(default=None, max_length=80)
    seats: Optional[int] = Field(default=None, ge=0)
    expiry_date: Optional[date] = None
    notes: Optional[str] = Field(default=None, max_length=300)

    @field_validator("tool_name")
    @classmethod
    def clean_tool(cls, v: str) -> str:
        s = " ".join(v.strip().split())
        if not s:
            raise ValueError("Tool name is required.")
        return s


class SoftwareLicenseUpdate(BaseModel):
    tool_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    vendor: Optional[str] = Field(default=None, max_length=120)
    license_type: Optional[str] = Field(default=None, max_length=80)
    seats: Optional[int] = Field(default=None, ge=0)
    expiry_date: Optional[date] = None
    notes: Optional[str] = Field(default=None, max_length=300)


@router.get("/{room_id}/overview")
def get_vlsi_overview(
    room_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_authenticated),
):
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")

    admin = _is_admin(current_user)
    eq_rows = (
        db.query(Equipment)
        .filter(Equipment.room_id == room_id)
        .order_by(Equipment.asset_code.asc(), Equipment.id.asc())
        .all()
    )
    eq_map = {e.id: e for e in eq_rows}

    active_loans = (
        db.query(EquipmentLoan)
        .filter(EquipmentLoan.room_id == room_id, EquipmentLoan.status == "ISSUED")
        .all()
    )
    active_by_eq = {l.equipment_id: l for l in active_loans}

    serialized_equipment = []
    for item in eq_rows:
        active_loan = active_by_eq.get(item.id)
        row = {
            "id": item.id,
            "asset_code": item.asset_code,
            "equipment_name": item.equipment_name,
            "category": item.category,
            "brand": item.brand,
            "model": item.model,
            "room_id": item.room_id,
            "purchase_date": item.purchase_date.isoformat() if item.purchase_date else None,
            "status": item.status or "Active",
            "equipment_role": item.equipment_role or "WORKSTATION",
            "ram_gb": item.ram_gb,
            "storage_tb": item.storage_tb,
            "storage_type": item.storage_type,
            "cpu_cores": item.cpu_cores,
            "cpu_boost_ghz": item.cpu_boost_ghz,
            "is_issued": active_loan is not None,
        }
        # Only admins can see borrower names and active loan metadata
        if admin and active_loan is not None:
            row["active_loan"] = {
                "id": active_loan.id,
                "issued_to": active_loan.issued_to,
                "purpose": active_loan.purpose,
                "issued_at": active_loan.issued_at.isoformat() if active_loan.issued_at else None,
            }
        serialized_equipment.append(row)

    loans = []
    if admin:
        all_loans = (
            db.query(EquipmentLoan)
            .filter(EquipmentLoan.room_id == room_id)
            .order_by(EquipmentLoan.issued_at.desc(), EquipmentLoan.id.desc())
            .all()
        )
        loans = [_serialize_loan(l, eq_map) for l in all_loans]

    licenses = (
        db.query(SoftwareLicense)
        .filter(SoftwareLicense.room_id == room_id)
        .order_by(SoftwareLicense.tool_name.asc(), SoftwareLicense.id.asc())
        .all()
    )

    return {
        "room": {
            "id": room.id,
            "room_number": room.room_number,
            "room_name": room.room_name,
            "capacity": room.capacity,
            "target_min_cpu_cores": room.target_min_cpu_cores,
            "target_min_cpu_boost_ghz": room.target_min_cpu_boost_ghz,
            "target_min_ram_gb": room.target_min_ram_gb,
            "target_min_storage_tb": room.target_min_storage_tb,
            "target_storage_type": room.target_storage_type,
            "target_gpu_note": room.target_gpu_note,
            "target_os_note": room.target_os_note,
        },
        "is_admin": admin,
        "equipment": serialized_equipment,
        "loans": loans,
        "licenses": [_serialize_license(lic) for lic in licenses],
        "timezone": "Asia/Kolkata",
    }


@router.get("/{room_id}/loans", dependencies=[Depends(require_admin)])
def list_vlsi_loans(room_id: int, db: Session = Depends(get_db)):
    eq_rows = db.query(Equipment).filter(Equipment.room_id == room_id).all()
    eq_map = {e.id: e for e in eq_rows}
    rows = (
        db.query(EquipmentLoan)
        .filter(EquipmentLoan.room_id == room_id)
        .order_by(EquipmentLoan.issued_at.desc(), EquipmentLoan.id.desc())
        .all()
    )
    return [_serialize_loan(l, eq_map) for l in rows]


@router.post("/{room_id}/boards/{equipment_id}/issue", status_code=201)
def issue_board(
    room_id: int,
    equipment_id: int,
    payload: BoardIssueRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_admin),
):
    item = (
        db.query(Equipment)
        .filter(Equipment.id == equipment_id, Equipment.room_id == room_id)
        .with_for_update()
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Equipment item not found in this room.")

    item_status = (item.status or "Active").strip().lower()
    if item_status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot issue '{item.asset_code}' because its status is '{item.status}'. Only Active boards can be issued.",
        )

    existing_loan = (
        db.query(EquipmentLoan)
        .filter(EquipmentLoan.equipment_id == equipment_id, EquipmentLoan.status == "ISSUED")
        .first()
    )
    if existing_loan is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"'{item.asset_code}' is already on loan to {existing_loan.issued_to}.",
        )

    loan = EquipmentLoan(
        equipment_id=item.id,
        room_id=room_id,
        issued_to=payload.issued_to,
        purpose=payload.purpose.strip() if payload.purpose else None,
        issued_at=_now_ist(),
        returned_at=None,
        status="ISSUED",
        performed_by=_actor(current_user),
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(loan)
    db.commit()
    db.refresh(loan)
    return {"message": f"Issued {item.asset_code}.", "loan": _serialize_loan(loan, {item.id: item})}


@router.post("/{room_id}/boards/{equipment_id}/return")
def return_board(
    room_id: int,
    equipment_id: int,
    payload: BoardReturnRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_admin),
):
    item = (
        db.query(Equipment)
        .filter(Equipment.id == equipment_id, Equipment.room_id == room_id)
        .with_for_update()
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Equipment item not found in this room.")

    loan = (
        db.query(EquipmentLoan)
        .filter(EquipmentLoan.equipment_id == equipment_id, EquipmentLoan.status == "ISSUED")
        .with_for_update()
        .first()
    )
    if loan is None:
        raise HTTPException(status_code=404, detail=f"'{item.asset_code}' is not currently on loan.")

    loan.status = "RETURNED"
    loan.returned_at = _now_ist()
    loan.performed_by = _actor(current_user)
    if payload.notes:
        loan.notes = (f"{loan.notes} | Return: {payload.notes.strip()}" if loan.notes else payload.notes.strip())[:300]
    db.commit()
    db.refresh(loan)
    return {"message": f"Returned {item.asset_code}.", "loan": _serialize_loan(loan, {item.id: item})}


@router.post("/{room_id}/licenses", status_code=201, dependencies=[Depends(require_admin)])
def create_license(
    room_id: int,
    payload: SoftwareLicenseCreate,
    db: Session = Depends(get_db),
):
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")

    lic = SoftwareLicense(
        room_id=room_id,
        tool_name=payload.tool_name,
        vendor=payload.vendor.strip() if payload.vendor else None,
        license_type=payload.license_type.strip() if payload.license_type else None,
        seats=payload.seats,
        expiry_date=payload.expiry_date,
        notes=payload.notes.strip() if payload.notes else None,
        updated_at=_now_ist(),
    )
    db.add(lic)
    db.commit()
    db.refresh(lic)
    return {"message": "Software licence created.", "license": _serialize_license(lic)}


@router.put("/{room_id}/licenses/{license_id}", dependencies=[Depends(require_admin)])
def update_license(
    room_id: int,
    license_id: int,
    payload: SoftwareLicenseUpdate,
    db: Session = Depends(get_db),
):
    lic = (
        db.query(SoftwareLicense)
        .filter(SoftwareLicense.id == license_id, SoftwareLicense.room_id == room_id)
        .first()
    )
    if lic is None:
        raise HTTPException(status_code=404, detail="Software licence not found.")

    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        if isinstance(v, str):
            v = v.strip() or None
        setattr(lic, k, v)
    lic.updated_at = _now_ist()
    db.commit()
    db.refresh(lic)
    return {"message": "Software licence updated.", "license": _serialize_license(lic)}
