from sqlalchemy import inspect
from datetime import datetime

from sqlalchemy import (
    event,
    Column,
    Integer,
    Index,
    text,
    String,
    Text,
    Date,
    Time,
    DateTime,
    Numeric,
    Boolean,
    CheckConstraint,
    Float,
    ForeignKey,
    UniqueConstraint,
    Computed,
)
from app.core.encryption import normalize_email, email_lookup_hash
from app.database import Base
from app.core.encrypted_types import EncryptedText, EncryptedDate
from sqlalchemy.orm import relationship

class Building(Base):
    __tablename__ = "buildings"

    id = Column(Integer, primary_key=True)
    name = Column(String(100), nullable=False)
    description = Column(Text)
    status = Column(String(30))
    created_at = Column(DateTime)

    floors = relationship("Floor", back_populates="building")


class Floor(Base):
    __tablename__ = "floors"

    id = Column(Integer, primary_key=True)

    building_id = Column(
        Integer,
        ForeignKey("buildings.id", ondelete="CASCADE"),
        nullable=False,
    )

    floor_number = Column(Integer, nullable=False)
    name = Column(String(100))

    building = relationship("Building", back_populates="floors")
    rooms = relationship("Room", back_populates="floor")


class Room(Base):
    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True)

    floor_id = Column(
        Integer,
        ForeignKey("floors.id", ondelete="CASCADE"),
        nullable=False,
    )

    room_number = Column(String(50), nullable=False)
    room_name = Column(String(100))
    room_type = Column(String(50), nullable=False)
    capacity = Column(Integer, nullable=False)
    status = Column(String(30))
    created_at = Column(DateTime, nullable=True)

    # Digital Twin floor-map placement (SVG viewBox coordinates).
    map_x = Column(Integer, nullable=True)
    map_y = Column(Integer, nullable=True)
    map_width = Column(Integer, nullable=True)
    map_height = Column(Integer, nullable=True)
    map_visible = Column(Boolean, nullable=False, default=True, server_default="true")
    # Optional workstation specification target for this room (DB-driven, not hard-coded by room ID/code).
    target_min_cpu_cores = Column(Integer, nullable=True)
    target_min_cpu_boost_ghz = Column(Float, nullable=True)
    target_min_ram_gb = Column(Integer, nullable=True)
    target_min_storage_tb = Column(Float, nullable=True)
    target_storage_type = Column(String(30), nullable=True)
    target_gpu_note = Column(String(120), nullable=True)
    target_os_note = Column(String(120), nullable=True)
    has_flight_cage = Column(Boolean, nullable=False, default=False, server_default="false")
    wheelchair_spaces = Column(Integer, nullable=False, default=0, server_default="0")
    seats_per_bench = Column(Integer, nullable=False, default=5, server_default="5")

    floor = relationship("Floor", back_populates="rooms")
    equipment_items = relationship("Equipment", back_populates="room")


