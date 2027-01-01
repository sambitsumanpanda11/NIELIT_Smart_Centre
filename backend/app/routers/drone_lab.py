"""
Drone Lab router — team benches, parts inventory, individual LiPo battery
tracking, safety checklist, and atomic issue/return/mark-faulty transactions.

Design guarantees:
- No hard-coded room IDs: routes accept any room_id backed by `lab_benches`.
- LiPo battery counts are derived strictly from `lipo_batteries` records.
  Damage blocks ONLY that specific battery.
- Bench holdings are derived strictly from `drone_part_transactions`
  (no assigned_bench_id on drone_parts). Returns are capped at what that bench holds.
- Invariant for non-LiPo parts when stock is recorded:
  total_qty == available_qty + issued_qty + faulty_qty.
- Mark-faulty MUST declare source: 'available' | 'issued'.
- Only Administrator or Faculty (instructors) can mutate stock, battery status,
  issue/return/faulty, or the propellers-removed safety checklist.
- `performed_by` is ALWAYS taken from the authenticated user.
- Propellers-removed check is session-scoped to today's date (resets each new day).
"""

from datetime import date, datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_roles
from app.database import get_db
from app.models.database_models import (
    DronePart,
    DronePartTransaction,
    Equipment,
    LabBench,
    LipoBattery,
    Room,
)

router = APIRouter(prefix="/drone-lab", tags=["Drone Lab"])

ALLOWED_STAFF_ROLES = ("Administrator", "Faculty")
require_instructor_or_admin = require_roles(*ALLOWED_STAFF_ROLES)


def _actor_label(user) -> str:
    return (
        getattr(user, "full_name", None)
        or getattr(user, "username", None)
        or f"user:{getattr(user, 'id', 'unknown')}"
    )


def _compute_lipo_counts(batteries: list[LipoBattery]) -> dict:
    available = sum(1 for b in batteries if b.status in ("stored", "charging"))
    issued = sum(1 for b in batteries if b.status == "in_use")
    faulty = sum(1 for b in batteries if b.status == "damaged")
    total = available + issued + faulty
    return {
        "total_qty": total if batteries else None,
        "available_qty": available if batteries else None,
        "issued_qty": issued,
        "faulty_qty": faulty,
    }


def _compute_bench_holdings(db: Session, room_id: int) -> dict[int, dict[int, int]]:
    """
    Derive current part quantity held by each bench strictly from transaction history:
      held(bench, part) = SUM(ISSUE) - SUM(RETURN) - SUM(MARK_FAULTY where source='issued')
    """
    part_ids = [
        p.id
        for p in db.query(DronePart.id).filter(DronePart.room_id == room_id).all()
    ]
    if not part_ids:
        return {}

    txs = (
        db.query(DronePartTransaction)
        .filter(
            DronePartTransaction.part_id.in_(part_ids),
            DronePartTransaction.bench_id.isnot(None),
        )
        .order_by(DronePartTransaction.id.asc())
        .all()
    )

    holdings: dict[int, dict[int, int]] = {}
    for tx in txs:
        bid = tx.bench_id
        pid = tx.part_id
        holdings.setdefault(bid, {})
        current = holdings[bid].get(pid, 0)
        if tx.action == "ISSUE":
            current += tx.quantity
        elif tx.action == "RETURN":
            current -= tx.quantity
        elif tx.action == "MARK_FAULTY" and tx.source == "issued":
            current -= tx.quantity
        holdings[bid][pid] = max(0, current)
    return holdings


