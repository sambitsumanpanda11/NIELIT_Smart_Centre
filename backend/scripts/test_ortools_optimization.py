
from ortools.sat.python import cp_model


def optimize_schedule():

    # ---------------------------------
    # 1. SAMPLE ROOMS
    # ---------------------------------

    rooms = [
        {"id": 1, "name": "Classroom 101", "capacity": 30},
        {"id": 2, "name": "Classroom 102", "capacity": 40},
        {"id": 3, "name": "Computer Lab 1", "capacity": 25},
    ]

    # ---------------------------------
    # 2. TRAINING SESSIONS
    # ---------------------------------

    sessions = [
        {
            "id": 1,
            "name": "Python Training",
            "batch_id": 1,
            "faculty_id": 1,
            "batch_size": 25
        },
        {
            "id": 2,
            "name": "Java Training",
            "batch_id": 2,
            "faculty_id": 2,
            "batch_size": 35
        },
        {
            "id": 3,
            "name": "Database Training",
            "batch_id": 3,
            "faculty_id": 1,
            "batch_size": 20
        }
    ]

    # ---------------------------------
    # 3. AVAILABLE TIME SLOTS
    # ---------------------------------

    time_slots = [
        "09:00-11:00",
        "11:00-13:00",
        "14:00-16:00"
    ]

    # ---------------------------------
    # 4. CREATE MODEL
    # ---------------------------------

    model = cp_model.CpModel()

    # Decision variables:
    # x[session, room, time] = 1 or 0

    x = {}

    for s, session in enumerate(sessions):

        for r, room in enumerate(rooms):

            for t, slot in enumerate(time_slots):

                # Only create variables when
                # room capacity is sufficient.

                if room["capacity"] >= session["batch_size"]:

                    x[s, r, t] = model.new_bool_var(
                        f"session_{s}_room_{r}_time_{t}"
                    )

    # ---------------------------------
    # 5. EVERY SESSION GETS ONE SLOT
    # ---------------------------------

    for s in range(len(sessions)):

        assignments = [
            x[s, r, t]
            for r in range(len(rooms))
            for t in range(len(time_slots))
            if (s, r, t) in x
        ]

        model.add(sum(assignments) == 1)

    # ---------------------------------
    # 6. ROOM CONFLICT CONSTRAINT
    # ---------------------------------

    for r in range(len(rooms)):

        for t in range(len(time_slots)):

            room_assignments = [
                x[s, r, t]
                for s in range(len(sessions))
                if (s, r, t) in x
            ]

            model.add(sum(room_assignments) <= 1)

    # ---------------------------------
    # 7. FACULTY CONFLICT CONSTRAINT
    # ---------------------------------

    for faculty_id in set(
        session["faculty_id"] for session in sessions
    ):

        for t in range(len(time_slots)):

            faculty_assignments = [
                x[s, r, t]
                for s, session in enumerate(sessions)
                if session["faculty_id"] == faculty_id
                for r in range(len(rooms))
                if (s, r, t) in x
            ]

            model.add(sum(faculty_assignments) <= 1)

    # ---------------------------------
    # 8. BATCH CONFLICT CONSTRAINT
    # ---------------------------------

    for batch_id in set(
        session["batch_id"] for session in sessions
    ):

        for t in range(len(time_slots)):

            batch_assignments = [
                x[s, r, t]
                for s, session in enumerate(sessions)
                if session["batch_id"] == batch_id
                for r in range(len(rooms))
                if (s, r, t) in x
            ]

            model.add(sum(batch_assignments) <= 1)

    # ---------------------------------
    # 9. OBJECTIVE FUNCTION
    # MINIMISE CAPACITY WASTAGE
    # ---------------------------------

    total_wastage = []

    for (s, r, t), variable in x.items():

        wastage = (
            rooms[r]["capacity"]
            - sessions[s]["batch_size"]
        )

        total_wastage.append(wastage * variable)

    model.minimize(sum(total_wastage))

    # ---------------------------------
    # 10. SOLVE MODEL
    # ---------------------------------

    solver = cp_model.CpSolver()

    solver.parameters.max_time_in_seconds = 10

    status = solver.solve(model)

    # ---------------------------------
    # 11. DISPLAY RESULTS
    # ---------------------------------

    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):

        print("\nOPTIMISED TRAINING SCHEDULE")
        print("=" * 65)

        total_unused_capacity = 0

        for (s, r, t), variable in x.items():

            if solver.value(variable) == 1:

                session = sessions[s]
                room = rooms[r]
                slot = time_slots[t]

                unused = (
                    room["capacity"]
                    - session["batch_size"]
                )

                total_unused_capacity += unused

                print(f"\nSession: {session['name']}")
                print(f"Room: {room['name']}")
                print(f"Time: {slot}")
                print(f"Batch Size: {session['batch_size']}")
                print(f"Room Capacity: {room['capacity']}")
                print(f"Unused Capacity: {unused}")

        print("\n" + "=" * 65)
        print("Total Unused Capacity:", total_unused_capacity)
        print("Solver Status:", solver.status_name(status))

    else:

        print("No feasible schedule found.")
        print("Solver Status:", solver.status_name(status))


if __name__ == "__main__":
    optimize_schedule()
