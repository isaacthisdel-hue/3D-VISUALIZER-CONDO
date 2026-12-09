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

In model view, click any floor to teleport there. You can also click the minimap.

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
| opening `type: "door"` | `hinge: "start" or "end"`, `swing: 1 or -1` (+1 means toward +y on horizontal walls, toward +x on vertical walls), `style: "solid" / "glass" / "bifold" / "entry"` |
| `columns[]` | Solid rectangles `[x0, y0, x1, y1]` |
| `rooms[]` | Name, dimension label, `rects` (used for the "you're in…" tag), `light` (ceiling light position) |
| `floorZones[]` / `ceilingZones[]` | Tile areas / lowered ceilings |
| `fixtures[]` | Kitchen, bathrooms, closets: always shown |
| `furniture[]` | Suggested layout: toggled with **F** |
| `site` | Compass bearing of the plan's top edge (`planUpBearing`), floor, environment preset |
| `tower` | Footprint of the whole building and the neighbouring masses on the same floor |

### Furniture
Each item is `{ "type", "x", "y", "w", "d", "rot" }` (feet, center of the footprint, `rot` in degrees clockwise; at `rot: 0` the front faces down the plan).

Available types: `sofa`, `armchair`, `coffeeTable`, `sideTable`, `mediaConsole`, `tv`, `plant`, `floorLamp`, `diningTable` (`seats`), `barStool`, `bed` (`size`), `nightstand`, `dresser` (`low`), `desk`, `officeChair`, `bookshelf`, `wardrobe`, `rug` (`color`), `loungeChair`, `outdoorTable`.
Fixtures: `island`, `counter` (`uppers`, `rangeOffset`), `fridge`, `pantry`, `vanity` (`sinks`), `toilet`, `shower`, `tub`, `linen`, `washerDryer`, `closetRod`.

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
- The 8'-0" ceiling noted on the plan is applied to the master bedroom; 9'-0" everywhere else (assumed).
- The city around is stylised (low-poly massing). Landmarks are placed by real bearing and distance, but the neighbouring towers are approximate.
