from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.models.database_models import Equipment, EquipmentLoan, Room
from app.schemas.equipment_schema import EquipmentCreate, EquipmentUpdate



def _validate_rack_placement(
    db: Session,
    room_id: Optional[int],
    rack_code: Optional[str],
    u_start: Optional[int],
    u_height: Optional[int],
    exclude_equipment_id: Optional[int] = None,
) -> Optional[str]:
    """
    Validate rack_code, u_start, and u_height:
    - All three must be filled or all three empty (None/blank).
    - 1 <= u_start <= 42, 1 <= u_height <= 42, u_start + u_height - 1 <= 42.
    - No overlapping U ranges in the same rack (and same room).
    Returns normalized uppercase rack_code or None.
    """
    clean_rack = rack_code.strip().upper() if isinstance(rack_code, str) and rack_code.strip() else None
    provided = [clean_rack is not None, u_start is not None, u_height is not None]
    if any(provided) and not all(provided):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="rack_code, u_start, and u_height must all be filled together or all left empty.",
        )
    if not any(provided):
        return None

    if u_start < 1 or u_start > 42 or u_height < 1 or u_height > 42:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="u_start and u_height must be between 1 and 42.",
        )
    u_end = u_start + u_height - 1
    if u_end > 42:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Rack unit range U{u_start}-U{u_end} exceeds rack limit U42.",
        )

    query = db.query(Equipment).filter(
        Equipment.room_id == room_id,
        Equipment.rack_code.ilike(clean_rack),
        Equipment.u_start.isnot(None),
        Equipment.u_height.isnot(None),
    )
    if exclude_equipment_id is not None:
        query = query.filter(Equipment.id != exclude_equipment_id)

    for other in query.all():
        other_start = other.u_start
        other_end = other.u_start + other.u_height - 1
        if u_start <= other_end and other_start <= u_end:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Rack position {clean_rack} U{u_start}-U{u_end} overlaps with "
                    f"{other.asset_code} ({other.equipment_name}) occupying U{other_start}-U{other_end}."
                ),
            )
    return clean_rack


router = APIRouter(
    prefix="/equipment",
    tags=["Equipment & Assets"],
)


def _serialize_equipment(item: Equipment, room_lookup: dict[int, Room]) -> dict:
    room = room_lookup.get(item.room_id) if item.room_id else None
    return {
        "id": item.id,
        "asset_code": item.asset_code,
        "equipment_name": item.equipment_name,
        "category": item.category,
        "brand": item.brand,
        "model": item.model,
        "room_id": item.room_id,
        "room_number": room.room_number if room else None,
        "room_name": room.room_name if room else None,
        "purchase_date": item.purchase_date.isoformat() if item.purchase_date else None,
        "status": item.status or "Active",
        "equipment_role": item.equipment_role or "WORKSTATION",
        "rack_code": item.rack_code,
        "u_start": item.u_start,
        "u_height": item.u_height,
        "created_at": item.created_at.isoformat() if item.created_at else None,
    }


@router.get("")
@router.get("/", include_in_schema=False)
def get_equipment(
    room_id: Optional[int] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Equipment)

    if room_id is not None:
        query = query.filter(Equipment.room_id == room_id)
    if category and category.strip() and category.lower() != "all":
        query = query.filter(Equipment.category.ilike(category.strip()))
    if status_filter and status_filter.strip() and status_filter.lower() != "all":
        query = query.filter(Equipment.status.ilike(status_filter.strip()))
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Equipment.asset_code.ilike(term),
                Equipment.equipment_name.ilike(term),
                Equipment.category.ilike(term),
                Equipment.brand.ilike(term),
                Equipment.model.ilike(term),
            )
        )

    items = query.order_by(Equipment.asset_code.asc(), Equipment.id.asc()).all()
    rooms = db.query(Room).all()
    room_lookup = {r.id: r for r in rooms}
    return [_serialize_equipment(item, room_lookup) for item in items]


