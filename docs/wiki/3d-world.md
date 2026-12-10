# 3D world

A project can carry a `world.html`. The **3D** button in the canvas header
opens it in a panel under the canvas (drag the handle to resize). Importing a
Wokwi `.zip` keeps `world.html`.

The page runs in a sandboxed iframe (`allow-scripts` only). It reaches the
circuit through `window.velxio`, defined by `worldPreamble.ts`; the editor
side is `worldBridge.ts`.

| `window.velxio` | What it does |
| --- | --- |
| `parts` | `{ id, display?, inputs[{key}], outputs[] }` for each OLED (SSD1306), servo, LDR, DHT22 and PIR in the circuit |
| `ready()` | resolves once the editor has sent `parts` and the theme |
| `set(id, values)` | `lux` (LDR), `temperature` / `humidity` (DHT22), `motion: true` (PIR). Only keys the part lists as inputs are used |
| `display(id, {fps})` | a canvas that always holds the OLED's pixels; `on('display:<id>', cb)` fires per frame. `undisplay(id)` stops it |
| `onFrame(cb)` | `{ t, ratio, running, dt, parts: { [servoId]: { angle } } }` about 30 times a second |
| `model(name)` | bytes of one `.glb` from `/models`. A content hash in the name is ignored; anything but a plain `.glb` name is refused |
| `on(event, cb)` | `reset`, `theme`, `visibility`, `binding`, `command`; returns an unsubscribe function |
| `telemetry(obj)` | page data for the host (currently ignored) |

`desk-robot.glb` is built from the CAD of
[robot_desktop](https://github.com/davidmonterocrespo24/robot_desktop)
(GPL-3.0) by `scripts/make-desk-robot-model.py`.
