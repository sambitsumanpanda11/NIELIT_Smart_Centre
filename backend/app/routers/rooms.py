from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import require_admin
from app.database import get_db
from app.models.database_models import Room, Floor
from app.schemas.room_schema import RoomCreate, RoomUpdate


router = APIRouter(
    prefix="/rooms",
    tags=["Rooms"]
)


MAP_VIEWBOX_WIDTH = 780
MAP_VIEWBOX_HEIGHT = 570


def _validate_map_placement(data: dict) -> None:
    coords = {
        field: data.get(field)
        for field in ("map_x", "map_y", "map_width", "map_height")
    }
    provided = [field for field, val in coords.items() if val is not None]

    # All four coordinates must be supplied together, or all left blank (unplaced).
    if 0 < len(provided) < 4:
        raise HTTPException(
            status_code=400,
            detail="Provide all four map coordinates (map_x, map_y, map_width, map_height) or leave all blank."
        )

    if len(provided) == 0:
        return

    for field in ("map_x", "map_y"):
        if coords[field] < 0:
            raise HTTPException(
                status_code=400,
                detail=f"{field} cannot be negative"
            )

    for field in ("map_width", "map_height"):
        if coords[field] <= 0:
            raise HTTPException(
                status_code=400,
                detail=f"{field} must be greater than zero"
            )

    if coords["map_x"] + coords["map_width"] > MAP_VIEWBOX_WIDTH:
        raise HTTPException(
            status_code=400,
            detail=f"Room exceeds map width boundary ({MAP_VIEWBOX_WIDTH})."
        )

    if coords["map_y"] + coords["map_height"] > MAP_VIEWBOX_HEIGHT:
        raise HTTPException(
            status_code=400,
            detail=f"Room exceeds map height boundary ({MAP_VIEWBOX_HEIGHT})."
        )


# -----------------------------------------
# GET ALL ROOMS
# -----------------------------------------

@router.get("/")
def get_rooms(db: Session = Depends(get_db)):

    rooms = db.query(Room).all()

    return rooms


# -----------------------------------------
# GET ROOM BY ID
# -----------------------------------------

@router.get("/{room_id}")
def get_room(room_id: int, db: Session = Depends(get_db)):

    room = db.query(Room).filter(
        Room.id == room_id
    ).first()

    if not room:
        raise HTTPException(
            status_code=404,
            detail="Room not found"
        )

    return room


# -----------------------------------------
# CREATE ROOM
# -----------------------------------------

@router.post("/", dependencies=[Depends(require_admin)])
def create_room(
    room_data: RoomCreate,
    db: Session = Depends(get_db)
):

    clean_num = (room_data.room_number or "").strip()
    if not clean_num:
        raise HTTPException(
            status_code=400,
            detail="Room number is required"
        )

    existing_room = db.query(Room).filter(
        Room.room_number.ilike(clean_num)
    ).first()

    if existing_room:
        raise HTTPException(
            status_code=400,
            detail=f"Room number '{clean_num}' already exists"
        )

    # Validate and satisfy floor_id foreign key constraint
    target_floor_id = room_data.floor_id or 1
    floor = db.query(Floor).filter(Floor.id == target_floor_id).first()
    if not floor:
        try:
            floor = Floor(id=target_floor_id, building_id=1, floor_number=target_floor_id)
            db.add(floor)
            db.commit()
            db.refresh(floor)
        except Exception:
            db.rollback()
            fallback_floor = db.query(Floor).first()
            target_floor_id = fallback_floor.id if fallback_floor else 1

    room_values = room_data.model_dump(exclude={"floor_id"})
    _validate_map_placement(room_values)

    room = Room(
        floor_id=target_floor_id,
        room_number=clean_num,
        room_name=room_data.room_name or f"Room {clean_num}",
        room_type=room_data.room_type or "Lab",
        capacity=room_data.capacity or 30,
        status=room_data.status or "Active",
        map_x=room_values.get("map_x"),
        map_y=room_values.get("map_y"),
        map_width=room_values.get("map_width"),
        map_height=room_values.get("map_height"),
        map_visible=room_values.get("map_visible", True),
    )

    db.add(room)
    db.commit()
    db.refresh(room)

    return {
        "message": "Room created successfully",
        "room": room
    }


# -----------------------------------------
# UPDATE ROOM
# -----------------------------------------

@router.put("/{room_id}", dependencies=[Depends(require_admin)])
def update_room(
    room_id: int,
    room_data: RoomUpdate,
    db: Session = Depends(get_db)
):

    room = db.query(Room).filter(
        Room.id == room_id
    ).first()

    if not room:
        raise HTTPException(
            status_code=404,
            detail="Room not found"
        )

    update_data = room_data.model_dump(
        exclude_unset=True
    )

    effective_placement = {
        "map_x": update_data.get("map_x", room.map_x),
        "map_y": update_data.get("map_y", room.map_y),
        "map_width": update_data.get("map_width", room.map_width),
        "map_height": update_data.get("map_height", room.map_height),
    }
    _validate_map_placement(effective_placement)

    if "room_number" in update_data and update_data["room_number"]:
        clean_num = str(update_data["room_number"]).strip()
        conflict = db.query(Room).filter(
            Room.room_number.ilike(clean_num),
            Room.id != room_id
        ).first()
        if conflict:
            raise HTTPException(
                status_code=400,
                detail=f"Room number '{clean_num}' already exists"
            )
        update_data["room_number"] = clean_num

    if "floor_id" in update_data and update_data["floor_id"] is not None:
        target_floor_id = update_data["floor_id"]
        floor = db.query(Floor).filter(Floor.id == target_floor_id).first()
        if not floor:
            try:
                floor = Floor(id=target_floor_id, building_id=1, floor_number=target_floor_id)
                db.add(floor)
                db.commit()
            except Exception:
                db.rollback()
                fallback_floor = db.query(Floor).first()
                if fallback_floor:
                    update_data["floor_id"] = fallback_floor.id

    for field, value in update_data.items():
        if field == "room_number" and value:
            value = str(value).strip()
        setattr(room, field, value)

    db.commit()
    db.refresh(room)

    return {
        "message": "Room updated successfully",
        "room": room
    }


# -----------------------------------------
# DELETE ROOM
# -----------------------------------------

@router.delete("/{room_id}", dependencies=[Depends(require_admin)])
def delete_room(
    room_id: int,
    db: Session = Depends(get_db)
):

    room = db.query(Room).filter(
        Room.id == room_id
    ).first()

    if not room:
        raise HTTPException(
            status_code=404,
            detail="Room not found"
        )

    try:
        db.delete(room)
        db.commit()
        return {
            "message": "Room deleted successfully",
            "room_id": room_id
        }
    except Exception:
        db.rollback()
        room.status = "Inactive"
        db.commit()
        return {
            "message": "Room status set to Inactive (associated dependencies exist)",
            "room_id": room_id
        }