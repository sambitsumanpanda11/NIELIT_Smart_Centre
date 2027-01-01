# Task: 3D Digital Twin for labs and classrooms

## Your role
Act as a senior 3D designer and React engineer. Build a realistic, accurate, real-time 3D digital twin inside this existing project.

## Project context
- Path: `D:\Project\nielit-smart_centre`
- React + Vite frontend, FastAPI backend, SQLAlchemy 2.0, PostgreSQL, MQTT attendance
- A Digital Twin view already exists, but the simulation does not work properly for all labs and classrooms.

## References (in `docs/reference/`)
- `current-ui.png`: keep its header, status colours and occupant details.
- `layout-3d.png`: match its room layout and furniture. Its labels are Indonesian (Kursi = chair, Guru = teacher); use English labels in the app.

## Step 1: Inspect before coding
1. Read the existing Digital Twin components, room and seat models, API routes and MQTT handlers.
2. Find why some labs and classrooms fail. Report the root cause with file and line.
3. Write an implementation plan and wait for my approval.

Reuse existing models and endpoints. Do not invent new ones without listing them in the plan. Do not put fake data in production code.

## Step 2: Tech
- `three`, `@react-three/fiber`, `@react-three/drei`, using versions compatible with the installed React (fiber 8 for React 18, fiber 9 for React 19).
- Build furniture from code geometry (rounded boxes, cylinders). No external model downloads.

## Step 3: Data-driven rooms
One renderer for every room. No hard-coded seat counts or room IDs.

```json
{
  "roomId": "lab-1",
  "type": "lab | classroom",
  "name": "Computer Lab 1",
  "size": { "width": 14, "depth": 8 },
  "seats": [{ "id": "WS-01", "asset": "PC-001", "x": 0, "z": 0, "rotation": 0 }],
  "instructor": { "x": 6, "z": 0, "rotation": -90 }
}
```
Units are metres, rotation is in degrees. Keep live status separate from layout, keyed by seat id. Map this shape onto the existing database models.

## Step 4: Layout for the 32-seat lab
- Two island blocks with a walking aisle between them.
- Each block has two rows of 8 desks, back to back, chairs on the outer sides.
- Seat 1 is front right. Numbers run right to left: 1-8, then 9-16, 17-24 and 25-32 moving towards the back of the plan.
- Instructor desk on the right, whiteboard on the right wall, door and plants in the corners.
- If a room has a different seat count in the database, the database wins.
- Classrooms use benches or desks without PCs, facing the board.

## Step 5: Visual quality
- Real proportions: desk 1.2 x 0.6 x 0.75 m, seat height 0.45 m.
- Wood desktops, dark metal legs, blue office chairs, monitor, keyboard, mouse, CPU.
- Light tiled floor, low walls so nothing hides the seats.
- Soft ambient light plus one shadow-casting directional light.
- Screen glow and a floor marker show status: vacant green, occupied red, offline grey, fault amber.
- Status must also be readable as text, not by colour alone.

## Step 6: Interaction
- Orbit, pan and zoom with limits so the camera never goes under the floor.
- Camera presets: Isometric, Top, Instructor view, Reset.
- Hover highlights a seat. Click opens a panel with seat, asset, occupant, status and last update.
- Room selector, live vacant and occupied counts, search by seat or student.
- Occupancy updates from the existing MQTT flow through the backend, without reloading the scene.

## Step 7: Performance and reliability
- Use instancing for repeated furniture.
- Target 60 FPS with 60 seats on an ordinary lab PC.
- Loading, empty, error and disconnected states. A bad room record must not crash the view.
- Works on mobile, with a 2D list fallback if WebGL is unavailable.
- Save files as UTF-8. Fix the `?` characters now showing in headings.

## Done when
- Every lab and classroom in the database renders correctly.
- A simulated MQTT event updates the correct seat in the correct room.
- No console errors, and `npm run build` passes.
- You have opened each room in the browser and attached screenshots, compared with `layout-3d.png`.
