"""
Incubation Centre (Startups) router.

Rules:
- Viewing startup teams requires authentication.
- Adding and editing teams are admin-only (enforced on backend).
- Teams are NEVER deleted; use status 'Graduated' or 'Inactive' to keep history.
- team_name is required; members_count >= 0.
- Returns a capacity_warning when sum of members in Active teams exceeds room capacity.
"""

from datetime import date, datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.core.deps import require_admin, require_authenticated
from app.database import get_db
from app.models.database_models import Room, StartupTeam

router = APIRouter(prefix="/incubation", tags=["Incubation Centre"])

TEAM_STATUSES = Literal["Active", "Graduated", "Inactive"]


def _actor(user) -> str:
    return (
        getattr(user, "full_name", None)
        or getattr(user, "username", None)
        or f"user:{getattr(user, 'id', 'unknown')}"
    )


def _serialize_team(team: StartupTeam) -> dict:
    return {
        "id": team.id,
        "room_id": team.room_id,
        "team_name": team.team_name,
        "location_label": team.location_label,
        "members_count": team.members_count,
        "status": team.status,
        "joined_date": team.joined_date.isoformat() if team.joined_date else None,
        "updated_by": team.updated_by,
        "updated_at": team.updated_at.isoformat() if team.updated_at else None,
    }


def _build_room_response(db: Session, room: Room) -> dict:
    teams = (
        db.query(StartupTeam)
        .filter(StartupTeam.room_id == room.id)
        .order_by(StartupTeam.id.asc())
        .all()
    )
    active_members = sum(t.members_count for t in teams if t.status == "Active")
    capacity = int(room.capacity or 0)
    warning = None
    if capacity > 0 and active_members > capacity:
        warning = (
            f"Active startup members ({active_members}) exceed room capacity ({capacity})."
        )
    return {
        "status": "success",
        "room_id": room.id,
        "room_code": room.room_number,
        "room_name": room.room_name,
        "capacity": capacity,
        "active_members_total": active_members,
        "capacity_warning": warning,
        "teams": [_serialize_team(t) for t in teams],
    }


class StartupTeamCreate(BaseModel):
    team_name: str = Field(..., min_length=1, max_length=120)
    location_label: Optional[str] = Field(default=None, max_length=80)
    members_count: int = Field(default=0, ge=0)
    status: TEAM_STATUSES = "Active"
    joined_date: Optional[date] = None

    @field_validator("team_name")
    @classmethod
    def require_non_blank_name(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            raise ValueError("Team name is required.")
        return cleaned


class StartupTeamUpdate(BaseModel):
    team_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    location_label: Optional[str] = Field(default=None, max_length=80)
    members_count: Optional[int] = Field(default=None, ge=0)
    status: Optional[TEAM_STATUSES] = None
    joined_date: Optional[date] = None

    @field_validator("team_name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            raise ValueError("Team name cannot be blank.")
        return cleaned


@router.get("/{room_id}/teams")
def list_startup_teams(
    room_id: int,
    db: Session = Depends(get_db),
    _user=Depends(require_authenticated),
):
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")
    return _build_room_response(db, room)


@router.post("/{room_id}/teams", status_code=201)
def create_startup_team(
    room_id: int,
    payload: StartupTeamCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_admin),
):
    room = db.query(Room).filter(Room.id == room_id).first()
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found.")

    team = StartupTeam(
        room_id=room.id,
        team_name=payload.team_name,
        location_label=(payload.location_label or "").strip() or None,
        members_count=payload.members_count,
        status=payload.status,
        joined_date=payload.joined_date,
        updated_by=_actor(current_user),
        created_at=datetime.now(),
        updated_at=datetime.now(),
    )
    db.add(team)
    db.commit()
    db.refresh(team)
    return {"team": _serialize_team(team), **_build_room_response(db, room)}


@router.put("/teams/{team_id}")
def update_startup_team(
    team_id: int,
    payload: StartupTeamUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_admin),
):
    team = db.query(StartupTeam).filter(StartupTeam.id == team_id).first()
    if team is None:
        raise HTTPException(status_code=404, detail="Startup team not found.")

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if field == "location_label" and isinstance(value, str):
            value = value.strip() or None
        setattr(team, field, value)
    team.updated_by = _actor(current_user)
    team.updated_at = datetime.now()

    db.commit()
    db.refresh(team)
    room = db.query(Room).filter(Room.id == team.room_id).first()
    return {"team": _serialize_team(team), **_build_room_response(db, room)}