class Equipment(Base):
    __tablename__ = "equipment"

    id = Column(Integer, primary_key=True)
    asset_code = Column(String(50), unique=True, nullable=False)
    equipment_name = Column(String(100), nullable=False)
    category = Column(String(50), nullable=False)
    brand = Column(String(100), nullable=True)
    model = Column(String(100), nullable=True)

    room_id = Column(
        Integer,
        ForeignKey("rooms.id", ondelete="SET NULL"),
        nullable=True,
    )

    purchase_date = Column(Date, nullable=True)
    status = Column(String(30), nullable=True, default="Active")
    equipment_role = Column(
        String(20),
        nullable=False,
        default="WORKSTATION",
        server_default="WORKSTATION",
    )
    # Optional structured hardware specs (left NULL until actually recorded/audited).
    cpu_model = Column(String(120), nullable=True)
    cpu_cores = Column(Integer, nullable=True)
    cpu_boost_ghz = Column(Float, nullable=True)
    ram_gb = Column(Integer, nullable=True)
    storage_tb = Column(Float, nullable=True)
    storage_type = Column(String(30), nullable=True)
    gpu_spec = Column(String(120), nullable=True)
    os_name = Column(String(80), nullable=True)
    # Optional server rack placement (all three filled or all three NULL).
    rack_code = Column(String(30), nullable=True, index=True)
    u_start = Column(Integer, nullable=True)
    u_height = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=True)

    room = relationship("Room", back_populates="equipment_items")

    __table_args__ = (
        CheckConstraint(
            "(rack_code IS NULL AND u_start IS NULL AND u_height IS NULL) OR "
            "(rack_code IS NOT NULL AND u_start IS NOT NULL AND u_height IS NOT NULL)",
            name="ck_equipment_rack_all_or_none",
        ),
        CheckConstraint(
            "u_start IS NULL OR (u_start >= 1 AND u_start <= 42)",
            name="ck_equipment_u_start_range",
        ),
        CheckConstraint(
            "u_height IS NULL OR (u_height >= 1 AND u_height <= 42)",
            name="ck_equipment_u_height_range",
        ),
        CheckConstraint(
            "u_start IS NULL OR u_height IS NULL OR (u_start + u_height - 1 <= 42)",
            name="ck_equipment_u_end_range",
        ),
    )



class Faculty(Base):
    __tablename__ = "faculty"

    id = Column(Integer, primary_key=True)

    # Operational identifier remains queryable.
    employee_code = Column(String(50), unique=True, nullable=False)

    # Personal information encrypted at rest.
    full_name = Column(EncryptedText(), nullable=False)
    email = Column(EncryptedText(), nullable=True)
    phone = Column(EncryptedText(), nullable=True)
    specialization = Column(EncryptedText(), nullable=True)

    # Professional/operational information.
    designation = Column(String(100), nullable=True)
    availability_status = Column(String(30), nullable=True)

    created_at = Column(DateTime, nullable=True)



class Course(Base):
    __tablename__ = "courses"

    id = Column(Integer, primary_key=True)
    course_code = Column(String(50), unique=True, nullable=False)
    course_name = Column(String(150), nullable=False)
    description = Column(Text)
    total_training_hours = Column(Integer)
    required_lab_type = Column(String(100))
    required_equipment = Column(Text)
    maximum_batch_size = Column(Integer)
    created_at = Column(DateTime, nullable=True)