def _serialize_part(part: DronePart, lipo_rows: list[LipoBattery]) -> dict:
    if part.is_lipo_battery:
        derived = _compute_lipo_counts(lipo_rows)
        total_qty = derived["total_qty"]
        available_qty = derived["available_qty"]
        issued_qty = derived["issued_qty"]
        faulty_qty = derived["faulty_qty"]
    else:
        total_qty = part.total_qty
        available_qty = part.available_qty
        issued_qty = part.issued_qty
        faulty_qty = part.faulty_qty

    return {
        "id": part.id,
        "part_code": part.part_code,
        "name": part.name,
        "category": part.category,
        "is_lipo_battery": part.is_lipo_battery,
        "stock_recorded": total_qty is not None,
        "total_qty": total_qty,
        "available_qty": available_qty,
        "issued_qty": issued_qty,
        "faulty_qty": faulty_qty,
        "updated_at": part.updated_at.isoformat() if part.updated_at else None,
        "batteries": [
            {
                "id": b.id,
                "battery_code": b.battery_code,
                "status": b.status,
                "bench_id": b.bench_id,
                "note": b.note,
                "updated_by": b.updated_by,
                "updated_at": b.updated_at.isoformat() if b.updated_at else None,
            }
            for b in lipo_rows
        ] if part.is_lipo_battery else [],
    }


# ---------------------------------------------------------------------------
# Request schemas
# ---------------------------------------------------------------------------

class StockSetRequest(BaseModel):
    total_qty: int = Field(..., ge=0)
    note: Optional[str] = Field(default=None, max_length=240)


class IssuePartRequest(BaseModel):
    bench_id: int
    quantity: int = Field(default=1, ge=1)
    battery_id: Optional[int] = None
    note: Optional[str] = Field(default=None, max_length=240)


class ReturnPartRequest(BaseModel):
    bench_id: int
    quantity: int = Field(default=1, ge=1)
    battery_id: Optional[int] = None
    note: Optional[str] = Field(default=None, max_length=240)


class MarkFaultyRequest(BaseModel):
    source: Literal["available", "issued"]
    quantity: int = Field(default=1, ge=1)
    bench_id: Optional[int] = None
    battery_id: Optional[int] = None
    note: Optional[str] = Field(default=None, max_length=240)


class CreateBatteryRequest(BaseModel):
    battery_code: str = Field(..., min_length=2, max_length=50)
    status: Literal["stored", "charging", "in_use", "damaged"] = "stored"
    note: Optional[str] = Field(default=None, max_length=240)


class UpdateBatteryStatusRequest(BaseModel):
    status: Literal["stored", "charging", "in_use", "damaged"]
    bench_id: Optional[int] = None
    note: Optional[str] = Field(default=None, max_length=240)


