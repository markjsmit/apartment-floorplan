# Apartment designer — how to work in this repo

Mark is moving into a new apartment and designs it **by talking to you**. He describes things in the terminal
("I have a storage room, 3x3 m, door on the south wall"); you edit JSON files; the 3D viewer in his browser
updates live. You are also his **brainstorm partner**: suggest layouts, point out problems, ask about the
things that matter (light, walking space, storage, what to buy). Heli is his wife; he shares links with her.

Spec: `docs/superpowers/specs/2026-10-23-apartment-designer-design.md`.

## Start of every session

1. `npm run dev` (port 5180) if it isn't running — run it in the background. Mark opens http://localhost:5180.
2. **Read `.ui-state/ui-state.json`** (`npm run -s ui -- state`) before answering anything about "this", "that",
   "it", "here". It has the open room + version, the selection (id, kind, part, name, tags), camera (position cm,
   yaw/pitch, `facing` compass), **`lookingAt`** (what's under the crosshair: id, kind, part, name, hit `point`,
   `distance` cm), person, `mood` (daylight: day / golden / night), `lightMode` (lamps, whole house: off / cozy / work) and the view-only furniture states. "What I'm looking at" = `lookingAt`;
   "this" = `selection` if set, else `lookingAt`. **`measurement`** (when Mark uses 📏 Measure): `from`/`to` surfaces
   (id, name), `axis` (x, y = height, z) and `distanceCm`, measured straight out from the first surface along one
   axis — or `axis: "free"` = straight line between the two clicked spots (Angled mode — F key or button — or two spots on one wall/floor). `.ui-state/events.log` has recent clicks/tab switches.
3. **Edit the version Mark has open** (`version` in ui-state → file in `house/`). Never edit Current while he's
   looking at the AI suggestion, or the other way round.