class Batch(Base):
    __tablename__ = "batches"

    id = Column(Integer, primary_key=True)
    batch_code = Column(String(50), unique=True, nullable=False)

    course_id = Column(
        Integer,
        ForeignKey("courses.id", ondelete="RESTRICT"),
        nullable=False,
    )

    room_id = Column(
        Integer,
        ForeignKey("rooms.id"),
        nullable=True,
    )

    faculty_id = Column(
        Integer,
        ForeignKey("faculty.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    batch_name = Column(String(150))
    student_count = Column(Integer, nullable=False)
    start_date = Column(Date)
    end_date = Column(Date)
    status = Column(String(30))


class Schedule(Base):
    __tablename__ = "schedules"

    id = Column(Integer, primary_key=True)

    batch_id = Column(
        Integer,
        ForeignKey("batches.id", ondelete="CASCADE"),
        nullable=False,
    )

    room_id = Column(
        Integer,
        ForeignKey("rooms.id", ondelete="RESTRICT"),
        nullable=False,
    )

    faculty_id = Column(
        Integer,
        ForeignKey("faculty.id", ondelete="RESTRICT"),
        nullable=False,
    )

    schedule_date = Column(Date, nullable=False)
    start_time = Column(Time, nullable=False)
    end_time = Column(Time, nullable=False)
    training_hours = Column(Numeric(5, 2))
    status = Column(String(30))
    created_at = Column(DateTime, nullable=True)
    apply_batch_id = Column(
        Integer,
        ForeignKey("timetable_apply_batches.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )


class TimetableApplyBatch(Base):
    __tablename__ = "timetable_apply_batches"

    id = Column(Integer, primary_key=True)
    idempotency_key = Column(String(64), unique=True, nullable=False)
    batch_id = Column(
        Integer,
        ForeignKey("batches.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    course_id = Column(
        Integer,
        ForeignKey("courses.id", ondelete="RESTRICT"),
        nullable=False,
    )
    faculty_id = Column(
        Integer,
        ForeignKey("faculty.id", ondelete="RESTRICT"),
        nullable=False,
    )
    scenario = Column(String(40), nullable=False, default="batch_expansion", server_default="batch_expansion")
    start_date = Column(Date, nullable=False)
    end_date = Column(Date, nullable=False)
    daily_start_time = Column(Time, nullable=False)
    daily_end_time = Column(Time, nullable=False)
    sessions_per_week = Column(Integer, nullable=False)
    hours_per_session = Column(Float, nullable=False)
    working_days = Column(String(32), nullable=False)
    holidays = Column(Text, nullable=True)
    required_room_type = Column(String(100), nullable=True)
    created_schedule_count = Column(Integer, nullable=False, default=0, server_default="0")
    status = Column(String(20), nullable=False, default="Applied", server_default="Applied")
    applied_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    applied_by_name = Column(String(150), nullable=True)
    applied_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    undone_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    undone_by_name = Column(String(150), nullable=True)
    undone_at = Column(DateTime, nullable=True)

    __table_args__ = (
        CheckConstraint("scenario = 'batch_expansion'", name="ck_timetable_apply_batches_scenario"),
        CheckConstraint("status IN ('Applied', 'Undone')", name="ck_timetable_apply_batches_status"),
    )


class ResourceUtilisation(Base):
    __tablename__ = "resource_utilisation"

    __table_args__ = (
        UniqueConstraint(
            "room_id",
            "utilisation_date",
            name="unique_room_utilisation_date",
        ),
    )

    id = Column(Integer, primary_key=True)

    room_id = Column(
        Integer,
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
    )

    utilisation_date = Column(Date, nullable=False)
    available_hours = Column(Numeric(6, 2), nullable=False)
    occupied_hours = Column(Numeric(6, 2), nullable=False)

    utilisation_percentage = Column(
        Numeric(6, 2),
        Computed(
            """
            CASE
                WHEN available_hours > 0
                THEN ROUND(
                    (occupied_hours / available_hours) * 100,
                    2
                )
                ELSE 0
            END
            """,
            persisted=True,
        ),
        nullable=True,
    )

    created_at = Column(DateTime, nullable=True)


class RoomUtilisationHistory(Base):
    __tablename__ = "room_utilisation_history"

    __table_args__ = (
        UniqueConstraint(
            "room_id",
            "utilisation_date",
            name="uq_room_history_room_date",
        ),
    )

    id = Column(Integer, primary_key=True)

    room_id = Column(
        Integer,
        ForeignKey("rooms.id"),
        nullable=False,
    )

    utilisation_date = Column(Date, nullable=False)
    available_hours = Column(Numeric(5, 2), nullable=False)
    occupied_hours = Column(Numeric(5, 2), nullable=False)
    utilisation_percentage = Column(Numeric(5, 2), nullable=False)
    schedule_count = Column(Integer, nullable=False)
    generated_at = Column(DateTime, nullable=True)
    data_source = Column(String(20), nullable=False)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)

    username = Column(
        String(80),
        unique=True,
        nullable=False,
        index=True,
    )

    # Encrypted email; HMAC index supports exact email lookup.
    email = Column(EncryptedText(), nullable=False)

    email_lookup_hash = Column(
        String(64),
        nullable=False,
        unique=True,
        index=True,
    )

    full_name = Column(EncryptedText(), nullable=False)
    mobile_number = Column(EncryptedText(), nullable=True)
    gender = Column(EncryptedText(), nullable=True)
    date_of_birth = Column(EncryptedDate(), nullable=True)

    # Passwords remain one-way Argon2 hashes, never reversible encryption.
    password_hash = Column(String(255), nullable=False)

    role = Column(String(30), nullable=False, default="Staff")
    requested_role = Column(String(30), nullable=True)
    department = Column(String(100), nullable=True)
    designation_or_course = Column(String(150), nullable=True)
    address = Column(EncryptedText(), nullable=True)
    employee_or_student_id = Column(String(80), nullable=True)

    faculty_id = Column(
        Integer,
        ForeignKey("faculty.id", ondelete="SET NULL"),
        nullable=True,
    )

    account_status = Column(
        String(20),
        nullable=False,
        default="Pending",
        index=True,
    )

    status_reason = Column(EncryptedText(), nullable=True)

    reviewed_by = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    reviewed_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    is_email_verified = Column(Boolean, nullable=False, default=False)
    failed_login_attempts = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime, nullable=True)
    last_login_at = Column(DateTime, nullable=True)

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )

    updated_at = Column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False,
    )

    faculty = relationship("Faculty")

    reviewer = relationship(
        "User",
        remote_side=[id],
        foreign_keys=[reviewed_by],
    )

    sessions = relationship(
        "UserSession",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    tokens = relationship(
        "AuthToken",
        back_populates="user",
        cascade="all, delete-orphan",
    )

def _set_user_email_lookup_hash(mapper, connection, target):
    state = inspect(target)

    email_changed = state.attrs.email.history.has_changes()
    lookup_missing = not target.email_lookup_hash

    if email_changed or lookup_missing:
        if not target.email:
            raise ValueError("User email cannot be empty.")

        normalized_email = normalize_email(target.email)

        target.email = normalized_email
        target.email_lookup_hash = email_lookup_hash(normalized_email)


event.listen(User, "before_insert", _set_user_email_lookup_hash)
event.listen(User, "before_update", _set_user_email_lookup_hash)

class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
	
    admin_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    target_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    action = Column(String(50), nullable=False, index=True)
    details = Column(EncryptedText(), nullable=True)
    ip_address = Column(EncryptedText(), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    admin_user = relationship("User", foreign_keys=[admin_user_id])
    target_user = relationship("User", foreign_keys=[target_user_id])



class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # Authentication fields remain queryable.
    token_jti = Column(String(64), unique=True, nullable=False, index=True)
    refresh_token_hash = Column(String(128), unique=True, nullable=False, index=True)

    remember_me = Column(Boolean, nullable=False, default=False)
    expires_at = Column(DateTime, nullable=False)
    revoked_at = Column(DateTime, nullable=True)

    # Sensitive session metadata encrypted at rest.
    ip_address = Column(EncryptedText(), nullable=True)
    user_agent = Column(EncryptedText(), nullable=True)

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )

    user = relationship("User", back_populates="sessions")


class AuthToken(Base):
    __tablename__ = "auth_tokens"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    token_type = Column(String(30), nullable=False)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    user = relationship("User", back_populates="tokens")


class EmailOTP(Base):
    __tablename__ = "email_otps"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )

    otp_hash = Column(String(64), nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    expires_at = Column(DateTime, nullable=False)
    last_sent_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )


class RegistrationEmailOTP(Base):
    __tablename__ = "registration_email_otps"

    id = Column(Integer, primary_key=True, index=True)
    email_lookup_hash = Column(String(64), nullable=False, unique=True, index=True)
    otp_hash = Column(String(64), nullable=False)
    verification_token_hash = Column(String(64), nullable=True, index=True)
    attempts = Column(Integer, nullable=False, default=0)
    expires_at = Column(DateTime, nullable=False)
    last_sent_at = Column(DateTime, nullable=False)
    verified_at = Column(DateTime, nullable=True)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class Student(Base):
    __tablename__ = "students"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(String(40), unique=True, nullable=False, index=True)

    # Encrypted personal information
    student_name = Column(EncryptedText(), nullable=False)

    batch_code = Column(String(40), nullable=True, index=True)

    batch_id = Column(
        Integer,
        ForeignKey("batches.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    email = Column(EncryptedText(), nullable=True)
    phone = Column(EncryptedText(), nullable=True)
    biometric_card_uid = Column(EncryptedText(), nullable=True)

    # Operational status remains queryable
    status = Column(String(20), nullable=False, default="Active")
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)



class AttendanceLog(Base):
    __tablename__ = "attendance_logs"

    id = Column(Integer, primary_key=True, index=True)
    

         # UUID generated by the source device for duplicate event protection.
    # Nullable to preserve compatibility with historical records.
    event_id = Column(
        String(36),
        nullable=True,
        unique=True,
        index=True,
    )


    # Operational identifier remains queryable.
    student_id = Column(String(40), nullable=False, index=True)

    # Student personal information encrypted at rest.
    student_name = Column(EncryptedText(), nullable=True)

    room_id = Column(Integer, nullable=False, index=True)
    punch_type = Column(String(10), nullable=False)
    source = Column(String(20), nullable=False, default="HTTP")

    punch_timestamp = Column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        index=True,
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
    )



class FreeSlotBooking(Base):
    __tablename__ = "free_slot_bookings"

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(Integer, nullable=False, index=True)

    # Personal and booking-related information encrypted at rest.
    batch_name = Column(EncryptedText(), nullable=False)
    faculty_name = Column(EncryptedText(), nullable=False)
    session_title = Column(EncryptedText(), nullable=False)

    start_time = Column(String(20), nullable=False)
    end_time = Column(String(20), nullable=False)
    booking_date = Column(Date, nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)



class AlertDismissal(Base):
    __tablename__ = "alert_dismissals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    alert_id = Column(String(100), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="read")
    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)