class ChecklistUpdateRequest(BaseModel):
    props_removed_verified: bool


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/{room_id}/twin")
def get_drone_lab_twin(
    room_id: int,
    db: Session = Depends(get_db),
    _user=Depends(get_current_user),
):
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")

    benches = (
        db.query(LabBench)
        .filter(LabBench.room_id == room_id)
        .order_by(LabBench.id.asc())
        .all()
    )
    parts = (
        db.query(DronePart)
        .filter(DronePart.room_id == room_id)
        .order_by(DronePart.id.asc())
        .all()
    )
    part_map = {p.id: p for p in parts}

    lipo_part_ids = [p.id for p in parts if p.is_lipo_battery]
    lipo_by_part: dict[int, list[LipoBattery]] = {}
    if lipo_part_ids:
        for b in (
            db.query(LipoBattery)
            .filter(LipoBattery.part_id.in_(lipo_part_ids))
            .order_by(LipoBattery.id.asc())
            .all()
        ):
            lipo_by_part.setdefault(b.part_id, []).append(b)

    holdings_by_bench = _compute_bench_holdings(db, room_id)

    # Actual PC equipment in this room (never invented; NULL if none)
    room_pcs = (
        db.query(Equipment)
        .filter(
            Equipment.room_id == room_id,
            Equipment.category.ilike("Computer"),
        )
        .order_by(Equipment.id.asc())
        .all()
    )

    today = date.today()
    bench_payload = []
    team_idx = 0
    for bench in benches:
        assigned_pc = None
        if bench.bench_role == "TEAM":
            if team_idx < len(room_pcs):
                eq = room_pcs[team_idx]
                assigned_pc = {
                    "equipment_id": eq.id,
                    "asset_code": eq.asset_code,
                    "equipment_name": eq.equipment_name,
                    "status": eq.status,
                }
            team_idx += 1

        bench_holdings = []
        for pid, qty in holdings_by_bench.get(bench.id, {}).items():
            if qty > 0 and pid in part_map:
                p = part_map[pid]
                bench_holdings.append({
                    "part_id": pid,
                    "part_code": p.part_code,
                    "name": p.name,
                    "category": p.category,
                    "quantity": qty,
                })

        bench_batteries = [
            {
                "id": b.id,
                "battery_code": b.battery_code,
                "status": b.status,
            }
            for rows in lipo_by_part.values()
            for b in rows
            if b.bench_id == bench.id
        ]

        # Session-scoped propellers-removed check (resets every new day)
        is_verified_today = bench.props_removed_session_date == today and bench.props_removed_verified_at is not None

        bench_payload.append({
            "id": bench.id,
            "bench_code": bench.bench_code,
            "bench_name": bench.bench_name,
            "bench_role": bench.bench_role,
            "seat_capacity": bench.seat_capacity,
            "pos_x": bench.pos_x,
            "pos_z": bench.pos_z,
            "rotation_deg": bench.rotation_deg,
            "has_soldering_station": bench.has_soldering_station,
            "has_multimeter": bench.has_multimeter,
            "has_toolkit": bench.has_toolkit,
            "has_esd_mat": bench.has_esd_mat,
            "has_drone_stand": bench.has_drone_stand,
            "pc": assigned_pc,  # None => UI renders "Not recorded"
            "parts_held": bench_holdings,
            "batteries_held": bench_batteries,
            "props_removed_verified": is_verified_today,
            "props_removed_verified_at": (
                bench.props_removed_verified_at.isoformat() if is_verified_today else None
            ),
            "props_removed_verified_by": (
                bench.props_removed_verified_by if is_verified_today else None
            ),
        })

    recent_txs = []
    if part_map:
        bench_code_map = {b.id: b.bench_code for b in benches}
        for tx in (
            db.query(DronePartTransaction)
            .filter(DronePartTransaction.part_id.in_(list(part_map.keys())))
            .order_by(DronePartTransaction.id.desc())
            .limit(40)
            .all()
        ):
            recent_txs.append({
                "id": tx.id,
                "part_id": tx.part_id,
                "part_code": part_map[tx.part_id].part_code,
                "part_name": part_map[tx.part_id].name,
                "bench_id": tx.bench_id,
                "bench_code": bench_code_map.get(tx.bench_id),
                "battery_id": tx.battery_id,
                "action": tx.action,
                "source": tx.source,
                "quantity": tx.quantity,
                "note": tx.note,
                "performed_by": tx.performed_by,
                "created_at": tx.created_at.isoformat() if tx.created_at else None,
            })

    return {
        "status": "success",
        "room_id": room.id,
        "room_code": room.room_number,
        "room_name": room.room_name,
        "capacity": room.capacity,
        "has_flight_cage": bool(getattr(room, "has_flight_cage", False)),
        "benches": bench_payload,
        "parts": [_serialize_part(p, lipo_by_part.get(p.id, [])) for p in parts],
        "transactions": recent_txs,
    }


@router.patch("/parts/{part_id}/stock")
def set_part_stock(
    part_id: int,
    payload: StockSetRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_instructor_or_admin),
):
    part = db.query(DronePart).filter(DronePart.id == part_id).with_for_update().first()
    if part is None:
        raise HTTPException(status_code=404, detail="Part not found.")
    if part.is_lipo_battery:
        raise HTTPException(
            status_code=400,
            detail="LiPo battery counts are derived from individual battery records. Register batteries individually instead.",
        )

    committed = part.issued_qty + part.faulty_qty
    if payload.total_qty < committed:
        raise HTTPException(
            status_code=400,
            detail=f"total_qty ({payload.total_qty}) cannot be less than issued + faulty ({committed}).",
        )

    part.total_qty = payload.total_qty
    part.available_qty = payload.total_qty - committed
    part.updated_at = datetime.now()

    db.add(
        DronePartTransaction(
            part_id=part.id,
            action="STOCK_SET",
            quantity=payload.total_qty,
            note=payload.note,
            performed_by=_actor_label(current_user),
            created_at=datetime.now(),
        )
    )
    db.commit()
    db.refresh(part)
    return {"status": "success", "part": _serialize_part(part, [])}