@router.get("/{equipment_id}")
def get_equipment_by_id(equipment_id: int, db: Session = Depends(get_db)):
    item = db.query(Equipment).filter(Equipment.id == equipment_id).first()
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Equipment asset not found.",
        )
    rooms = db.query(Room).all()
    room_lookup = {r.id: r for r in rooms}
    return _serialize_equipment(item, room_lookup)


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)])
@router.post("/", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)], include_in_schema=False)
def create_equipment(payload: EquipmentCreate, db: Session = Depends(get_db)):
    existing = (
        db.query(Equipment)
        .filter(Equipment.asset_code.ilike(payload.asset_code.strip()))
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Asset code '{payload.asset_code}' already exists.",
        )

    if payload.room_id is not None:
        room = db.query(Room).filter(Room.id == payload.room_id).first()
        if not room:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned room/lab does not exist.",
            )

    clean_rack = _validate_rack_placement(
        db=db,
        room_id=payload.room_id,
        rack_code=payload.rack_code,
        u_start=payload.u_start,
        u_height=payload.u_height,
    )

    item = Equipment(
        asset_code=payload.asset_code,
        equipment_name=payload.equipment_name,
        category=payload.category,
        brand=payload.brand,
        model=payload.model,
        room_id=payload.room_id,
        purchase_date=payload.purchase_date,
        status=payload.status,
        equipment_role=payload.equipment_role,
        rack_code=clean_rack,
        u_start=payload.u_start if clean_rack else None,
        u_height=payload.u_height if clean_rack else None,
    )
    db.add(item)
    db.commit()
    db.refresh(item)

    rooms = db.query(Room).all()
    room_lookup = {r.id: r for r in rooms}
    return {
        "message": "Equipment asset created successfully.",
        "equipment": _serialize_equipment(item, room_lookup),
    }


@router.put("/{equipment_id}", dependencies=[Depends(require_admin)])
def update_equipment(
    equipment_id: int,
    payload: EquipmentUpdate,
    db: Session = Depends(get_db),
):
    item = db.query(Equipment).filter(Equipment.id == equipment_id).first()
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Equipment asset not found.",
        )

    updates = payload.model_dump(exclude_unset=True)

    if "asset_code" in updates and updates["asset_code"]:
        conflict = (
            db.query(Equipment)
            .filter(
                Equipment.asset_code.ilike(updates["asset_code"]),
                Equipment.id != equipment_id,
            )
            .first()
        )
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Asset code '{updates['asset_code']}' already exists.",
            )

    if "room_id" in updates and updates["room_id"] is not None:
        if updates["room_id"] != item.room_id:
            active_loan = (
                db.query(EquipmentLoan)
                .filter(EquipmentLoan.equipment_id == equipment_id, EquipmentLoan.status == "ISSUED")
                .first()
            )
            if active_loan:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Cannot move '{item.asset_code}' while it is currently on loan. Return it first.",
                )
        room = db.query(Room).filter(Room.id == updates["room_id"]).first()
        if not room:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned room/lab does not exist.",
            )

    if any(k in updates for k in ("rack_code", "u_start", "u_height", "room_id")):
        next_room_id = updates.get("room_id", item.room_id)
        next_rack = updates.get("rack_code", item.rack_code)
        next_u_start = updates.get("u_start", item.u_start)
        next_u_height = updates.get("u_height", item.u_height)
        clean_rack = _validate_rack_placement(
            db=db,
            room_id=next_room_id,
            rack_code=next_rack,
            u_start=next_u_start,
            u_height=next_u_height,
            exclude_equipment_id=equipment_id,
        )
        if "rack_code" in updates or clean_rack is None:
            updates["rack_code"] = clean_rack
        if clean_rack is None:
            updates["u_start"] = None
            updates["u_height"] = None

    for field, value in updates.items():
        setattr(item, field, value)

    db.commit()
    db.refresh(item)

    rooms = db.query(Room).all()
    room_lookup = {r.id: r for r in rooms}
    return {
        "message": "Equipment asset updated successfully.",
        "equipment": _serialize_equipment(item, room_lookup),
    }


@router.delete("/{equipment_id}", dependencies=[Depends(require_admin)])
def delete_equipment(equipment_id: int, db: Session = Depends(get_db)):
    item = db.query(Equipment).filter(Equipment.id == equipment_id).first()
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Equipment asset not found.",
        )
    active_loan = (
        db.query(EquipmentLoan)
        .filter(EquipmentLoan.equipment_id == equipment_id, EquipmentLoan.status == "ISSUED")
        .first()
    )
    if active_loan:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete '{item.asset_code}' while it is currently on loan. Return it first.",
        )
    any_loan = (
        db.query(EquipmentLoan)
        .filter(EquipmentLoan.equipment_id == equipment_id)
        .first()
    )
    if any_loan:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot delete '{item.asset_code}' because loan history must be preserved.",
        )
    db.delete(item)
    db.commit()
    return {"message": f"Equipment asset '{item.asset_code}' deleted successfully."}