class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    id = Column(Integer, primary_key=True, index=True)

    # Recipient email encrypted at rest.
    recipient_email = Column(
        EncryptedText(),
        nullable=False,
        default="pandasambitsuman@gmail.com",
    )

    email_alerts_enabled = Column(Boolean, nullable=False, default=True)
    min_severity = Column(String(20), nullable=False, default="Medium")
    notify_equipment_maintenance = Column(Boolean, nullable=False, default=True)
    notify_pending_users = Column(Boolean, nullable=False, default=True)
    notify_schedule_conflicts = Column(Boolean, nullable=False, default=True)

    updated_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    updated_at = Column(DateTime, default=datetime.utcnow, nullable=False)




class NotificationDispatchLog(Base):
    __tablename__ = "notification_dispatch_logs"

    id = Column(Integer, primary_key=True, index=True)
    alert_id = Column(String(100), nullable=True, index=True)

    # SHA-256 fingerprint for duplicate dispatch prevention.
    fingerprint = Column(String(64), nullable=True, index=True)

    # Recipient email encrypted at rest.
    recipient_email = Column(EncryptedText(), nullable=False)

    subject = Column(String(255), nullable=False)
    channel = Column(String(20), nullable=False, default="SMTP")
    status = Column(String(20), nullable=False, default="Simulated")

    # Delivery details encrypted at rest.
    detail = Column(EncryptedText(), nullable=True)

    triggered_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