@router.post("/parts/{part_id}/batteries")
def register_lipo_battery(
    part_id: int,
    payload: CreateBatteryRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_instructor_or_admin),
):
    part = db.query(DronePart).filter(DronePart.id == part_id).with_for_update().first()
    if part is None or not part.is_lipo_battery:
        raise HTTPException(status_code=400, detail="Part is not a LiPo battery category.")

    code = payload.battery_code.strip().upper()
    if db.query(LipoBattery).filter(LipoBattery.battery_code == code).first():
        raise HTTPException(status_code=409, detail=f"Battery code '{code}' already exists.")

    actor = _actor_label(current_user)
    bat = LipoBattery(
        part_id=part.id,
        battery_code=code,
        status=payload.status,
        note=payload.note,
        updated_by=actor,
        updated_at=datetime.now(),
    )
    db.add(bat)
    db.flush()
    db.add(
        DronePartTransaction(
            part_id=part.id,
            battery_id=bat.id,
            action="BATTERY_STATUS",
            quantity=1,
            note=f"Registered {code} as {payload.status}",
            performed_by=actor,
            created_at=datetime.now(),
        )
    )
    db.commit()
    db.refresh(bat)
    return {"status": "success", "battery": {"id": bat.id, "battery_code": bat.battery_code, "status": bat.status}}


@router.patch("/batteries/{battery_id}/status")
def update_lipo_battery_status(
    battery_id: int,
    payload: UpdateBatteryStatusRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_instructor_or_admin),
):
    bat = db.query(LipoBattery).filter(LipoBattery.id == battery_id).with_for_update().first()
    if bat is None:
        raise HTTPException(status_code=404, detail="Battery not found.")

    actor = _actor_label(current_user)
    old_status = bat.status
    bat.status = payload.status
    if payload.status in ("stored", "charging", "damaged"):
        bat.bench_id = None
    elif payload.bench_id is not None:
        bat.bench_id = payload.bench_id
    if payload.note is not None:
        bat.note = payload.note
    bat.updated_by = actor
    bat.updated_at = datetime.now()

    db.add(
        DronePartTransaction(
            part_id=bat.part_id,
            bench_id=bat.bench_id,
            battery_id=bat.id,
            action="BATTERY_STATUS",
            quantity=1,
            note=payload.note or f"{bat.battery_code}: {old_status} -> {payload.status}",
            performed_by=actor,
            created_at=datetime.now(),
        )
    )
    db.commit()
    return {"status": "success", "battery_id": bat.id, "battery_status": bat.status}


