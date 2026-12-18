# site-file

ملف الموقع - تطبيق مواقع كاميرات المراقبة

`site-file-app.zip` is the built app (bundled JS, CSS, icons, pdf.js). The Pages workflow unpacks it and serves it at https://khaledmohamed95.github.io/site-file/ .

## Hand patches on the bundle

The app's TypeScript sources are not kept in this repo, so `app.js` inside the archive carries a chain of hand patches. Rebuild it from a clean bundle by running the scripts in `tools/` in this order:

    node tools/patch-coverage.mjs      app.js app.js.1
    node tools/patch-doors.mjs         app.js.1 app.js.2
    node tools/patch-keys.mjs          app.js.2 app.js.3
    node tools/patch-room-sides.mjs    app.js.3 app.js.4
    node tools/patch-coverage2.mjs     app.js.4 app.js.5
    node tools/patch-quote.mjs         app.js.5 app.js.6
    node tools/patch-recorder.mjs      app.js.6 app.js.7
    node tools/patch-edit.mjs          app.js.7 app.js.8
    node tools/patch-reach.mjs         app.js.8 app.js.new

then rezip. Each script is idempotent (it reports "already applied" on a patched bundle) and checks the result parses before writing. Order matters: always rebuild the whole chain from a clean bundle.

What the chain adds:

- **Camera coverage fade** (`patch-coverage.mjs`): the field-of-view sector used to be one flat wash at 14% over the whole wedge, which covered an uploaded PDF plan. It is now painted with a radial gradient that starts light at the camera and fades to almost nothing by 60% of the sector. Wedge angle, room clipping and the coverage percentage are unchanged.
- **Doors** (`patch-doors.mjs`): a door per room, placed on a wall, draggable along it, drawn as a CAD-style arc with width, hinge side and swing direction controls.
- **Delete key** (`patch-keys.mjs`): Delete/Backspace removes the selected camera, door, room or corner.
- **Coverage that matches the drawing** (`patch-coverage2.mjs`): the per-room percentage used to count any point inside a camera's lens angle at any distance, so a camera in one room gave the room next door a high number through the wall. It now counts a point only when it is inside the room, inside the camera's drawn reach, and no wall lies between. Angles and cones are untouched; every room's number drops.
- **Recorder kind** (`patch-recorder.mjs`): the recorder on the plan is a DVR or an NVR, switched with two chips in the devices tab, priced per kind in the price list and named by kind in the quotation. Storage stays driven by channels and the camera count, not by the recorder type.
- **Quote with camera lines and quantities** (`patch-quote.mjs`): a camera that matches a device in the price list becomes its own line with quantity and price; a camera with no price gets a line of its own marked «بدون سعر» so it cannot be silently left out of the total. Every line carries an editable quantity beside its price, and the line total and grand total follow it. Quantities are stored per site.
- **Camera reach follows the room** (`patch-reach.mjs`): the reach helper measured the distance from the camera to the room's farthest corner and then clamped it to 24% of the plan width, so a 4.2 x 4.2 room's cone stopped around 2.6 m and never reached the far wall or the door. It now returns that measured distance (same 6% floor). Lens angles, the clipping to the room's walls, the drawing and the controls are untouched; the per-room coverage percentage follows the same reach, so it rises where the cone now reaches.
- **Shape editing: undo, save and cancel** (`patch-edit.mjs`): editing a room's corners keeps a history. A corner drag, an added corner, a deleted corner and a wall length are each one step back (تراجع) or forward (إعادة), and «إلغاء» puts the room back exactly as it was when editing started (geometry, doors and the cameras that moved with it). «حفظ» closes the edit and keeps the shape. Tapping near a corner selects it instead of adding a new corner on top of it, and tapping the selected corner again deletes it. The recorder marker on the plan now names the kind that is actually placed (DVR or NVR), and a backup keeps the kind.
- **Per-wall measurements** (`patch-room-sides.mjs`): press «المقاسات» on a room, tap one of its walls and type that wall's length. The stored lengths are the source of truth: the polygon is re-solved so every wall's drawn length equals its own label and the room's box measurements and area come from that shape. Four equal walls draw a square; when the four lengths fit a rectangle the room is drawn as that rectangle. When a set of lengths cannot close a polygon the app says so and leaves the drawing alone. A first measurement on a room with no measurements yet sets the plan's scale for that room. Corner drags keep the recorded lengths true to the drawing, and the lengths survive a backup export/import.

Deploying is a push to `main` with the archive replaced; the workflow does the rest.