class PcOccupancySession(Base):
    """
    Tracks automatic PC allocation during active student lab sessions.
    Released allocations remain stored for historical reporting.
    """

    __tablename__ = "pc_occupancy_sessions"

    id = Column(Integer, primary_key=True, index=True)

    equipment_id = Column(
        Integer,
        ForeignKey("equipment.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    student_id = Column(String(40), nullable=False, index=True)

    room_id = Column(
        Integer,
        ForeignKey("rooms.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    allocated_at = Column(
        DateTime,
        nullable=False,
        default=datetime.now,
    )

    released_at = Column(DateTime, nullable=True)

    status = Column(
        String(20),
        nullable=False,
        default="ACTIVE",
        server_default="ACTIVE",
    )

    __table_args__ = (
        Index(
            "uq_pc_occupancy_active_equipment",
            "equipment_id",
            unique=True,
            postgresql_where=text("status = 'ACTIVE'"),
        ),
        Index(
            "uq_pc_occupancy_active_student_room",
            "student_id",
            "room_id",
            unique=True,
            postgresql_where=text("status = 'ACTIVE'"),
        ),
    )


class LabBench(Base):
    __tablename__ = "lab_benches"

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    bench_code = Column(String(40), nullable=False, unique=True)
    bench_name = Column(String(100), nullable=False)
    bench_role = Column(String(20), nullable=False, default="TEAM", server_default="TEAM")  # TEAM | INSTRUCTOR
    seat_capacity = Column(Integer, nullable=False, default=5, server_default="5")
    pos_x = Column(Float, nullable=False, default=0.0)
    pos_z = Column(Float, nullable=False, default=0.0)
    rotation_deg = Column(Float, nullable=False, default=0.0)
    has_soldering_station = Column(Boolean, nullable=False, default=True, server_default="true")
    has_multimeter = Column(Boolean, nullable=False, default=True, server_default="true")
    has_toolkit = Column(Boolean, nullable=False, default=True, server_default="true")
    has_esd_mat = Column(Boolean, nullable=False, default=True, server_default="true")
    has_drone_stand = Column(Boolean, nullable=False, default=True, server_default="true")
    # Session-scoped safety checklist: propellers removed during bench testing
    props_removed_session_date = Column(Date, nullable=True)
    props_removed_verified_at = Column(DateTime, nullable=True)
    props_removed_verified_by = Column(String(120), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=True)


class DronePart(Base):
    __tablename__ = "drone_parts"

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    part_code = Column(String(50), nullable=False, unique=True)
    name = Column(String(120), nullable=False)
    category = Column(String(60), nullable=False)
    is_lipo_battery = Column(Boolean, nullable=False, default=False, server_default="false")
    # Nullable stock quantities: NULL means "Not recorded".
    # Invariant when recorded: total_qty = available_qty + issued_qty + faulty_qty.
    total_qty = Column(Integer, nullable=True)
    available_qty = Column(Integer, nullable=True)
    issued_qty = Column(Integer, nullable=False, default=0, server_default="0")
    faulty_qty = Column(Integer, nullable=False, default=0, server_default="0")
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now, nullable=True)

    __table_args__ = (
        CheckConstraint("available_qty IS NULL OR available_qty >= 0", name="ck_drone_parts_avail_nonneg"),
        CheckConstraint("issued_qty >= 0", name="ck_drone_parts_issued_nonneg"),
        CheckConstraint("faulty_qty >= 0", name="ck_drone_parts_faulty_nonneg"),
        CheckConstraint("total_qty IS NULL OR total_qty >= 0", name="ck_drone_parts_total_nonneg"),
        CheckConstraint(
            "total_qty IS NULL OR (available_qty IS NOT NULL AND total_qty = available_qty + issued_qty + faulty_qty)",
            name="ck_drone_parts_total_balance",
        ),
    )


class LipoBattery(Base):
    __tablename__ = "lipo_batteries"

    id = Column(Integer, primary_key=True)
    part_id = Column(Integer, ForeignKey("drone_parts.id", ondelete="CASCADE"), nullable=False, index=True)
    battery_code = Column(String(50), nullable=False, unique=True)
    # stored | charging | in_use | damaged
    status = Column(String(20), nullable=False, default="stored", server_default="stored")
    bench_id = Column(Integer, ForeignKey("lab_benches.id", ondelete="SET NULL"), nullable=True, index=True)
    note = Column(String(240), nullable=True)
    updated_by = Column(String(120), nullable=True)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('stored', 'charging', 'in_use', 'damaged')",
            name="ck_lipo_batteries_status",
        ),
    )