@router.post("/parts/{part_id}/issue")
def issue_part(
    part_id: int,
    payload: IssuePartRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_instructor_or_admin),
):
    part = db.query(DronePart).filter(DronePart.id == part_id).with_for_update().first()
    if part is None:
        raise HTTPException(status_code=404, detail="Part not found.")

    bench = db.query(LabBench).filter(LabBench.id == payload.bench_id, LabBench.room_id == part.room_id).first()
    if bench is None:
        raise HTTPException(status_code=404, detail="Bench not found in this room.")

    actor = _actor_label(current_user)

    if part.is_lipo_battery:
        if payload.battery_id is None:
            raise HTTPException(status_code=400, detail="Select a specific LiPo battery (battery_id) to issue.")
        bat = (
            db.query(LipoBattery)
            .filter(LipoBattery.id == payload.battery_id, LipoBattery.part_id == part.id)
            .with_for_update()
            .first()
        )
        if bat is None:
            raise HTTPException(status_code=404, detail="LiPo battery not found.")
        if bat.status == "damaged":
            raise HTTPException(
                status_code=400,
                detail=f"Safety block: battery {bat.battery_code} is DAMAGED and cannot be issued.",
            )
        if bat.status == "in_use":
            raise HTTPException(
                status_code=400,
                detail=f"Battery {bat.battery_code} is already in use.",
            )
        bat.status = "in_use"
        bat.bench_id = bench.id
        bat.updated_by = actor
        bat.updated_at = datetime.now()
        tx_qty = 1
        battery_id = bat.id
    else:
        if part.total_qty is None or part.available_qty is None:
            raise HTTPException(status_code=400, detail="Stock quantity is Not recorded yet. Record total stock first.")
        if part.available_qty < payload.quantity:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock: only {part.available_qty} available, cannot issue {payload.quantity}.",
            )
        part.available_qty -= payload.quantity
        part.issued_qty += payload.quantity
        part.updated_at = datetime.now()
        tx_qty = payload.quantity
        battery_id = None

    db.add(
        DronePartTransaction(
            part_id=part.id,
            bench_id=bench.id,
            battery_id=battery_id,
            action="ISSUE",
            quantity=tx_qty,
            note=payload.note,
            performed_by=actor,
            created_at=datetime.now(),
        )
    )
    db.commit()
    return {"status": "success", "action": "ISSUE", "part_id": part.id, "bench_id": bench.id, "quantity": tx_qty}


@router.post("/parts/{part_id}/return")
def return_part(
    part_id: int,
    payload: ReturnPartRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_instructor_or_admin),
):
    part = db.query(DronePart).filter(DronePart.id == part_id).with_for_update().first()
    if part is None:
        raise HTTPException(status_code=404, detail="Part not found.")

    bench = db.query(LabBench).filter(LabBench.id == payload.bench_id, LabBench.room_id == part.room_id).first()
    if bench is None:
        raise HTTPException(status_code=404, detail="Bench not found in this room.")

    actor = _actor_label(current_user)

    if part.is_lipo_battery:
        if payload.battery_id is None:
            raise HTTPException(status_code=400, detail="Select a specific LiPo battery (battery_id) to return.")
        bat = (
            db.query(LipoBattery)
            .filter(LipoBattery.id == payload.battery_id, LipoBattery.part_id == part.id)
            .with_for_update()
            .first()
        )
        if bat is None:
            raise HTTPException(status_code=404, detail="LiPo battery not found.")
        if bat.bench_id != bench.id or bat.status != "in_use":
            raise HTTPException(
                status_code=400,
                detail=f"Battery {bat.battery_code} is not currently held by bench {bench.bench_code}.",
            )
        bat.status = "stored"
        bat.bench_id = None
        bat.updated_by = actor
        bat.updated_at = datetime.now()
        tx_qty = 1
        battery_id = bat.id
    else:
        holdings = _compute_bench_holdings(db, part.room_id)
        held = holdings.get(bench.id, {}).get(part.id, 0)
        if payload.quantity > held:
            raise HTTPException(
                status_code=400,
                detail=f"Bench {bench.bench_code} holds only {held} of {part.part_code}; cannot return {payload.quantity}.",
            )
        if part.total_qty is None or part.available_qty is None:
            raise HTTPException(status_code=400, detail="Stock quantity is Not recorded.")
        part.issued_qty -= payload.quantity
        part.available_qty += payload.quantity
        part.updated_at = datetime.now()
        tx_qty = payload.quantity
        battery_id = None

    db.add(
        DronePartTransaction(
            part_id=part.id,
            bench_id=bench.id,
            battery_id=battery_id,
            action="RETURN",
            quantity=tx_qty,
            note=payload.note,
            performed_by=actor,
            created_at=datetime.now(),
        )
    )
    db.commit()
    return {"status": "success", "action": "RETURN", "part_id": part.id, "bench_id": bench.id, "quantity": tx_qty}