**References Mark pastes: `<version>:<room>:<id>`** (e.g. `current:living:passage-mirror`, `saved/urban-jungle:living:divider`,
`current:hallway:bedroom-door`). Cmd+C in the viewer with no text selected copies one for the selection (else what's under
the crosshair). Read it as: version = the file (`current` → `house/current.json`, `saved/<slug>` → `house/saved/<slug>.json`,
`suggestion`, `empty` = Current's built-ins), room = the room id in it, id = the item / opening / wall id without the room
prefix, so the full id is `<room>.<id>` (`living.passage-mirror`; walls `living.wall-4`). It names exactly what he means:
edit that object in that version (and say so if it's not the version he has open).

## Talking back through the UI

```
npm run -s ui -- select <id>        # "just in case — I selected the one I mean"
npm run -s ui -- look-at <id>       # select + turn his camera towards it
npm run -s ui -- goto <room> [version]
npm run -s ui -- toast "short message"
npm run -s ui -- workshop [design] [part]   # open the 🪚 Workshop (on that part)
npm run -s ui -- clear
```
Ids: items/openings by id, walls `<room>.wall-<n>` (or their stored id), `<room>.floor`, `<room>.ceiling`.

## Seeing what he sees

`npm run -s snap -- <room> [version] [--cam x,z,yaw,pitch] [--top] [--person heli] [--mood golden] [--lights cozy] [--states storage.door:open]` → prints a PNG
path; read it. Use it to check your own edits and to brainstorm ("from the door it looks like…").
`--cam` is in that room's own coordinates (like ui-state): yaw 0 looks towards the room's -z, positive yaw turns
left. Doesn't touch Mark's ui-state.

## After every edit

`npm run -s check` — schema errors + sanity warnings (unknown ids/materials, openings outside walls, items outside
the room or overlapping, taller than the ceiling). Fix or tell Mark. The viewer keeps the last good data and shows
an error banner while a file is broken.

When Mark gives a **real measurement**, update it, remove its `assumptions` entry, run check, and tell him what it
breaks or changes (furniture no longer fits, a window now blocked, walkway < ~70 cm, door swing hits something).

## Versions (tabs in row 2)

Files: `house/current.json`, `house/suggestion.json` (the "AI suggestion" tab; absent = no tab), `house/saved/<slug>.json`.
**Empty** (`empty`) is always there for every room, derived from Current (not a file): only items with `builtIn: true`
(what stays when the flat is handed over). Start from it with `--from empty` (suggest/save).
Files are whole houses, but **versions are per room**: the tab row shows only the versions for the open room, and
switching changes only that room (every other room keeps its own choice, default Current). A version is offered for a
room when its `meta.rooms` lists it, or (no `meta.rooms`) when its copy of the room differs from Current's.
```
npm run -s versions -- list                                    # shows [rooms: …] when meta.rooms is set
npm run -s versions -- suggest [--from <id>] [--note "..."] [--room <id>]...   # "what if" copy, then edit suggestion.json
npm run -s versions -- save "Bed on left wall" [--from <id>] [--room <id>]...  # snapshot for comparing / stable links
npm run -s versions -- promote [--room <id>]... [--force]     # "make this my main": changed rooms (or just --room) into Current
npm run -s versions -- drop-suggestion
```
`--room` (repeatable) sets `meta.rooms` = the rooms the version is about; pass it when the idea is about one room.
`promote --room` keeps the suggestion for its other changed rooms. After `suggest`, show it:
`npm run -s ui -- goto <room> suggestion` (sets that room's version). Promote reports conflicts (rooms Current also
changed); ask Mark before `--force`. ui-state `version` = the open room's version, `roomVersions` = all non-Current
choices. Links: `?room=X&version=V` (V for room X) `&rv=room:ver,…` (other rooms). Saved-version links never change;
current/suggestion ones do. `meta.archived: true` on a saved version = an old one kept only for reference: ❌ instead of
📌, sorted to the end of the tab row.

## Data model (cm, Y up, degrees)

**Room** (`house/*.json` → `rooms[]`): `id`, `name`, `tags`, `footprint` ([x, z] polygon, any winding; rectangles
are `[[0,0],[W,0],[W,D],[0,D]]`), `ceilingHeight`, `northAngle` (direction of north, degrees clockwise from -z;
0 → edge 0 of a rectangle is the north wall), `floor.material`, `ceiling.material`, `ceiling.lowered[]` (`{id, footprint, height, tags}`: soffits / lowered parts — part of the ceiling, not items), `wallMaterial`,
`walls[]` (optional per edge: `{id, edge, tags, material, thickness}`), `openings[]`, `items[]`, `assumptions[]`.
Walls are auto-derived from the footprint: wall n runs from footprint[n] to footprint[n+1]; compass tags
("north wall") are added automatically.

**One house** (`src/model/layout.ts`): every room keeps its own coordinates; the viewer places all rooms in one
3D space by their **connected doors** — an opening with `leadsTo: {room, opening}` (set it on both sides) puts the
other room so its door sits in this one, through this wall (the wall thickness is the gap between the rooms).
The first room (or `layout.anchor`) stays put. `layout.placements: {roomId: {x, z, rotationDeg}}` pins a room by
hand (only for rooms without a door connection). Unconnected rooms appear off to the side. A connected doorway is
walkable when it's a plain `opening` or its door is open (double-click); one door leaf is drawn per doorway.
`npm run check` warns when doors don't line up, rooms disagree on north, or two rooms leave less than the wall
thickness between them — that usually means a measurement is off: tell Mark which one.

**Opening**: `{id, type: door|window|opening, wall, offset (cm from the wall's start corner to the near edge),
width, height, sill, asset?: door-basic|window-basic, state?, tags}`. Door/window frames are generated to fit.

**Item**: `{id, asset, params, name, tags, against: {wall, offset, gap?, elevation?} | position: [x,y,z] + rotation,
state?, selectWhole (default true), assumptions}`. Big pieces have part `section`s (a wall bed: base / bed /
desk; without explicit ones every group of parts that moves together, e.g. a door leaf + handle, is a section and the rest
`body`): Mark's first click selects the section (ui-state `selection.part` = section name), a second click the whole; an
interaction's `states` limits what double-clicking that part cycles through. Prefer `against` for anything standing at a wall: back on the
wall, front facing the room, `offset` from the wall's start corner to the item's nearest edge.
Item local space: origin back-centre on the floor, +z out of the front.

**Tags** are how Mark names things. When he says "from now on this is the door closet", add that tag to the
selected thing (item/opening/wall tags, or a stored `walls[]` entry for walls). Resolve his words against
names + tags + ids, and if two things match, ask or `select` the one you think he means.

**Assumptions**: `{path, note}` on house/room/item. Anything not listed is treated as measured; the info panel shows them.

Ids are globally unique and room-prefixed: `bedroom.kallax-1`, `storage.door`.

## Assets

- Lamps: parts with `emit` (`point` = a lamp, `area` = LED strip, `glow` = glows only) have a `role`: `functional`
  (ceiling, task, reading; on in 💡 Work) or `decorative` (🕯️ Cozy + Work). An item's `light: "decorative"` overrides it
  (the arc floor lamp). Cozy lights so far: `table-lamp`, `string-lights`, `led-strip` with `role`; `candles` never light.
- Furniture: `assets/furniture/<id>/asset.json` — `parts` (box/cylinder/plane, position = geometry centre in item
  space, optional `pivot` hinge), `states` (per-part rotation/position/visible/material overrides), `defaultState`,
  `interactions` (`{part, action: "cycleStates"}` — double-clicking that part cycles states; other parts don't),
  `params`, `tags`, `source` (license!). Parametric furniture uses a TS generator in `src/model/generators/`
  (`kallax`, `door`, `window`) — add one when a product comes in sizes.
- Textures: `assets/textures/<id>/texture.json` + maps (color/normal/roughness/ao jpg). `tileSize` = real cm one
  tile covers (correct scale matters!). Plain colours are textures with only `fallbackColor`. Only CC0 / self-made;
  record `source` + `license` (public repo). ambientCG has an API: `https://ambientcg.com/api/v2/full_json?q=...`.
- Use real product dimensions (IKEA etc.) and say where they came from in `description`/`source.notes`.

## 🪚 Workshop: furniture Mark builds himself

Separate from the house: `designs/<id>/design.json` (the knobs: sizes in cm, choices, `assumptions`, `notes`, `usedIn`)
+ a design generator in `src/model/design/` (`registry.ts` lists them; first one: `wallBed.ts` = `guest-wall-bed`).
The generator returns **every physical piece** (board, batten, hinge, leg, bracket, owned mattress) as a part with
`name`, `group`, `stock` (a line in the shopping list), `cut` (L × W × T), `notes`, build `step`; its home pose + poses per
state; build `steps`, `checks` (✅/⚠️ clearances), `extras` (screws, glue). Parts with `bom: false` are only drawn (a
hinge's second leaf). `bom.ts`: cut list, sheet layouts (guillotine plan per plywood sheet), timber lengths, shopping list.
- In a room: an ordinary item `{ "asset": "design/<id>" }` (+ params to override the design's). The bundle adds furniture
  `design/<id>` per design. Changing the design changes the room.
- App: 🪚 Workshop (toolbar / phone ☰): 3D (states, 💥 explode, build steps), a picture per part, 🔍 a part alone with its
  sizes, cut list + sheet plans, shopping list (copy as text), build steps, checks. Link: `?workshop=<id>&part=…&wstate=…&step=…&explode=…&alone=1&wtab=cut`.
- Checking by hand: click a part (3D or list) → blue outline, size lines in place, where it sits (floor / window-side edge /
  back); 📏 Measure = 2 clicks (straight + across / up / deep). `designs/<id>/parts.md` lists every component (generated:
  `npm run -s design -- partsfile <id>`; a test fails when it's stale, and tests keep drawn size = cut size = order list).
  In the house, a selected design item has 🪚 Open in the Workshop.
- `npm run -s design -- list | bom <id>` (text: checks, cut list, sheets, shopping) `| snap <id> [--state s] [--part p --alone] [--step n] [--explode 0.6] [--cam yaw,pitch] [--tab cut] [--ui]`
  `| parts <id>` (one PNG per part → `.snaps/design/<id>/`). Read them to check your edits.
- When Mark gives a real size: change `params` in design.json, drop its assumption, look at `design -- bom` checks.

## Other commands

- `npm run -s storage -- [room] [--names]` — usable storage in litres per version (`src/model/storage.ts`: reachable
  Kallax cubes, reachable shelf space + the floor under the lowest shelf, tops up to the ceiling, bed base). `--names`
  writes "(… L)" behind the names of the saved versions about that room; rerun it after changing one.

- **🖼️ Gallery** (`src/app/Gallery.tsx`, `src/model/gallery.ts`): AI photo renders of the plan per room, in the app
  (desktop toolbar, phone ☰ menu; link `?gallery=1` or `?gallery=<room>`, 🔗 Short link = is.gd). Pictures in
  `assets/renders/<room>/<name>.jpg`, listed with captions in `assets/renders/gallery.json`; `npm run gallery` makes the
  thumbs. How to make renders: `sources/HOW-TO-RENDER.md` (local). A new render of the same view replaces the old file.
  **🧪 Experiments** (above the rooms): "how would product X look" renders that are NOT in the 3D model, from a brief in
  `sources/experiments/*.md` → `assets/renders/experiments/<id>/`, `experiments[]` in gallery.json. How:
  `sources/HOW-TO-RENDER-EXPERIMENTS.md` (first a can-I-do-it check for Mark; picks must fit the whole house).
- `npx vitest run` — tests (model: schema, geometry, assets/states, collision, versions, bundle/sanity, url, sun).
- `npm run build` — static site into `dist/`. `npm run release` — check + test + build + publish to `gh-pages`
  (needs a clean git tree; **only when Mark asks** — it publishes). Public URL is in `site.config.json`.
- `/polish` (`.claude/skills/polish/SKILL.md`) — the deeper asset/realism pass Mark runs once in a while.

## Code map

`src/model/` pure TS (schema, geometry, assets, placement, collision, versions, bundle, sanity, lookup) — unit tested.
`src/scene/` three.js/r3f rendering + controls. `src/app/` React UI, store (zustand), URL state, dev link.
`src/data/client.ts` is the only place that talks to the dev server (`import.meta.env.DEV` only).
`tools/` Node CLIs + the Vite plugin (`vite-plugin-house.ts`: bundle, SSE reload, ui-state, commands, static emit).
