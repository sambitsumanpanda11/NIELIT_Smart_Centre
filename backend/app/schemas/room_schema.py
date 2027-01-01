from pydantic import BaseModel


class RoomCreate(BaseModel):
    floor_id: int
    room_number: str
    room_name: str | None = None
    room_type: str
    capacity: int
    status: str = "Active"

    # Digital Twin map placement
    map_x: int | None = None
    map_y: int | None = None
    map_width: int | None = None
    map_height: int | None = None
    map_visible: bool = True
    wheelchair_spaces: int = 0
    seats_per_bench: int = 5


class RoomUpdate(BaseModel):
    floor_id: int | None = None
    room_number: str | None = None
    room_name: str | None = None
    room_type: str | None = None
    capacity: int | None = None
    status: str | None = None

    # Digital Twin map placement
    map_x: int | None = None
    map_y: int | None = None
    map_width: int | None = None
    map_height: int | None = None
    map_visible: bool | None = None
    wheelchair_spaces: int | None = None
    seats_per_bench: int | None = None