@router.post("/parts/{part_id}/faulty")
def mark_part_faulty(
    part_id: int,
    payload: MarkFaultyRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_instructor_or_admin),
):
    part = db.query(DronePart).filter(DronePart.id == part_id).with_for_update().first()
    if part is None:
        raise HTTPException(status_code=404, detail="Part not found.")

    actor = _actor_label(current_user)

    if part.is_lipo_battery:
        if payload.battery_id is None:
            raise HTTPException(status_code=400, detail="Select a specific LiPo battery (battery_id) to mark damaged.")
        bat = (
            db.query(LipoBattery)
            .filter(LipoBattery.id == payload.battery_id, LipoBattery.part_id == part.id)
            .with_for_update()
            .first()
        )
        if bat is None:
            raise HTTPException(status_code=404, detail="LiPo battery not found.")
        if payload.source == "issued" and bat.bench_id is None:
            raise HTTPException(status_code=400, detail=f"Battery {bat.battery_code} is not issued to any bench.")
        if payload.source == "available" and bat.status == "in_use":
            raise HTTPException(status_code=400, detail=f"Battery {bat.battery_code} is currently issued; use source='issued'.")
        bench_id = bat.bench_id if payload.source == "issued" else None
        bat.status = "damaged"
        bat.bench_id = None
        bat.note = payload.note or bat.note
        bat.updated_by = actor
        bat.updated_at = datetime.now()
        tx_qty = 1
        battery_id = bat.id
    else:
        if part.total_qty is None or part.available_qty is None:
            raise HTTPException(status_code=400, detail="Stock quantity is Not recorded yet.")
        if payload.source == "available":
            if part.available_qty < payload.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Only {part.available_qty} available; cannot mark {payload.quantity} faulty from available stock.",
                )
            part.available_qty -= payload.quantity
            part.faulty_qty += payload.quantity
            bench_id = None
        else:
            if payload.bench_id is None:
                raise HTTPException(status_code=400, detail="bench_id is required when source='issued'.")
            holdings = _compute_bench_holdings(db, part.room_id)
            held = holdings.get(payload.bench_id, {}).get(part.id, 0)
            if payload.quantity > held:
                raise HTTPException(
                    status_code=400,
                    detail=f"Bench holds only {held} of {part.part_code}; cannot mark {payload.quantity} faulty from issued stock.",
                )
            part.issued_qty -= payload.quantity
            part.faulty_qty += payload.quantity
            bench_id = payload.bench_id
        part.updated_at = datetime.now()
        tx_qty = payload.quantity
        battery_id = None

    db.add(
        DronePartTransaction(
            part_id=part.id,
            bench_id=bench_id,
            battery_id=battery_id,
            action="MARK_FAULTY",
            source=payload.source,
            quantity=tx_qty,
            note=payload.note,
            performed_by=actor,
            created_at=datetime.now(),
        )
    )
    db.commit()
    return {"status": "success", "action": "MARK_FAULTY", "source": payload.source, "part_id": part.id, "quantity": tx_qty}


@router.patch("/benches/{bench_id}/checklist")
def update_bench_checklist(
    bench_id: int,
    payload: ChecklistUpdateRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_instructor_or_admin),
):
    bench = db.query(LabBench).filter(LabBench.id == bench_id).first()
    if bench is None:
        raise HTTPException(status_code=404, detail="Bench not found.")

    actor = _actor_label(current_user)
    if payload.props_removed_verified:
        bench.props_removed_session_date = date.today()
        bench.props_removed_verified_at = datetime.now()
        bench.props_removed_verified_by = actor
    else:
        bench.props_removed_session_date = None
        bench.props_removed_verified_at = None
        bench.props_removed_verified_by = None

    db.commit()
    return {
        "status": "success",
        "bench_id": bench.id,
        "props_removed_verified": payload.props_removed_verified,
        "verified_by": actor if payload.props_removed_verified else None,
        "session_date": bench.props_removed_session_date.isoformat() if bench.props_removed_session_date else None,
    }