class DronePartTransaction(Base):
    __tablename__ = "drone_part_transactions"

    id = Column(Integer, primary_key=True)
    part_id = Column(Integer, ForeignKey("drone_parts.id", ondelete="CASCADE"), nullable=False, index=True)
    bench_id = Column(Integer, ForeignKey("lab_benches.id", ondelete="SET NULL"), nullable=True, index=True)
    battery_id = Column(Integer, ForeignKey("lipo_batteries.id", ondelete="SET NULL"), nullable=True, index=True)
    # ISSUE | RETURN | MARK_FAULTY | STOCK_SET | BATTERY_STATUS
    action = Column(String(30), nullable=False)
    # For MARK_FAULTY: 'available' | 'issued'
    source = Column(String(20), nullable=True)
    quantity = Column(Integer, nullable=False, default=1)
    note = Column(String(240), nullable=True)
    performed_by = Column(String(120), nullable=False)
    created_at = Column(DateTime, default=datetime.now, nullable=False)


class StartupTeam(Base):
    __tablename__ = "startup_teams"

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="RESTRICT"), nullable=False, index=True)
    team_name = Column(String(120), nullable=False)
    location_label = Column(String(80), nullable=True)  # Cabin or desk label
    members_count = Column(Integer, nullable=False, default=0, server_default="0")
    status = Column(String(20), nullable=False, default="Active", server_default="Active")
    joined_date = Column(Date, nullable=True)
    updated_by = Column(String(120), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=True)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now, nullable=True)

    __table_args__ = (
        CheckConstraint("members_count >= 0", name="ck_startup_teams_members_nonneg"),
        CheckConstraint(
            "status IN ('Active', 'Graduated', 'Inactive')",
            name="ck_startup_teams_status",
        ),
    )


