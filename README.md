# Condo Walk: 3D apartment walkthroughs

Floor plans rebuilt to scale in 3D. You walk through at eye height (1.65 m), open and close the doors, turn the furniture on or off, change the time of day and the floor, and check the real view out the windows (Pointe-Nord, Île-des-Sœurs, Montréal).

Built with **Vite + Three.js**. It's a static site with no backend and no image assets: every texture and model is generated in code.

## Controls
| Desktop | Phone / tablet |
|---|---|
| **WASD / arrow keys** to walk, **Shift** to go faster | Left **joystick** to walk |
| **Mouse** to look | **Drag** anywhere to look |
| **Click / E** opens or closes the door you're looking at | **Tap** a door |
| **F** turns furniture on/off, **M** switches to model view | Buttons at the top |
| **T** starts the sun time-lapse (24 h in 1 min); **T** again goes back to normal daylight | ☀ Time-lapse button |
| **Esc** frees the mouse to use the menus; click the view to walk again | — |

In model view, click any floor to teleport there. You can also click the minimap.

## Furniture editor (hidden)
Not shown on the main page. Open it with **Shift+E**, a **long press on the apartment title** (phones), or by adding `?edit` to the apartment link.
- Click a piece to select it, drag to move it (3" grid, **G** toggles it). **R** rotates 15° (**Shift+R** 90°), arrow keys nudge 1" (**Shift** 1 ft), **Ctrl+D** duplicates, **Delete** removes, **Ctrl+Z / Ctrl+Shift+Z** undo/redo.
- The right panel shows exact sizes (ft-in and cm) and lets you type X, Y, width, depth, rotation and colour, plus per-type options (bed size, seats, monitors, PC, LED…). A red outline means the piece hits a wall or another piece.
- **</> JSON**: edit a piece, or the whole layout, as raw JSON. Fully programmable.
- Tools: top view (**V**), low walls (**C**), tape measure (**Q**), walk-test (🚶).
- **Configs**: *Enregistrer* saves the setup as a numbered config (#1, #2…) in this browser. *Copier le lien* makes a link that opens exactly that setup on any device (the code is in the URL, nothing is uploaded).
- The **Meublé ▾** button lets anyone switch between Empty / Original plan / saved configs, pick a style (Scandinave, Moderne foncé, Chalet, Minimal blanc), or paste a config code.

## Mirrors
Bathroom vanities have real reflective mirrors, and you show up in them as a blocky blond avatar that walks with you (`src/viewer/Avatar.js`). The avatar is only rendered inside reflections.

## Sun study (☀ Time-lapse)
- Pick **Today**, **Summer (June 21)** or **Winter (Dec 21)**, then press **▶ Time-lapse**: a full 24 h plays in 60 s (`LAPSE_SECONDS` in `src/viewer/Viewer.js`).
- The sun's real path for both solstices is drawn in the sky with hour marks (orange = June 21, blue = Dec 21), plus N/E/S/O on the horizon.
- The panel shows sunrise/sunset times and directions, solar noon height, and the **hours of direct sun on each façade** of the unit.
- Sun position uses the NOAA algorithm (`src/env/solar.js`) for the building's latitude/longitude with Montréal daylight-saving rules. It matches published Montréal sunrise/sunset times within ~2 min. Direct-sun hours ignore shading from neighbouring towers; the 3D shadows include them.

## Run locally
```bash
npm install
npm run dev
```

## Deploy (Vercel)
Import the GitHub repo in Vercel. The Vite framework is detected automatically: build `npm run build`, output `dist`. Nothing else to configure.

## Adding an apartment
1. Copy `public/apartments/evolo-flex-601-2701.json` to a new file, e.g. `my-condo.json`.
2. Add it to `public/apartments/index.json`:
   ```json
   { "id": "my-condo", "file": "my-condo.json" }
   ```
3. Edit the geometry. **All plan coordinates are in feet**: `x` runs to the right on the plan, `y` runs down, and the origin is the outer top-left corner.

| Key | What it is |
|---|---|
| `outline` | Outer polygon of the unit (floor + ceiling shape) |
| `walls[]` | Axis-aligned wall centerlines `a → b`, thickness `t`. `openings[]` are positioned with **absolute** coordinates along the wall (`from`, `to`) |
| opening `type: "window"` | `sill` and `head` heights in feet |
| opening `type: "door"` | `hinge: "start" or "end"`, `swing: 1 or -1` (+1 means toward +y on horizontal walls, toward +x on vertical walls), `style: "solid" / "glass" / "bifold" / "entry" / "slider"` (sliding patio door, `slideDir: ±1`) |
| `columns[]` | Solid rectangles `[x0, y0, x1, y1]` |
| `rooms[]` | Name, dimension label, `rects` (used for the "you're in…" tag), `light` (ceiling light position) |
| `floorZones[]` / `ceilingZones[]` | Tile areas / lowered ceilings |
| `fixtures[]` | Kitchen, bathrooms, closets: always shown |
| `furniture[]` | Suggested layout: toggled with **F** |
| `site` | `lat`/`lon` of the building, compass bearing of the plan's top edge (`planUpBearing`, from the plan's north arrow), floor, environment preset, `facades` (name + `planAngle`: 0 = plan top, −90 = plan left…) for the sun panel |
| `tower` | Footprint of the whole building and the neighbouring masses on the same floor |

### Furniture
Each item is `{ "type", "x", "y", "w", "d", "rot" }` (feet, center of the footprint, `rot` in degrees clockwise; at `rot: 0` the front faces down the plan).

Available types: `sofa`, `armchair`, `gamingChair`, `art` (`h`, `z` = centre height in m, `seed`), `fruitBowl`, `pendant`, `coffeeTable`, `sideTable`, `mediaConsole`, `tv`, `plant`, `floorLamp`, `diningTable` (`seats`), `desk` (`monitors`, `pc`, `led`), `barStool`, `bed` (`size`), `nightstand`, `dresser` (`low`), `desk`, `officeChair`, `bookshelf`, `wardrobe`, `rug` (`color`), `loungeChair`, `outdoorTable`.
Fixtures: `island`, `counter` (`uppers`, `rangeOffset`), `fridge`, `pantry`, `vanity` (`sinks`), `toilet`, `shower`, `tub`, `linen`, `washerDryer`, `closetRod`, `towelBar`, `tileWall`.

Most types accept `color`. New types go in `src/viewer/furniture.js`.

## Project layout
```
public/apartments/       apartment data (one JSON per unit + index.json)
src/picker.js            home page (cards with plan thumbnails drawn from the data)
src/viewer/Viewer.js     3D viewer, HUD, modes, minimap
src/viewer/buildApartment.js   JSON → walls / doors / windows / floors / ceilings
src/viewer/furniture.js  furniture & fixture library
src/viewer/Player.js     first-person movement + collisions
src/env/Environment.js   sky, sun (real solar position for Montréal), water, tower
src/env/montreal.js      stylised Montréal by real compass bearing & distance
```

## Accuracy notes (Evolo FLEX 601-2701)
- Geometry was measured from the developer plan and calibrated on the labelled room sizes. Master bedroom 10'-5" × 12'-11" vs 10'-6" × 13'-0" on the plan, living room 16'-0" wide. Expect about ±3 in.
- The outline encloses ~1,334 ft² measured to the outside of every wall. The plan's gross 1,245 ft² counts only half of the shared walls, so the gap comes mostly from wall thickness.
- Orientation: the plan's north arrow puts the living-room/balcony side facing **north-east (49°)** and the bedroom side facing **north-west (319°)**. Location: Evolo FLEX lot next to Evolo 2 (299 rue de la Rotonde), ~45.4710, −73.5358.
- The master-bedroom opening to the balcony is modelled as a sliding patio door.
- The 8'-0" ceiling noted on the plan is applied to the master bedroom; 9'-0" everywhere else (assumed).
- The city around is stylised (low-poly massing). Landmarks are placed by real bearing and distance, but the neighbouring towers are approximate.