class RoomEvent(Base):
    __tablename__ = "room_events"

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="RESTRICT"), nullable=False, index=True)
    title = Column(String(160), nullable=False)
    organiser = Column(String(120), nullable=False)
    event_date = Column(Date, nullable=False, index=True)
    start_time = Column(Time, nullable=False)
    end_time = Column(Time, nullable=False)
    expected_attendees = Column(Integer, nullable=False, default=0, server_default="0")
    status = Column(String(20), nullable=False, default="Scheduled", server_default="Scheduled")
    created_by = Column(String(120), nullable=True)
    created_at = Column(DateTime, default=datetime.now, nullable=True)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now, nullable=True)

    __table_args__ = (
        CheckConstraint("end_time > start_time", name="ck_room_events_time_order"),
        CheckConstraint("expected_attendees >= 0", name="ck_room_events_attendees_nonneg"),
        CheckConstraint(
            "status IN ('Scheduled', 'Completed', 'Cancelled')",
            name="ck_room_events_status",
        ),
    )


class EquipmentLoan(Base):
    __tablename__ = "equipment_loans"

    id = Column(Integer, primary_key=True)
    equipment_id = Column(Integer, ForeignKey("equipment.id", ondelete="RESTRICT"), nullable=False)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="RESTRICT"), nullable=False)
    issued_to = Column(String(120), nullable=False)
    purpose = Column(String(200), nullable=True)
    issued_at = Column(DateTime, nullable=False, default=datetime.now)
    returned_at = Column(DateTime, nullable=True)
    status = Column(String(20), nullable=False, default="ISSUED", server_default="ISSUED")
    performed_by = Column(String(120), nullable=False)
    notes = Column(String(300), nullable=True)

    __table_args__ = (
        CheckConstraint("status IN ('ISSUED', 'RETURNED')", name="ck_equipment_loans_status"),
    )


class SoftwareLicense(Base):
    __tablename__ = "software_licenses"

    id = Column(Integer, primary_key=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False)
    tool_name = Column(String(120), nullable=False)
    vendor = Column(String(120), nullable=True)
    license_type = Column(String(80), nullable=True)
    seats = Column(Integer, nullable=True)
    expiry_date = Column(Date, nullable=True)
    notes = Column(String(300), nullable=True)
    updated_at = Column(DateTime, nullable=True)

    __table_args__ = (
        CheckConstraint("seats IS NULL OR seats >= 0", name="ck_software_licenses_seats_nonneg"),
    )
