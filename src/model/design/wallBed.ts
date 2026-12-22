import type { PartOverride, Vec3 } from '../schema';
import type { Design, DesignCheck, DesignGenerator, DesignMark, DesignPart, DesignStep, Stock } from './types';
import { partWeight } from './bom';
import { cutOf } from './drawn';

const num = (v: unknown, d: number) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const DEG = Math.PI / 180;

type Pose = { position: Vec3; rotation: Vec3 };

/** Turn a pose about an axis along x through (y, z) by a multiple of 90° (positive = +x right-hand rule). */
function rotX(pose: Pose, [py, pz]: [number, number], deg: number): Pose {
  const [x, y, z] = pose.position;
  const c = Math.round(Math.cos(deg * DEG));
  const s = Math.round(Math.sin(deg * DEG));
  const dy = y - py;
  const dz = z - pz;
  // three.js Euler XYZ = Rx·Ry·Rz, so a world turn about x just adds to the x angle
  return { position: [x, py + dy * c - dz * s, pz + dy * s + dz * c], rotation: [pose.rotation[0] + deg, pose.rotation[1], pose.rotation[2]] };
}

/**
 * Guest wall bed between a wall and a Kallax column, with a fold-down desk on the bed's underside. Mark's own build.
 *
 * Origin: back-centre on the floor at the wall, x along the wall, +z into the room (the item convention).
 * Home pose (state `folded`): bed standing up on the storage base, desk folded up. `desk`: desk down on its legs.
 * `bed`: the bed swung down about the hinge pins onto the bed rest strip on the base + its legs, folded desk underneath.
 *
 * Across the space (wall → Kallax): cover strip + spacer | side panel | play | bed box | play | side panel | spacer + cover strip.
 */
export const wallBed: DesignGenerator = (params) => {
  // the skirting boards (rental, can't come off): stay this far off the walls. The room item sits this far from the
  // window wall and the back wall (against.offset / gap); the design's x/z start at the build's own back-left.
  const wallGap = num(params.wallGap, 1.5);
  const W = num(params.spaceWidth, 118) - wallGap; // built width: wallGap off the window wall → the Kallax
  const D = num(params.spaceDepth, 39);
  const H = num(params.spaceHeight, 227.2);
  const t = num(params.board, 1.8);
  const mw = num(params.mattressWidth, 90);
  const ml = num(params.mattressLength, 190);
  const mt = num(params.mattressThickness, 14);
  const mp = num(params.mattressPlay, 0.5);
  const bp0 = num(params.bedPlay, 1);
  const slotTop = num(params.slotTop, 150); // window side: the broom slot is open from the floor to here
  const bh = num(params.bedHeight, 10);
  // the bed frame: Mark's old bed's 2 solid beams (slat ledges halfway) or plywood rails
  const beams = String(params.frame ?? 'beams') === 'beams';
  const beamL = num(params.beamLength, 190);
  const beamH = num(params.beamHeight, 10);
  const beamT = num(params.beamThickness, 4);
  const slatDrop = num(params.slatFromTop, 5); // the slats' top: this far below the beams' top (mattress side)
  const keepSlats = beams && params.keepSlats !== false; // the old slats stay (mattress on them), the plate under them on the desk side
  const slatT = num(params.slatThickness, 2);
  const slatW = num(params.slatWidth, 6);
  const slatN = Math.max(0, Math.round(num(params.slatCount, 14)));
  // the old sides (measured 22 Dec): a white chipboard board (beamThickness) + an 18 mm plywood ledger inside it at the
  // desk-side edge, under the slats. The mattress lies between the boards; everything inside the bed (desk box, panel,
  // strips) keeps clear of the ledgers, so railT = board + ledger
  const boardT = beams ? beamT : t;
  const ledgerT = beams ? num(params.ledgerThickness, 1.8) : 0;
  const ledgerH = num(params.ledgerHeight, 4.5);
  const ledgerGap = beams ? num(params.ledgerShort, 4.7) : 0; // the old ledgers stop this far short of each end
  const railT = boardT + ledgerT; // frame side, inside clearance
  const lp = beams ? Math.max(0, (beamL - ml) / 2) : num(params.lengthPlay, 0.25);
  const legLen = num(params.baseHeight, 30); // the standard bed legs: plate underside when down
  // the mattress plate sits this far up inside the frame (the recess on the bed front)
  // bed front with the old frame (Mark, 29 Nov): ONE 6 mm decorative panel flush with the beams' fronts and a cable space
  // between it and the slats (no plate on the slats: they keep the mattress off the cables), 18 mm strips behind the panel
  const panelFront = beams && keepSlats && params.frameFirst !== false && params.bedPanel !== false;
  const r = beams ? (panelFront ? 0 : beamH - slatDrop - (keepSlats ? slatT : 0) - t) : num(params.plateRecess, 4.5);
  // the frame's front edges when down (they rest on the strip): with the beams the legs sit on the beams' front edges
  const B = beams ? legLen : legLen - r;
  const bays = Math.max(1, Math.round(num(params.baseBays, 3)));
  const rail = num(params.hingeRail, 6);
  const R = num(params.hingeKnuckle, 0.9); // the big hinges' knuckle radius
  const deskLeg = num(params.deskLegHeight, 75); // standard folding table legs: the desk underside sits on them
  const dd = num(params.deskDepth, 60);
  const dt = num(params.deskThickness, 1.8);
  const boxD = num(params.boxDepth, 14);
  const tray = num(params.trayHeight, 15);
  const midAt = num(params.midLegAt, 142);
  const midLegs = params.midLegs !== false;
  const fillers = params.fillers !== false;
  const liftAccepted = params.liftAccepted === true; // Mark: only he opens the bed, the weight is OK
  const sheet: [number, number] = [num(params.sheetLength, 244), num(params.sheetWidth, 122)];
  const timberLength = num(params.timberLength, 300);
  const spacerT = num(params.spacerThickness, 4.5);
  const ply = String(params.plyMaterial ?? 'birch-ply');
  const pine = String(params.pineMaterial ?? 'pine-planed');
  const legColor = String(params.legColor ?? '#1e1e20'); // Mark's bought legs (bed + desk): black

  // ---- derived sizes ----
  const BW = mw + 2 * mp + 2 * boardT; // bed box outer width (the mattress lies between the boards)
  const BL = beams ? beamL + 2 * t : ml + 2 * lp + 2 * t; // bed box outer length (beams: plywood ends over the beam ends)
  // the old ledgers along the length (bed-up y, from the bed's bottom): they stop ledgerGap short of each board end
  const ledger0 = (BL - beamL) / 2 + num(params.ledgerShort, 4.7);
  const ledger1 = BL - ledger0;
  const rh = beams ? slatDrop : bh - t; // frame height above what the mattress lies on
  const fh = beams ? beamH : rh + t + r; // frame (rails, ends) height
  // bed play each side: at least bedPlay, and (built frame first) wide enough that a standard 4 × 4 pillar exactly fills
  // the side zone beside the 4 × 4 front post, so no screw has to bridge a gap (Mark, 22 Dec: no gaps > 0.5)
  const bp = params.frameFirst !== false && beams
    ? Math.max(bp0, W / 2 - num(params.backThickness, 0.6) - 2 * Math.min(4, Math.max(3, num(params.stickThick, 4))) - BW / 2)
    : bp0;
  const HI = BW + 2 * bp; // housing inside width
  // FRAME FIRST, built in place (Mark): 4 posts + the top board, rails, a hinge beam and thick dividers make the structure;
  // the side walls, base top / bottom and back are thin skins screwed on from the front / inside. Nothing into the walls.
  const frameFirst = params.frameFirst !== false;
  const sk = frameFirst ? num(params.backThickness, 0.6) : t; // side wall: thin skin (frame) or 18 mm panel
  // timber: whatever square-ish battens the shop has, between 1.5 × 3 and 4 × 4 (Mark). ★ thick = posts + base rails /
  // beams (thicker is better there), thin = back posts, laths, small rails (anything in the range works)
  const stickT = Math.min(4, Math.max(3, num(params.stickThick, 4)));
  const lw = Math.min(4, Math.max(3, num(params.stickThinWidth, 3))); // thin batten: width
  const lt = Math.min(4, Math.max(1.5, num(params.stickThinThickness, 3))); // thin batten: thickness (front → back where it matters)
  const fbH = stickT;
  const fbT = stickT;
  const sideX = HI / 2 + sk / 2;
  const gap = W / 2 - (HI / 2 + sk); // side wall → wall / Kallax: the posts fill it
  // a thin back panel behind the housing: makes it a rigid box on its own (no racking), stiffens the top board
  const backPanel = params.backPanel !== false;
  const thin = num(params.backThickness, 0.6); // thin plywood: back panel + purely decorative / light parts
  const bt = backPanel ? thin : 0;
  // nothing goes into the walls: the back panel sits INSIDE, screwed from the front onto a frame of laths on the side panels
  const backPD = params.frameFirst !== false ? lt : num(params.backPostDepth, 2.2); // frame: thin back posts (keeps the bedding clear of the back panel)
  const lathT = backPanel ? (params.frameFirst !== false ? backPD : num(params.lathThickness, 2.2)) : 0; // what the back panel sits in front of
  const lathW = params.frameFirst !== false ? lw : num(params.lathWidth, 4.4);
  const backZ = lathT; // back panel's back face
  const sideD = D; // side panels full depth, from the wall to the front (the cover strips only cover the spacers)
  // the top board lies ON the Kallax top shelf (side panels up to the shelf's top) and runs on over the Kallax to the
  // lip at the end of that shelf: long screws through board + shelf into the Kallax tie the bed into the Kallax block
  const topOnShelf = params.topOnShelf !== false;
  const ext = topOnShelf ? num(params.topOverKallax, 56.2) : 0;
  const shelfT = num(params.kallaxShelf, 3.2);
  const nxTop = Math.max(2, Math.floor((num(params.topOverKallax, 56.2) - 6) / 10) + 1); // screws per Kallax edge strip
  const kallaxTop = num(params.kallaxTopBoard, 4.25);
  const sideH = topOnShelf ? H : H - t;
  const topY = sideH; // top board underside
  // Base = ONE box (one bottom, one top, sides and dividers in one piece each), as deep as the bed + desk box. The bed
  // stands on its top when up. In front of the hinges a strip as thick as the hinge knuckle (Ø 2R) lies on the top:
  // the bed lies on that strip when down, the knuckles sit on the top board just behind it.
  const BD = D + boxD; // base depth: front flush with the desk box
  const Bb = B - 2 * R; // base height (top board's top)
  // Kallax-side niche (open toward the bed): from just above the mattress (bed down) ~55 cm up
  const nicheY0 = num(params.nicheBottom, 52);
  const nicheY1 = nicheY0 + num(params.nicheHeight, 55); // the middle shelf (the reading light under it)
  const nicheY2 = nicheY1 + num(params.nicheUpperHeight, 40); // a second section above it (Mark): a guest's things, decoration
  const nicheBackT = 0.6; // 6 mm back: the outlet screws onto it (the Kallax side behind is honeycomb)
  const yb = Bb; // bed bottom when up
  const P: [number, number] = [Bb + R, D + R]; // bed hinge line (y, z): the pin, knuckle resting on the top board
  const hingeBeamZ = P[1] + 2.6; // the hinge beam sits right under the middle of the hinges' fixed leaves (both screw rows in it)
  const fz0 = D + 2 * R; // bed rest strip: from just in front of the knuckles...
  const fz1 = BD; // ...to the base front
  const fd = fz1 - fz0;
  const sideH0 = Bb; // side panels stand on the base sides
  const yq = deskLeg; // desk hinge height (desk underside when down)
  const deskH = yq + dt; // desk top when down
  const zq = D + boxD; // desk hinge: front of the desk box
  const Q: [number, number] = [yq, zq];
  const boxBot = yq - tray - t;
  const boxTop = yq + dd + 0.5; // underside of the box top: the folded desk swings up just under it
  const boxIn = BW - 2 * railT - 2 * t; // desk box inside width: its sides sit inside the frame rails
  const dw = boxIn - 0.4;
  const legH = deskLeg;
  const swing = Math.hypot(BL - R, fh + R); // furthest point of the bed box from the hinge (it starts R below the pin)
  const legFold = 3; // folded desk legs stick out this much

  const stock: Stock[] = [
    { id: 'ply18', density: 0.68,  name: `${t * 10} mm birch plywood`, kind: 'sheet', sheet, thickness: t, spec: `birch plywood ${t * 10} mm, ${sheet[0]} × ${sheet[1]} cm sheets (good face one side at least)` },
    { id: 'ply6', density: 0.68, name: `${thin * 10} mm birch plywood`, kind: 'sheet', sheet, thickness: thin, spec: `birch plywood ${thin * 10} mm, ${sheet[0]} × ${sheet[1]} cm (back panel, cover strips, tray bottom: parts that carry nothing)` },
    { id: 'lath', density: 0.5, name: `Planed pine lath ${lathT * 10 || 22} × ${lathW * 10} mm`, kind: 'timber', length: timberLength, thickness: lathT || 2.2, spec: `planed pine lath ${lathT * 10 || 22} × ${lathW * 10} mm, ${timberLength} cm lengths: cut to length yourself` },
    { id: 'beam70', density: 0.5, name: 'Planed pine 45 × 70 mm', kind: 'timber', length: timberLength, thickness: 4.5, spec: `planed pine 45 × 70 mm, straight, ${timberLength} cm lengths: cut to length yourself (rails + cross beams of the base, top back rail)` },
    { id: 'board22', density: 0.5, name: `Planed pine board 22 × 95 mm (ripped to ${r1(gap) * 10} mm)`, kind: 'timber', length: timberLength, thickness: 2.2, spec: `planed pine board 22 × 95 mm, ripped to ${r1(gap) * 10} mm wide: the 2 back posts` },
    { id: 'stick-thick', density: 0.5, name: `Planed batten ${stickT * 10} × ${stickT * 10} mm`, kind: 'timber', length: timberLength, thickness: stickT, spec: `planed pine / spruce, ${stickT * 10} × ${stickT * 10} mm, straight (ordered online, pre-cut): front posts, pillars, base rails and beams` },
    { id: 'stick-mid', density: 0.5, name: `Planed batten ${stickT * 10} × ${backPD * 10} mm`, kind: 'timber', length: timberLength, thickness: backPD, spec: `planed pine / spruce, ${stickT * 10} × ${backPD * 10} mm (ordered online, pre-cut): the back posts (as deep as the space behind the back panel)` },
    { id: 'stick-thin', density: 0.5, name: `Planed batten ${lt * 10} × ${lw * 10} mm`, kind: 'timber', length: timberLength, thickness: lt, spec: `planed pine / spruce, ${lt * 10} × ${lw * 10} mm (ordered online, pre-cut): laths, cleats, small rails` },
    { id: 'pine-spacer', density: 0.5,  name: `Planed pine ${spacerT * 10} × ${r1(gap) * 10} mm`, kind: 'timber', length: timberLength, thickness: spacerT, spec: `planed pine 45 × 95 mm (2×4), ripped to ${r1(gap) * 10} mm wide` },
    { id: 'hinge-heavy', weight: 0.45,  name: 'Heavy butt hinge 100 × 100 × 3 mm, steel', kind: 'owned', spec: 'heavy-duty steel/stainless butt hinge 100 mm, 3 mm thick leaves, ball bearing if possible' },
    { id: 'small-hinge', weight: 0.04, name: 'Small butt hinge ~50 mm, steel (2 screws per leaf)', kind: 'hardware', spec: 'plain steel butt hinge 40–60 mm long, ~1.5 mm leaves, 2 holes per leaf (any hardware store)' },
    { id: 'bed-leg', weight: 0.65, name: `Wall bed folding leg, ${legLen} cm (standard part, leg + its own swing hinge)`, kind: 'owned', spec: `ready-made wall bed / Murphy bed folding leg with mounting plate: swings down by itself when the bed comes down, ${legLen} cm to the bed underside (adjustable is handy), rated for a bed (≥ 60 kg per leg), black (already bought)` },
    { id: 'desk-legs', weight: 2.4,  name: `Folding table legs ${r1(legH)} cm (pair, standard part)`, kind: 'owned', spec: `ready-made pair of folding table legs with self-locking brackets, ${r1(legH)} cm incl. bracket, black (already bought)` },
    { id: 'barrel-bolt', weight: 0.12, name: 'Barrel bolt 10 cm with keeper (bed lock, plain slide bolt)', kind: 'hardware', spec: 'plain surface barrel / slide bolt ~100 mm (no spring), straight keeper, steel or brass' },
    { id: 'turn-button', weight: 0.04, name: 'Turn button / cupboard turn (desk lock)', kind: 'hardware', spec: 'turn button ~60 mm, brass or hardwood, one screw (use 4 × 30 mm)' },
    panelFront
      ? { id: 'bar-handle', weight: 0.1, name: 'Bar handle 128 mm (to pull the bed down), one per beam', kind: 'hardware', spec: 'cabinet bar pull, 128 mm hole spacing, light wood or brushed steel; 2 wood screws 4 × 30 into the beam instead of its bolts' }
      : { id: 'bar-handle', weight: 0.2, name: 'Bar handle ~32 cm (to pull the bed down)', kind: 'hardware', spec: 'cabinet bar pull, 320 mm hole spacing, light wood or brushed steel, with bolts for 18 mm' },
    { id: 'knob', weight: 0.03, name: 'Cabinet knob Ø ~3 cm (to pull the desk down)', kind: 'hardware', spec: 'flat cabinet knob Ø 25–35 mm, ≤ 25 mm deep, light wood or brushed steel' },
    { id: 'strap', weight: 0.15,  name: 'Mattress strap 2 m with buckle', kind: 'hardware', spec: '25 mm webbing strap with cam buckle, ~2 m' },
    { id: 'angle-bracket', weight: 0.05,  name: 'Angle bracket 40 × 40 mm', kind: 'hardware', spec: 'steel angle bracket 40 × 40 × 2 mm, 2 holes per side' },
    ...([['screw-6x80', 6, 80], ['screw-5x70', 5, 70], ['screw-5x50', 5, 50], ['screw-4x50', 4, 50], ['screw-4x40', 4, 40], ['screw-4x30', 4, 30], ['screw-4x25', 4, 25], ['screw-3x25', 3.5, 25], ['screw-3x20', 3.5, 20], ['screw-3x16', 3.5, 16]] as const).map(([id, d, l]): Stock => ({
      id, weight: (d * d * l) / 25000, name: `Wood screw ${d} × ${l} mm`, kind: 'hardware', spec: `${d} × ${l} mm wood screws, countersunk head, Torx`,
    })),
    { id: 'long-screw', weight: 0.012, name: 'Wood screw 5 × 80 mm (top board → Kallax)', kind: 'hardware', spec: `5 × 80 mm wood screws, countersunk (through ${t} board + ${shelfT} shelf, ~3 cm into the Kallax top)` },
    { id: 'old-beam', weight: (beamL * beamH * boardT * 0.65) / 1000, name: `Old bed side board ${beamL} × ${beamH} × ${r1(boardT)} (white melamine chipboard)`, kind: 'owned' },
    { id: 'old-ledger', weight: (beamL * ledgerH * ledgerT * 0.6) / 1000, name: `Old bed ledger, plywood ${r1(ledgerT)} × ${r1(ledgerH)} (inside each side, the slats lie on it)`, kind: 'owned' },
    { id: 'old-slat', weight: ((BW - 2 * boardT) * slatW * slatT * 0.5) / 1000, name: `Slat ${r1(BW - 2 * boardT)} × ${slatW} × ${slatT} (from our old bed)`, kind: 'owned' },
    { id: 'monitor', weight: 4.5, name: `Monitor ${num(params.monitorInch, 24)}" (we have it)`, kind: 'owned' },
    { id: 'vesa-mount', weight: 0.5, name: 'Flat VESA wall mount 75/100 (≤ 2.5 cm)', kind: 'hardware', spec: 'flat (or slim tilt) VESA 75×75 / 100×100 wall mount, ≤ 25 mm deep; bolt it through the bed plate (M5 + big washers)' },
    { id: 'power-strip', weight: 0.4, name: 'Power strip, 3 sockets + USB, 3 m lead (for the desk)', kind: 'hardware', spec: 'plain power strip with screw holes, 3 sockets (+ USB if you like), switch, 3 m lead' },
    { id: 'splitter', weight: 0.2, name: 'Simple splitter / short power strip, 4 sockets (hangs by the bed)', kind: 'hardware', spec: 'plain 4-socket splitter or short power strip with a hanging hole; plugs into the extension cable' },
    { id: 'extension', weight: 0.5, name: 'Extension cable, 1 socket (Mark made it, lies next to the bed)', kind: 'owned' },
    { id: 'socket-unit', weight: 0.2, name: 'Flat furniture outlet, 1 socket + 2 USB, with lead (phone by the bed)', kind: 'hardware', spec: 'surface-mount furniture socket: 1 socket + 2 USB (A/C), ≤ 30 mm deep, screw-on, with a lead (fit a rewireable plug)' },
    { id: 'reading-light', weight: 0.15, name: 'LED strip in an aluminium profile, ~20 cm, warm white, switch + plug (reading light)', kind: 'hardware', spec: 'same kind as the desk light: warm white (2700–3000 K) LED strip in a small surface aluminium profile with diffuser, plug-in driver with an inline switch' },
    { id: 'led-strip', weight: 0.2, name: `LED strip in an aluminium profile, ~${Math.round((boxIn - 6) / 10) * 10} cm, warm white + switch`, kind: 'hardware', spec: 'warm white (2700–3000 K) LED strip in a surface aluminium profile with diffuser, plug-in driver, inline switch' },
    { id: 'long-screw-140', weight: 0.03, name: 'Wood screw 6 × 140 mm (top board → Kallax end panel)', kind: 'hardware', spec: '6 × 140 mm construction / wood screws, countersunk (through the top board + desk top + Kallax top into the Kallax end panel)' },
    { id: 'mattress', weight: 8,  name: `Mattress ${mw} × ${ml} × ${mt} cm`, kind: 'owned' },
    { id: 'bedding', weight: 1.5,  name: 'Duvet + pillow', kind: 'owned' },
  ];

  const parts: DesignPart[] = [];
  const bedState: Record<string, PartOverride> = {};
  const deskState: Record<string, PartOverride> = {};
  const isBox = (size: Vec3) => size.every((v) => v > 0);
  /** a box part; `cut` defaults to its size sorted (length × width × thickness) */
  const box = (
    id: string, name: string, group: string, stockId: string, step: number, size: Vec3, position: Vec3,
    extra: Partial<DesignPart> = {},
  ): DesignPart => {
    const s = stock.find((x) => x.id === stockId)!;
    // boards + battens: the order line (cut, largest first) is the source; the drawn size comes from it (drawn.ts)
    const ordered = (s.kind === 'sheet' || s.kind === 'timber') && isBox(size) ? cutOf(size, r1) : undefined;
    const material = s.kind === 'sheet' ? ply : s.kind === 'timber' ? pine : undefined;
    const p: DesignPart = {
      id, name, group, stock: stockId, step, cut: ordered?.cut, orient: ordered?.orient, tags: [group], section: group,
      geometry: isBox(size) ? { type: 'box', size: ordered ? (ordered.orient.map((k) => ordered.cut[k]) as Vec3) : size, radius: s.kind === 'sheet' ? 0.2 : undefined } : undefined,
      position, rotation: [0, 0, 0], material, castShadow: true, glass: false, ...extra,
    };
    parts.push(p);
    return p;
  };
  const knuckle = (id: string, name: string, group: string, stockId: string, step: number, length: number, r: number, position: Vec3, extra: Partial<DesignPart> = {}) => {
    const p: DesignPart = {
      id, name, group, stock: stockId, step, tags: [group, 'hardware'], section: group,
      geometry: { type: 'cylinder', radius: r, height: length, segments: 12 }, position, rotation: [0, 0, 90], color: '#9a9ca0',
      castShadow: true, glass: false, ...extra,
    };
    parts.push(p);
    return p;
  };
  /** a part fixed to the bed: home = bed up, `bed` state = swung down about the hinge line */
  /** a screw where it goes: an orange pin from its head (pos) along the axis into the wood (sign = direction) */
  const SCREW = '#ff7a1a';
  // a screw as it really is: shank Ø + length from its stock ("5 × 70 mm"), plus its head (Ø ≈ 2 × the shank) on the surface.
  // dirV = the way it's driven (any direction: toe screws go in at an angle).
  const screwAlong = (id: string, stockId: string, step: number, head: Vec3, dirV: Vec3, group = 'housing', notes?: string, len?: number) => {
    const st = stock.find((x) => x.id === stockId)!;
    const m = /(\d+(?:\.\d+)?)\s*×\s*(\d+)/.exec(st.name);
    const dia = m ? Number(m[1]) / 10 : 0.5;
    const L = m ? Number(m[2]) / 10 : (len ?? 5);
    const n = Math.hypot(...dirV);
    const d: Vec3 = [dirV[0] / n, dirV[1] / n, dirV[2] / n];
    // a cylinder stands along y; Euler XYZ (Rx·Rz) turns y onto d
    const rotation: Vec3 = [Math.atan2(d[2], d[1]) / DEG, 0, -Math.asin(d[0]) / DEG];
    const at = (k: number): Vec3 => [head[0] + d[0] * k, head[1] + d[1] * k, head[2] + d[2] * k];
    const p: DesignPart = {
      id, name: st.name, group, stock: stockId, step, tags: [group, 'hardware', 'screw'], section: group, notes,
      geometry: { type: 'cylinder', radius: dia / 2, height: L, segments: 8 }, position: at(L / 2),
      rotation, color: SCREW, castShadow: false, glass: false,
    };
    // countersunk: flush with the surface (a hair proud, so you see it)
    const h: DesignPart = {
      id: `${id}-head`, name: `${st.name} (head)`, group, stock: stockId, step, tags: [group, 'hardware', 'screw'], section: group, bom: false,
      geometry: { type: 'cylinder', radius: dia, height: 0.1, segments: 12 }, position: at(0.045),
      rotation, color: SCREW, castShadow: false, glass: false,
    };
    parts.push(p, h);
    return p;
  };
  const screw = (id: string, stockId: string, step: number, head: Vec3, axis: 'x' | 'y' | 'z', dir: 1 | -1, len: number, group = 'housing', notes?: string) =>
    screwAlong(id, stockId, step, head, axis === 'x' ? [dir, 0, 0] : axis === 'y' ? [0, dir, 0] : [0, 0, dir], group, notes, len);
  const onBed = (p: DesignPart) => {
    bedState[p.id] = rotX({ position: p.position, rotation: p.rotation }, P, 90);
    const h = p.tags?.includes('screw') ? parts.find((x) => x.id === `${p.id}-head`) : undefined;
    if (h) bedState[h.id] = rotX({ position: h.position, rotation: h.rotation }, P, 90);
    return p;
  };

  // the old sides (22 Dec): white chipboard outside, a plywood ledger (~2.7) inside. Chipboard edges hold screws badly, so
  // everything on the front edge (legs, keepers, handles, the hinges' outer screws) goes into the plywood ledger's edge
  const edgeX = BW / 2 - railT + ledgerT / 2; // middle of the plywood part of the front edge
  const hingeX = beams ? [-(BW / 2 - railT - 6), BW / 2 - railT - 6] : [-BW / 2 + 5, BW / 2 - 5]; // 2 heavy hinges, as far apart as they go; their outer screws in the plywood ledger (Mark 29 Nov / 22 Dec)
  const frameY = Bb - sk - fbH / 2; // rails + cross beams: right under the thin base top
  const inner = frameFirst ? HI + 2 * sk - 2 * fbT - 2 * t : HI + 2 * sk - 2 * fbT; // between the end dividers (inside the side rails)
  const bayW = frameFirst ? (inner - (bays - 1) * t) / bays : (HI - (bays - 1) * t) / bays;
  const bayClear = frameFirst ? Bb - sk - fbH - sk : Bb - 2 * t;
  const divX = (i: number) => (frameFirst ? -inner / 2 + i * (bayW + t) - t / 2 : -HI / 2 + i * (bayW + t) - t / 2);
  if (frameFirst) {
    // ---------- the frame: posts (thick, against the side skin), the top board first, then the base frame ----------
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'left' : 'right';
      const where = side < 0 ? 'window wall' : 'Kallax';
      const px = side * (HI / 2 + sk + stickT / 2); // posts stand right behind the side skin
      const posts = [
        ['back', backPD / 2, stickT, backPD, 'stick-mid'],
        ['front', D - (fillers ? sk : 0) - stickT / 2, stickT, stickT, 'stick-thick'],
      ] as const;
      for (const [k, z, w, d, stockId] of posts) {
        // wall side: right behind the skin (clear of the wall); Kallax side: AGAINST the Kallax, screwed straight into it
        const x = side < 0 ? side * (HI / 2 + sk + w / 2) : W / 2 - w / 2;
        box(`spacer-${s}-${k}`, `Post ${s} ${k} (${where} side)${k === 'front' ? ' ★' : ''}`, 'housing', stockId, 2, [w, topY, d], [x, topY / 2, z], {
          notes: (k === 'front' ? '40 × 40: it carries the bolts. ' : '40 × 30: as deep as the space behind the back panel, wide for strength. ')
            + (side < 0
              ? `Stands on the floor, ${r1(gap - w + wallGap)} cm from the window wall (nothing into the wall). Held at the top by 2 × 5 × 80 down through the top board (driven from above).`
              : 'Against the Kallax: 6 × 5 × 70 straight through it into the Kallax side, within 3 cm of the Kallax front / back edge (the only solid strip: honeycomb inside). Plus 2 × 5 × 80 down through the top board. A filler batten (back) / a front pillar (front) between it and the skin.'),
        });
        if (side > 0) {
          // straight into the Kallax side, spread over the height (before the filler goes on)
          for (let k2 = 0; k2 < 6; k2++) screw(`screw-kallaxpost-${k}-${k2}`, 'screw-5x70', 2, [W / 2 - w, 15 + ((topY - 30) * k2) / 5, z], 'x', 1, 7);
          // back: the gap between the post and the skin gets a filler batten (the skin is nailed onto it; hidden)
          const fw = W / 2 - w - (HI / 2 + sk);
          if (k === 'back' && fw > 0.3) {
            // a standard batten right behind the skin line (pre-cut, nothing to rip): when there's more room than that, it
            // stands as an extra thin post of its own (hangs from the top board), not screwed to the Kallax post
            const ffw = Math.min(fw, stickT);
            const free = fw - ffw > 0.5;
            box(`post-filler-${k}`, free ? 'Back post, Kallax side inner (floor → top board)' : 'Back post, Kallax side inner (screwed to the Kallax post)', 'housing', 'stick-mid', 2, [ffw, topY, d], [HI / 2 + sk + ffw / 2, topY / 2, z], {
              notes: free
                ? `A ${r1(ffw)} × ${r1(d)} batten right behind the skin line, ${r1(fw - ffw)} cm from the Kallax post (that gap is fine). Hangs from the top board like the other posts: 2 × 5 × 80 down through the top board, a shim at the floor. The back cleat and the base side rail screw into it.`
                : `A second ${r1(stickT)} × ${r1(d)} batten right beside the Kallax post: 4 × 5 × 70 through it into the Kallax post, so the two are one solid ~${r1(fw + w)} cm post. Hidden behind the skin. The base side rail and the back cleat screw into it.`,
            });
            if (!free) for (let k2 = 0; k2 < 4; k2++) screw(`screw-post-filler-${k2 + 1}`, 'screw-5x70', 2, [HI / 2 + sk, 25 + ((topY - 50) * k2) / 3, z], 'x', 1, 7);
            if (free) for (const dz of [-d / 4, d / 4]) screw(`screw-post-filler-${dz > 0 ? 2 : 1}`, 'long-screw', 2, [HI / 2 + sk + ffw / 2, topY + t, z + dz], 'y', -1, 8);
          }
        }
        if (k === 'front') {
          // front: a second pillar beside the post (both 0.6 back from the front), so the front board over the side zone
          // is held on both edges. Kallax side: on the inside (the skin + base rail fix to it); window side: on the outside.
          const room = W / 2 - (HI / 2 + sk) - w; // the side zone beside the post
          // the thickest standard batten that fits (pre-cut, no ripping): the screws bridge the gap that's left
          const thick = room >= stickT;
          const pw = thick ? stickT : Math.min(lw, Math.floor(room * 10) / 10);
          const pd = thick ? stickT : lw;
          const pGap = room - pw;
          // window side (Mark, 22 Dec): open from the floor to slotTop, a tall slot for long things (broom, mop, a folding
          // ironing board) between the post and the wall; the pillar only above it, so the front strip stays tied at the top
          const py0 = side < 0 && beams ? slotTop : 0;
          if (pw >= 1.5) {
            const pxIn = side > 0 ? HI / 2 + sk + pw / 2 : -(W / 2 - pw / 2);
            box(`pillar-${s}-front`, py0 ? `Front pillar ${s}, above the broom slot (${r1(py0)} → top board)` : `Front pillar ${s}, beside the post (floor → top board)`, 'housing', thick ? 'stick-thick' : 'stick-thin', 2, [pw, topY - py0, pd], [pxIn, (py0 + topY) / 2, z], {
              notes: `A ${pw} × ${pd} batten, ${sk} cm back from the front like the post (the front board covers both). ${r1(pGap)} cm to the post (fine, the screws bridge it): 5 × ${pw + pGap > 3 ? '5 × 70' : '4 × 50'} through it into the post.`
                + (side > 0 ? ' The side skin is nailed onto it.' : ` ${r1(wallGap)} cm off the window wall (skirting).`),
            });
            const sx = side > 0 ? HI / 2 + sk : -(W / 2);
            const nP = py0 ? 3 : 5;
            for (let k2 = 0; k2 < nP; k2++) screw(`screw-pillar-${s}-${k2}`, pw + pGap > 3 ? 'screw-5x70' : 'screw-4x50', 2, [sx, py0 + 20 + ((topY - py0 - 40) * k2) / Math.max(1, nP - 1), z], 'x', 1, 5);
          }
        }
      }
      void px;
      // base: a rail front → back on the inside of the posts, just under the base top (the bed stands on it when up)
      box(`side-rail-${s}`, `Base side rail ${s} ★`, 'base', 'stick-thick', 4, [fbT, fbH, BD], [side * (HI / 2 + sk - fbT / 2), frameY, BD / 2], {
        notes: '★ Thick is better: the bed stands on it when up. On the inside of the 2 posts: 2 × 5 × 70 through the rail into each post. Its front end rests on the end divider.',
      });
      box(`base-end-${s}`, `Base end divider ${s} (18 mm)`, 'base', 'ply18', 4, [t, Bb - 2 * sk, BD], [side * (inner / 2 + t / 2), sk + (Bb - 2 * sk) / 2, BD / 2], {
        notes: 'Thick plywood, full height, against the inside of the side rail: 3 × 4 × 40 straight through it into the rail. The beams fit between the 2 end dividers.',
      });
      for (const z of [8, BD / 2, BD - 8]) screw(`screw-enddiv-${s}-${z}`, 'screw-4x40', 4, [side * (inner / 2), frameY, z], 'x', side as 1 | -1, 4, 'base');
      // behind each skin: a back cleat (in front of the back panel) + a rail for the reading light. Everything is screwed
      // from the INSIDE before the skin goes on (the outside is against the wall / the Kallax: no room for a hand there).
      const cx = side * (HI / 2 + sk + lt / 2);
      const cz0 = lathT + bt; // in front of the back panel
      box(`side-cleat-${s}`, `Back cleat ${s} (behind the skin)`, 'housing', 'stick-thin', 9, [lt, topY - Bb, lw], [cx, (Bb + topY) / 2, cz0 + lw / 2], {
        notes: `Thin is fine. Stands on the base top in front of the back panel. 4 × 4 × 50 straight through it and the back panel into the ${side < 0 ? 'back post' : 'filler'} right behind (drill from the front, before the skin). The skin's back edge screws into it.`,
      });
      for (let k = 0; k < 4; k++) {
        screw(`screw-cleat-${s}-${k}`, 'screw-4x50', 9, [cx, Bb + 15 + ((topY - Bb - 30) * k) / 3, cz0 + lw], 'z', -1, 5);
      }
      const rz0 = cz0 + lw;
      const rz1 = D - (fillers ? sk : 0) - stickT;
      if (side > 0 && beams) {
        // Kallax side (your left in bed, Mark 22 Dec): a NICHE in the side zone, open toward the bed: as deep as the zone
        // (to the Kallax), between the back cleat and the front pillar. The reading light under its top, the outlet on its
        // bottom, room for a phone / book / a flat pillow. Its top + bottom boards also back the skin around the opening.
        const nx0 = HI / 2 + sk;
        const nx1 = W / 2 - 0.2;
        const nxs = nx1 - nicheBackT; // the shelves stop at the 6 mm back
        // made on a table first (Mark: no awkward angles): 3 shelves + the 6 mm back (screwed into their back edges) + the
        // outlet on the back; then it slides into the side zone and is screwed like a shelf: through the pillar + into the cleat
        box('niche-back', 'Niche back (6 mm, against the Kallax side)', 'housing', 'ply6', 9, [nicheBackT, nicheY2 - nicheY0, rz1 - rz0], [nx1 - nicheBackT / 2, (nicheY0 + nicheY2) / 2, (rz0 + rz1) / 2], {
          notes: `The back of the niche, against the Kallax (the Kallax's side is honeycomb: nothing screws into it). On a table: 3 × 3 × 20 into each shelf's back edge. The phone outlet screws onto it.`,
        });
        for (const [k, y] of [['bottom', nicheY0 + t / 2], ['middle', nicheY1 - t / 2], ['top', nicheY2 - t / 2]] as const) {
          box(`niche-${k}`, `Niche ${k} shelf (18 mm, Kallax side)`, 'housing', 'ply18', 9, [nxs - nx0, t, rz1 - rz0], [(nx0 + nxs) / 2, y, (rz0 + rz1) / 2], {
            notes: `Between the back cleat and the front pillar (niche ${r1(nicheY0)}–${r1(nicheY2)} cm, 2 sections): 1 × 5 × 70 through the pillar into the middle of its front edge (from the front), 2 angled screws from inside the niche into the cleat. ${k === 'bottom' ? 'A Ø 15 hole at its back corner for the cables.' : k === 'middle' ? 'The reading light (LED profile) goes under it.' : 'Top of the upper section (a guest\'s things, decoration).'}${k === 'middle' ? '' : ' The skin screws onto its edge.'}`,
          });
          for (const dz of [-6, 6]) screw(`screw-nicheback-${k}${dz}`, 'screw-3x20', 9, [nx1, y, (rz0 + rz1) / 2 + dz], 'x', -1, 2);
          screw(`screw-niche-${k}-f`, 'screw-5x70', 9, [nx0 + 1.75, y, rz1 + stickT], 'z', -1, 7); // into the middle of its 18 mm edge
          for (const dx of [0.9, 2.1]) screwAlong(`screw-niche-${k}-b${dx}`, 'screw-4x50', 9, [nx0 + dx, k === 'top' ? y - t / 2 : y + t / 2, rz0 + 2.2], [0, k === 'top' ? 0.5 : -0.5, -0.866]);
        }
      } else {
        box(`side-rail-${s}-light`, `Side frame rail ${s}`, 'housing', 'stick-thin', 9, [lt, lw, rz1 - rz0], [cx, Bb + 50, (rz0 + rz1) / 2], {
          notes: 'Thin is fine. Between the back cleat and the front post, right behind the skin: 1 × 5 × 70 through the front post into its end (from the front), 2 toe screws (4 × 50) from the inside face into the cleat. Stiffens the skin.',
        });
      }
      if (!(side > 0 && beams)) for (const dy of [-0.8, 0.8]) screwAlong(`screw-railtoe-${s}-${dy}`, 'screw-4x50', 9, [side * (HI / 2 + sk), Bb + 50 + dy, rz0 + 2], [side * 0.5, 0, -0.866]);
      const skZ0 = lathT + bt;
      const niche = side > 0 && beams;
      box(`side-${s}`, niche ? `Side skin ${s}, below the niche (${sk * 10} mm)` : `Side skin ${s} (${sk * 10} mm, ${where} side)`, 'housing', 'ply6', 9, [sk, (niche ? nicheY0 + t : sideH) - Bb, D - skZ0], [side * sideX, (Bb + (niche ? nicheY0 + t : sideH)) / 2, skZ0 + (D - skZ0) / 2], {
        notes: `Decorative. Screwed straight in from the inside (3.5 × 25, countersunk, every ~35 cm): front edge into the ${side < 0 ? 'front post' : 'front pillar'}, back edge into the back cleat${niche ? ', top edge into the niche bottom' : ', 2 into the rail'}. Exactly ${r1(bp)} cm play to the bed box.`,
      });
      if (niche) {
        // around the niche opening: above it, and a strip each side of it (all shop-cut rectangles: no cut-out to saw)
        box(`side-${s}-upper`, `Side skin ${s}, above the niche (${sk * 10} mm)`, 'housing', 'ply6', 9, [sk, sideH - (nicheY2 - t), D - skZ0], [side * sideX, (nicheY2 - t + sideH) / 2, skZ0 + (D - skZ0) / 2], {
          notes: 'Screwed into the pillar, the back cleat and the niche top (3.5 × 25 every ~35 cm).',
        });
        box(`side-${s}-back`, `Side skin ${s}, strip behind the niche (${sk * 10} mm)`, 'housing', 'ply6', 9, [sk, nicheY2 - nicheY0 - 2 * t, rz0 - skZ0], [side * sideX, (nicheY0 + nicheY2) / 2, (skZ0 + rz0) / 2], {
          notes: 'The narrow strip at the back of the niche opening: screwed into the back cleat.',
        });
        box(`side-${s}-front`, `Side skin ${s}, strip in front of the niche (${sk * 10} mm)`, 'housing', 'ply6', 9, [sk, nicheY2 - nicheY0 - 2 * t, D - rz1], [side * sideX, (nicheY0 + nicheY2) / 2, (rz1 + D) / 2], {
          notes: 'The strip at the front of the niche opening: screwed into the front pillar.',
        });
      }
      {
        const ny = Math.max(2, Math.round((topY - Bb - 16) / 35));
        let n = 0;
        for (const z of [rz1 + stickT / 2, cz0 + lw / 2]) {
          for (let k = 0; k <= ny; k++) screw(`screw-skin-${s}-${++n}`, 'screw-3x25', 9, [side * (HI / 2), Bb + 8 + ((topY - Bb - 16) * k) / ny, z], 'x', side as 1 | -1, 2.5);
        }
        if (side > 0 && beams) {
          // the skin's edges along the niche opening into the niche top + bottom (18 mm: a short screw, so it doesn't poke out)
          for (const y of [nicheY0 + t / 2, nicheY2 - t / 2]) for (const dz of [-8, 8]) screw(`screw-skin-${s}-${++n}`, 'screw-3x20', 9, [side * (HI / 2), y, (rz0 + rz1) / 2 + dz], 'x', 1, 2);
        } else {
          for (const dz of [-8, 8]) screw(`screw-skin-${s}-${++n}`, 'screw-3x25', 9, [side * (HI / 2), Bb + 50, (rz0 + rz1) / 2 + dz], 'x', side as 1 | -1, 2.5);
        }
      }
      if (fillers && side < 0 && beams) {
        // window side: the post's strip full height, the pillar's only above the broom slot
        const postW = stickT;
        box(`cover-${s}`, `Front cover strip ${s} (${sk * 10} mm, over the post)`, 'housing', 'ply6', 8, [postW, sideH, sk], [-(HI / 2 + sk + postW / 2), sideH / 2, D - sk / 2], {
          notes: 'Covers the front post: brad nails into it. Flush with the Kallax front. Beside it: the broom slot.',
        });
        box(`cover-${s}-top`, `Front cover strip ${s}, above the broom slot`, 'housing', 'ply6', 8, [gap - postW, sideH - slotTop, sk], [-(W / 2 - (gap - postW) / 2), (slotTop + sideH) / 2, D - sk / 2], {
          notes: 'Covers the pillar above the broom slot: brad nails into it.',
        });
      } else if (fillers) {
        box(`cover-${s}`, `Front cover strip ${s} (${sk * 10} mm, decorative)`, 'housing', 'ply6', 8, [gap, sideH, sk], [side * (W / 2 - gap / 2), sideH / 2, D - sk / 2], {
          notes: 'Covers the front post + the pillar beside it: brad nails into both. Flush with the Kallax front.',
        });
      }
    }
    for (const [id, name, z, note] of [
      ['base-back-beam', 'Base back beam', backPD / 2, 'Thin is fine. Between the side rails at the back: the back panel screws onto its front face.'],
      ['base-hinge-beam', 'Hinge beam ★', hingeBeamZ, `★ Thick is better: the 2 hinges screw into it (5 × 50 through the base top). Centred ${r1(hingeBeamZ)} cm from the back, under the hinge leaves: both screw rows land in it. Pencil a line ${r1(inner / 2 - (hingeX[1] - 5))} cm in from each end divider = the hinges' inner edge.`],
      ['base-front-beam', 'Base front beam ★', BD - fbT / 2, '★ Thick is better: the bed rests on it (via the strip) when down.'],
    ] as const) {
      const thin = id === 'base-back-beam';
      box(id, name, 'base', thin ? 'stick-thin' : 'stick-thick', 5, thin ? [inner, lw, backPD] : [inner, fbH, fbT], [0, thin ? Bb - sk - lw / 2 : frameY, z], {
        notes: `${note} Between the 2 end dividers: 2 angled screws from above at each end into the end divider. Later screwed down into the middle dividers.`,
      });
      // fixed from ABOVE (Mark: no lying on the floor reaching into the bays): 2 angled screws at each end, through the
      // beam's top down into the end divider
      const bd = thin ? backPD : fbT;
      for (const side of [-1, 1]) {
        for (const dz of [-bd / 4, bd / 4]) {
          screwAlong(`screw-beamtoe-${id.replace('base-', '').replace('-beam', '')}-${side < 0 ? 'l' : 'r'}-${dz > 0 ? 2 : 1}`, 'screw-4x50', 5, [side * (inner / 2 - 1.4), Bb - sk, (thin ? backPD / 2 : z) + dz], [side * 0.5, -0.866, 0], 'base');
        }
      }
    }
    for (let i = 1; i < bays; i++) {
      box(`base-divider-${i}`, `Base divider ${i} (18 mm)`, 'base', 'ply18', 3, [t, Bb - fbH - 2 * sk, BD], [divX(i), sk + (Bb - fbH - 2 * sk) / 2, BD / 2], {
        notes: `Thick plywood: carries the cross beams (and the bed). Bays ${r1(bayW)} wide × ${r1(bayClear)} high, open to the front.`,
      });
    }
    box('base-bottom', `Base bottom (${sk * 10} mm)`, 'base', 'ply6', 3, [HI + 2 * sk, sk, BD], [0, sk / 2, BD / 2], { notes: 'Thin: just the floor of the bays. Lay it first, the dividers stand on it.' });
    box('base-top', `Base top (${sk * 10} mm, on the frame)`, 'base', 'ply6', 6, [HI + 2 * sk, sk, BD], [0, Bb - sk / 2, BD / 2], {
      notes: 'Thin: closes the bays. Lies on the rails and beams (glue + brad nails); the bed\'s weight goes straight into them.',
    });
    // ---- the screws of the frame, where they go ----
    let sn = 0;
    const postsAt: [number, number, number, number][] = []; // x, z, width, depth
    for (const side of [-1, 1]) {
      postsAt.push(side < 0
        ? [side * (HI / 2 + sk + lw / 2), backPD / 2, lw, backPD] : [W / 2 - lw / 2, backPD / 2, lw, backPD],
        side < 0 ? [side * (HI / 2 + sk + stickT / 2), D - (fillers ? sk : 0) - stickT / 2, stickT, stickT] : [W / 2 - stickT / 2, D - (fillers ? sk : 0) - stickT / 2, stickT, stickT]);
    }
    for (const [x, z, , d] of postsAt) {
      for (const dz of [-d / 4, d / 4]) screw(`screw-post-${++sn}`, 'long-screw', 2, [x, topY + t, z + dz], 'y', -1, 8); // down through the top board
    }
    for (const side of [-1, 1]) {
      const rx = side * (HI / 2 + sk - fbT); // the rail's inner face
      for (const [, z] of postsAt.filter(([x]) => Math.sign(x) === side)) {
        for (const dy of [-fbH / 4, fbH / 4]) screw(`screw-rail-${++sn}`, 'screw-5x70', 3, [rx, frameY + dy, z], 'x', side as 1 | -1, 7, 'base');
      }
    }
    // down through the 2 thick beams into the middle dividers (the thin back beam sits higher: the divider doesn't reach it)
    for (const z of [hingeBeamZ, BD - fbT / 2]) {
      for (let i = 1; i < bays; i++) screw(`screw-beam-${++sn}`, 'screw-5x70', 5, [divX(i), Bb - sk, z], 'y', -1, 7, 'base');
    }
    if (backPanel) {
      for (const x of [-HI / 3, 0, HI / 3]) screw(`screw-lath-${++sn}`, 'screw-4x40', 7, [x, topY - lw, backPD / 2], 'y', 1, Math.min(4, lw + t - 0.4));
      const bz = lathT + bt;
      const pH = sideH - Bb;
      const nv = Math.round(pH / 10);
      for (const side of [-1, 1]) {
        for (let k = 0; k <= nv; k++) screw(`screw-back-${++sn}`, 'screw-3x25', 7, [side * (HI / 2 + sk + lw / 2), Bb + 2 + ((pH - 4) * k) / nv, bz], 'z', -1, 2.5);
      }
      const nh = Math.round((HI + 2 * sk) / 10);
      for (let k = 1; k < nh; k++) screw(`screw-back-${++sn}`, 'screw-3x25', 7, [-(HI / 2 + sk) + ((HI + 2 * sk) * k) / nh, topY - lw / 2, bz], 'z', -1, 2.5);
      for (let k = 1; k < nh; k++) screw(`screw-back-${++sn}`, 'screw-3x25', 7, [-(HI / 2 + sk) + ((HI + 2 * sk) * k) / nh, Bb + lw / 2, bz], 'z', -1, 2.5);
    }
    for (const side of [-1, 1]) {
      // the frame rail behind each skin: screwed through the front post into its end (from the front)
      if (!(side > 0 && beams)) screw(`screw-siderail-${++sn}`, 'screw-5x70', 8, [side * (HI / 2 + sk + (side > 0 && beams ? t : lt) / 2), Bb + 50, D - (fillers ? sk : 0)], 'z', -1, 7);
    }
  // bed rest strip on the top, in front of the hinges, in pieces so the hinge leaves lie on the top board in between
  const cuts = [-HI / 2, ...hingeX.flatMap((x) => [Math.max(-HI / 2, x - 7), Math.min(HI / 2, x + 7)]), HI / 2]; // gaps 2 cm wider than the hinge (none left outside)
  for (let i = 0; i < cuts.length; i += 2) {
    const [x0, x1] = [cuts[i], cuts[i + 1]];
    if (x1 - x0 < 2) continue;
    // into the beams below (between the end dividers); a short end piece past them: into the side rail under it
    const railX = Math.sign(x0 + x1) * (HI / 2 + sk - fbT / 2);
    const endPiece = frameFirst && Math.abs((x0 + x1) / 2) > inner / 2 - 1;
    for (const [dx, z] of [[-(x1 - x0) / 4, hingeBeamZ], [(x1 - x0) / 4, BD - fbT / 2]] as const) {
      screw(`screw-strip-${++sn}`, 'screw-4x50', 6, [endPiece ? railX : (x0 + x1) / 2 + dx, Bb + 2 * R, z], 'y', -1, 5, 'base');
    }
    box(`bed-rest-${i / 2 + 1}`, 'Bed rest strip (the bed lies on it when down)', 'base', 'ply18', 6, [x1 - x0, 2 * R, fd], [(x0 + x1) / 2, Bb + R, (fz0 + fz1) / 2], {
      notes: `${r1(2 * R)} thick = the hinge knuckle Ø, so the bed lies flat on it and the closed hinges fit under the bed. Glue + 4 × 30 down into the front + hinge beam; gaps at the 2 hinges.`,
    });
  }

    // full width (Mark, 22 Dec): right up to the window wall (no skirting up there), so the wall braces it for free; 0.5 cm
    // short of it (it has to fit between the wall and the Kallax lip), a felt pad / shim closes that so it presses on the wall
    const topPlay = 0.5;
    const topW = W + wallGap - topPlay + ext;
    const topD = D + wallGap - topPlay; // to the back wall too
    box('top', topOnShelf ? `Top board (${r1(topW)} long: window wall → over the Kallax top shelf)` : 'Top board', 'housing', 'ply18', 1, [topW, t, topD], [W / 2 + ext - topW / 2, topY + t / 2, D - topD / 2], {
      notes: `The first piece: onto the Kallax desk top (screws only, no glue: 3 × 6 × 140 into the Kallax end panel + ${2 * (nxTop - 1)} × 5 × 80 along the edges), against the Kallax lip, its other end and its back ${topPlay} cm from the walls: felt pads / shims there, so it presses on the walls (bracing, nothing screwed into them). Propped at the wall end until the posts are under it. Underside ${r1(topY)} cm.`,
    });
    if (backPanel) {
      box('top-back-rail', 'Top back lath (under the top board)', 'housing', 'stick-thin', 6, [HI + 2 * sk, lw, backPD], [0, topY - lw / 2, backPD / 2], {
        notes: 'Thin is fine. Screwed under the top board on a table BEFORE the top board goes up (no overhead screwing): 3 × 4 × 40 through it up into the top board. The back posts later stand against its ends; it holds the back panel at the top.',
      });
      box('bottom-back-rail', 'Bottom back lath (on the base top)', 'housing', 'stick-thin', 6, [HI + 2 * sk, lw, backPD], [0, Bb + lw / 2, backPD / 2], {
        notes: 'Thin is fine. Lies on the base top between the back posts, right over the base back beam: 3 × 4 × 50 down through it and the base top into the beam. Holds the back panel at the bottom.',
      });
      box('back-panel', `Back panel (${bt * 10} mm, onto the frame from the front)`, 'housing', 'ply6', 6, [HI + 2 * sk + 2 * lw, sideH - Bb, bt], [0, (Bb + sideH) / 2, lathT + bt / 2], {
        notes: 'Screwed from the front onto the back posts, the top lath and the bottom lath (3.5 × 25 every 10 cm): held on all 4 edges, no reaching behind. Diagonals equal first: it squares the frame.',
      });
      for (const x of [-HI / 3, 0, HI / 3]) screw(`screw-blath-${x.toFixed(0)}`, 'screw-4x50', 6, [x, Bb + lw, backPD / 2], 'y', -1, 5);
    }
  } else {
  box('base-bottom', 'Base bottom', 'base', 'ply18', 2, [HI, t, BD], [0, t / 2, BD / 2], { notes: 'Stands on the floor; scribe the back edge if the wall has a skirting board.' });
  box('base-top', 'Base top (the bed stands on it when up)', 'base', 'ply18', 2, [HI, t, BD], [0, Bb - t / 2, BD / 2], {
    notes: 'Glue + screw down into the sides, dividers and the back rail. The hinges sit on it; two felt pads where the bed head lands.',
  });
  for (const side of [-1, 1]) {
    box(`base-side-${side < 0 ? 'left' : 'right'}`, `Base side ${side < 0 ? 'left' : 'right'}`, 'base', 'ply18', 2, [t, Bb, BD], [side * sideX, Bb / 2, BD / 2], {
      notes: 'One piece, full depth. The side panel stands on it, in line.',
    });
  }
  box('base-back-rail', 'Base back rail', 'base', 'ply18', 2, [HI, rail, t], [0, Bb - t - rail / 2, t / 2], { notes: 'Keeps the box square (nothing into the wall).' });
  for (let i = 1; i < bays; i++) {
    box(`base-divider-${i}`, `Base divider ${i}`, 'base', 'ply18', 2, [t, Bb - 2 * t, BD], [divX(i), Bb / 2, BD / 2], { notes: `Full depth. Bays ${r1(bayW)} wide × ${r1(bayClear)} high, open to the front (spare bedding).` });
  }
  // bed rest strip on the top, in front of the hinges, in pieces so the hinge leaves lie on the top board in between
  const cuts = [-HI / 2, ...hingeX.flatMap((x) => [x - 5.5, x + 5.5]), HI / 2];
  for (let i = 0; i < cuts.length; i += 2) {
    const [x0, x1] = [cuts[i], cuts[i + 1]];
    box(`bed-rest-${i / 2 + 1}`, 'Bed rest strip (the bed lies on it when down)', 'base', 'ply18', 2, [x1 - x0, 2 * R, fd], [(x0 + x1) / 2, Bb + R, (fz0 + fz1) / 2], {
      notes: `${r1(2 * R)} thick = the hinge knuckle Ø, so the bed lies flat on it and the closed hinges fit under the bed. Glue + screw onto the base top; gaps at the 2 hinges.`,
    });
  }

  // ---------- 2. housing: side panels, top, spacers to the wall / Kallax, cover strips ----------
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    const where = side < 0 ? 'window wall' : 'Kallax';
    box(`side-${s}`, `Side panel ${s} (${where} side)`, 'housing', 'ply18', 3, [t, sideH - sideH0, sideD], [side * sideX, (sideH0 + sideH) / 2, sideD / 2], {
      notes: `Stands on the base side, in line with it (2 angle brackets inside to the base top). Exactly ${r1(bp)} cm play to the bed box. Screwed from the inside into the spacers (countersunk, 4 × 40 every ~30 cm).`,
    });
    for (const [k, z] of [['back', spacerT / 2], ['front', D - (fillers ? thin : 0) - spacerT / 2]] as const) {
      box(`spacer-${s}-${k}`, `Spacer ${s} ${k} (side panel → ${where})`, 'housing', 'pine-spacer', 3, [gap, sideH, spacerT], [side * (HI / 2 + t + gap / 2), sideH / 2, z], {
        notes: side < 0
          ? 'NOT screwed to the wall (no holes in the walls): a snug fit between the side panel and the wall, felt tape on its wall side. Screwed to the side panel from inside. Notch it where the window frame / sill sticks out.'
          : 'Screwed into the Kallax end panel (5 × 50, 3 per Kallax) and into the side panel. Kallax boards are hollow inside: screw only within ~3 cm of their edges (front, back, top, bottom of each Kallax).',
      });
    }
    for (const [k, z] of [['back', 10], ['front', D - 6]] as const) {
      box(`side-bracket-${s}-${k}`, 'Angle bracket, side panel → base top', 'housing', 'angle-bracket', 3, [0.3, 4, 4], [side * (HI / 2 - 0.15), Bb + 2, z], { color: '#7d7f83', material: undefined, notes: 'Inside the niche: 4 × 16 screws into the side panel and the base top.' });
    }
    if (fillers) {
      box(`cover-${s}`, `Front cover strip ${s} (${thin * 10} mm, decorative)`, 'housing', 'ply6', 3, [gap, sideH, thin], [side * (HI / 2 + t + gap / 2), sideH / 2, D - thin / 2], {
        notes: 'Only covers the spacer (carries nothing): thin plywood, flush with the side panel front and the Kallax front. Glue + brad nails.',
      });
    }
  }
  box('top', topOnShelf ? `Top board (${r1(W + ext)} long: wall → over the Kallax top shelf)` : 'Top board (flush with the Kallax top shelf)', 'housing', 'ply18', 3, [W + ext, t, D], [ext / 2, topY + t / 2, D / 2], {
    notes: topOnShelf
      ? `Lies on the side panels and, for ${r1(ext)} cm, on the Kallax top shelf (up to its lip). Underside ${r1(topY)} cm: the bed swings up to ${r1(P[0] + swing)} cm. ${2 * nxTop} long screws into the Kallax tie it all together.`
      : `Wall to Kallax. Its underside is ${r1(sideH)} cm from the floor: the bed swings up to ${r1(P[0] + swing)} cm.`,
  });
  if (backPanel) {
    // a frame of laths at the back (on the side panels, under the top board, on the base top); the back panel goes in from
    // the front and is screwed onto it: everything reachable from inside the niche, nothing into the wall
    box('back-panel', `Back panel (${bt * 10} mm, inside the niche)`, 'housing', 'ply6', 3, [HI, sideH - Bb, bt], [0, (Bb + sideH) / 2, backZ + bt / 2], {
      notes: 'Goes in from the front, between the side panels, onto the lath frame: glue + 3.5 × 25 screws every 10 cm all round. Measure the diagonals equal first: this squares the whole housing. Good face to the room: you see it when the bed is down.',
    });
    box('top-back-rail', 'Top back lath (under the top board)', 'housing', 'lath', 3, [HI, lathW, lathT], [0, sideH - lathW / 2, lathT / 2], {
      notes: 'Screwed up into the top board from below (4 × 40) between the side panels: stiffens the top board and holds the back panel at the top.',
    });
    box('bottom-back-rail', 'Bottom back lath (on the base top)', 'housing', 'lath', 3, [HI, lathW, lathT], [0, Bb + lathW / 2, lathT / 2], {
      notes: 'Screwed down into the base top (it lies flat on its back edge): holds the back panel at the bottom.',
    });
    for (const side of [-1, 1]) {
      box(`back-lath-${side < 0 ? 'left' : 'right'}`, `Back lath ${side < 0 ? 'left' : 'right'} (on the side panel)`, 'housing', 'lath', 3, [lathW, sideH - Bb - 2 * lathW, lathT], [side * (HI / 2 - lathW / 2), (Bb + sideH) / 2, lathT / 2], {
        notes: 'Screwed from inside into the side panel (4 × 30 every 25 cm), flush with its back edge: the back panel screws onto it.',
      });
    }
  } else {
    for (const side of [-1, 1]) {
      box(`top-bracket-${side < 0 ? 'left' : 'right'}`, 'Angle bracket, top board → wall', 'housing', 'angle-bracket', 3, [4, 4, 4], [side * 30, topY - 2, 2], {
        geometry: { type: 'box', size: [4, 4, 0.3] }, position: [side * 30, topY - 2, 0.15], color: '#7d7f83', material: undefined,
      });
    }
  }
  }
  if (topOnShelf) {
    // through the board + shelf into the Kallax: only where Kallax boards are solid (edges): above its end panel and along the front/back edges
    // lots of them (Mark): every ~10 cm along both solid edge strips of the Kallax top
    const xs = Array.from({ length: nxTop }, (_, i) => W / 2 + 2.1 + ((ext - 6.1) * i) / (nxTop - 1));
    let n = 0;
    // above the Kallax end panel: 3 extra-long ones go through board + desk top + Kallax top deep into the end panel's edge
    for (const [k, z] of [3, D / 2, D - 3].entries()) {
      screw(`kallax-bolt-${k + 1}`, 'long-screw-140', 1, [W / 2 + 2.1, topY + t, z], 'y', -1, 14, 'housing',
        `Through the top board, the desk top and the Kallax top, then down into the solid edge of the Kallax end panel (it's ${kallaxTop} cm thick). Pre-drill 4 mm all the way.`);
    }
    for (const x of xs.slice(1)) {
      for (const z of [3, D - 3]) {
        n++;
        screw(`kallax-screw-${n}`, 'long-screw', 1, [x, topY + t, z], 'y', -1, 8, 'housing',
          `Through the top board (${t}) + the honeycomb desk top on the Kallax (${shelfT}) into the Kallax top (${kallaxTop}), both at their solid edge strips. Pre-drill 3 mm, ${n <= 2 ? 'above the Kallax end panel' : '3 cm from the edge: only the edge strips of a Kallax board are solid (honeycomb inside)'}.`);
      }
    }
  }
  // bed lock: a plain slide bolt in the recess near each rail; its bolt goes through a hole in the rail into the side panel
  const lockY = Math.min(num(params.lockHeight, 180), yb + BL - 8);
  const zr = D - r; // the bottom of the recess (the slats' or the plate's front face)
  const pT = panelFront ? beamH - slatDrop - slatT : t; // slats' front → the bed front (the panel + the cable space)
  const zpb = zr - pT - (keepSlats ? slatT : 0); // what the mattress lies on (the slats, or the plate)
  if (panelFront) {
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'left' : 'right';
      const x0 = HI / 2 + sk + 0.6; // the bolt body's inner end, on the cover strip
      box(`bed-lock-${s}`, `Bed lock ${s} (slide bolt on the cover strip)`, 'housing', 'barrel-bolt', 14, [6, 2.4, 1], [side * (x0 + 3), lockY, D + 0.5], {
        color: '#b08d57', material: undefined, with: [`bed-lock-${s}-pin`, `bed-lock-${s}-keeper`],
        notes: `On the front cover strip at ${r1(lockY)} cm (Heli reaches it): 4 × 30 through the strip into the ${side < 0 ? 'front post' : 'front pillar'}. Its bolt slides in over the beam's front edge into the keeper there: the bed can't tip forward.`,
      });
      const pinLen = x0 - (BW / 2 - railT / 2) + 1;
      const pin = knuckle(`bed-lock-${s}-pin`, `Bed lock ${s}, bolt`, 'housing', 'barrel-bolt', 14, pinLen, 0.45, [side * (x0 - pinLen / 2 + 0.5), lockY, D + 0.5], { color: '#b08d57', bom: false });
      bedState[pin.id] = { position: [side * (x0 + pinLen / 2), lockY, D + 0.5], rotation: pin.rotation };
      onBed(box(`bed-lock-${s}-keeper`, `Bed lock ${s}, keeper on the beam`, 'bed', 'barrel-bolt', 14, [2, 2.8, 1], [side * edgeX, lockY, D + 0.5], {
        color: '#b08d57', material: undefined, bom: false, notes: 'On the front edge of the beam (4 × 30 into the beam).',
      }));
    }
  } else {
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    const bodyX = side * (BW / 2 - railT - 4.5);
    const bolt = box(`bed-lock-${s}`, `Bed lock ${s} (slide bolt in the recess)`, 'bed', 'barrel-bolt', 8, [8, 2.4, 1], [bodyX, lockY, zr + 0.5], {
      color: '#b08d57', material: undefined, with: [`bed-lock-${s}-pin`, `bed-lock-${s}-keeper`],
      notes: `On the plate in the recess, right against the rail (${r1(lockY)} cm high, Heli reaches it). Its bolt slides through a Ø 12 mm hole in the rail into a hole + strike plate in the side panel: the bed can't fall forward by itself.`,
    });
    onBed(bolt);
    const pinLen = railT + 3.2;
    const pinLocked: Pose = { position: [side * (BW / 2 - railT - 0.5 + pinLen / 2), lockY, zr + 0.5], rotation: [0, 0, 90] };
    const pin = knuckle(`bed-lock-${s}-pin`, `Bed lock ${s}, bolt`, 'bed', 'barrel-bolt', 8, pinLen, 0.45, pinLocked.position, { color: '#b08d57', bom: false });
    bedState[pin.id] = rotX({ position: [pinLocked.position[0] - side * 4.5, lockY, zr + 0.5], rotation: pinLocked.rotation }, P, 90);
    box(`bed-lock-${s}-keeper`, `Bed lock ${s}, strike plate in the side panel`, 'housing', 'barrel-bolt', 8, [0.2, 2.8, 2], [side * (HI / 2 + 0.1), lockY, zr + 0.5], { color: '#b08d57', material: undefined, bom: false });
  }

  }
  // bed handle: a bar pull in the middle of the recess, just under the bolts (flush: it stays inside the recess)
  const handleY = panelFront ? lockY - 20 : lockY - 6;
  if (panelFront) {
    // the cable space stays empty in the middle (Mark): a small vertical bar handle on each beam's front edge (solid wood),
    // below the bolt keepers, above the desk box. Unbolt both sides, pull with both hands.
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'l' : 'r';
      const hx = side * edgeX;
      onBed(box(`bed-handle-${s}`, `Bed handle ${side < 0 ? 'left' : 'right'} (bar pull on the beam)`, 'bed', 'bar-handle', 14, [1.2, 15, 1.2], [hx, handleY, D + 3], {
        geometry: { type: 'cylinder', radius: 0.6, height: 15, segments: 12 }, color: '#d8c39a', material: undefined, with: [`bed-handle-${s}-post-1`, `bed-handle-${s}-post-2`],
        notes: `On the beam's front edge at ${r1(handleY)} cm, below the bolt keeper: 2 × 4 × 30 into the beam. Unbolt both sides, pull with both hands.`,
      }));
      for (const [k, dy] of [-6.4, 6.4].entries()) {
        onBed(box(`bed-handle-${s}-post-${k + 1}`, 'Bed handle post', 'bed', 'bar-handle', 14, [1.2, 1.2, 3], [hx, handleY + dy, D + 1.5], { color: '#d8c39a', material: undefined, bom: false }));
      }
    }
  } else {
  const handleY = lockY - 6;
    const handle = knuckle('bed-handle', 'Bed handle (bar pull)', 'bed', 'bar-handle', 8, 32, 0.6, [0, handleY, zr + 3], {
      color: '#d8c39a', with: ['bed-handle-post-l', 'bed-handle-post-r'],
      notes: `Middle of the bed front at ${r1(handleY)} cm: unlock both bolts, pull here. ${panelFront ? 'Screwed through the panel into the handle strip behind it.' : `Bolted through the plate${r < 3.6 ? ` (sticks out ${r1(3.6 - r)} past the beams)` : ' (inside the recess)'}.`}`,
    });
    onBed(handle);
    for (const side of [-1, 1]) onBed(box(`bed-handle-post-${side < 0 ? 'l' : 'r'}`, 'Bed handle post', 'bed', 'bar-handle', 8, [1.2, 1.2, 3], [side * 14, handleY, zr + 1.5], { color: '#d8c39a', material: undefined, bom: false }));
  }

  // ---------- 4. bed box (home pose = up): a frame (rails + ends, fh high) with the mattress plate set r up inside it.
  // The recess on the front takes the legs, bolts and handle (flush) and gives the desk box r cm extra depth. ----------
  const bedY = yb + BL / 2;
  const hp = 10; // head panel: closes the recess at the head end, the hinges screw onto it
  if (!panelFront) onBed(box('bed-plate', keepSlats ? 'Bed plate (the bed front: under the slats, on the desk side)' : 'Bed plate (the mattress lies on it), set inside the frame', 'bed', 'ply18', 4, [BW - 2 * railT, BL - 2 * t, t], [0, bedY, zr - t / 2], {
    notes: keepSlats
      ? `Against the old slats from the desk side, between the beams (${r1(r)} cm in from their front edges). Held by the beams only: 6 × 5 × 70 through each beam into its edge (pre-drill 3 mm, centred on the 18 mm edge). Not screwed to the slats: they stay as they are. The slats carry the mattress as in the old bed; the plate closes the bed front and carries the desk box, screen and handle. ~10 vent holes Ø 3 cm.`
      : beams
      ? `Replaces the slats: lies on the beams' slat ledges, ${r1(slatDrop)} cm below their top. Screw it down onto the ledges every 20 cm. ~20 vent holes Ø 3 cm in the middle. Its underside shows in the recess when the bed is up: best face there.`
      : `Between the rails and ends, ${r1(r)} cm up from their front edges: glue + 4 × 50 screws through the rails and ends every 15 cm. ~20 vent holes Ø 3 cm in the middle. Its front face shows in the recess when the bed is up: best face there.`,
  }));
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    if (beams) {
      // the old side (22 Dec photos): a white melamine chipboard board outside + a plywood ledger along its inside, at the
      // desk-side edge; the slats lie on the ledgers
      onBed(box(`bed-rail-${s}`, `Old bed side ${s}: white board`, 'bed', 'old-beam', 4, [boardT, beamL, fh], [side * (BW / 2 - boardT / 2), bedY, D - fh / 2], {
        color: '#f1f0ec', material: undefined,
        notes: `From the old bed: white melamine chipboard, ${beamL} × ${beamH} × ${r1(boardT)}. Take the metal hook connectors off its ends. Chipboard holds screws badly in its edges: screw into the plywood ledger beside it where you can. Its front edge rests on the bed rest strip when the bed is down.`,
      }));
      onBed(box(`bed-ledger-${s}`, `Old bed side ${s}: plywood ledger`, 'bed', 'old-ledger', 4, [ledgerT, beamL - 2 * ledgerGap, ledgerH], [side * (BW / 2 - boardT - ledgerT / 2), bedY, D - ledgerH / 2], {
        notes: `From the old bed: plywood ~${r1(ledgerT)} × ${r1(ledgerH)} along the inside of the side, flush with its desk-side edge (it stops ~4.7 cm short of each end). The slats lie on it. Its edge is what the legs, keepers, handles and hinge screws go into.`,
      }));
    } else {
      onBed(box(`bed-rail-${s}`, `Bed frame rail ${s}`, 'bed', 'ply18', 4, [t, BL, fh], [side * (BW / 2 - t / 2), bedY, D - fh / 2], {
        notes: `${r1(fh)} high: ${r1(rh)} for the mattress, the plate, ${r1(r)} recess. Its front edge rests on the bed rest strip when the bed is down. Carries the legs and the desk box.`,
      }));
    }
  }
  const endW = beams ? BW : BW - 2 * t;
  const endNote = beams ? 'Over the beam ends, full width: glue + 2 × 6 × 80 mm screws into each beam end (+ the corner brackets inside).' : 'Between the rails.';
  onBed(box('bed-end-head', 'Bed frame head end (bottom when up)', 'bed', 'ply18', 4, [endW, t, fh], [0, yb + t / 2, D - fh / 2], { notes: `${endNote} Stands on the base top when the bed is up.` }));
  if (beams) {
    let bn = 0;
    for (const side of [-1, 1]) {
      for (const dz of [-fh / 4, fh / 4]) {
        onBed(screw(`screw-end-${++bn}`, 'screw-6x80', 10, [side * (BW / 2 - boardT / 2), yb, D - fh / 2 + dz], 'y', 1, 8, 'bed'));
        onBed(screw(`screw-end-${++bn}`, 'screw-6x80', 10, [side * (BW / 2 - boardT / 2), yb + BL, D - fh / 2 + dz], 'y', -1, 8, 'bed'));
      }
    }
  }
  onBed(box('bed-end-foot', 'Bed frame foot end (top when up)', 'bed', 'ply18', 4, [endW, t, fh], [0, yb + BL - t / 2, D - fh / 2], { notes: endNote }));
  // head panel: fills the recess at the head end so the hinges' bed leaves sit flush with the frame front
  const hpLayers = r >= t ? 1 : Math.max(1, Math.round(r / thin));
  const hpT = r >= t ? t : r / hpLayers;
  for (let k = 0; k < (panelFront ? 0 : hpLayers); k++) {
    onBed(box(k ? `bed-head-panel-${k + 1}` : 'bed-head-panel', 'Head panel (fills the recess at the head; the hinges screw onto it)', 'bed', r >= t ? 'ply18' : 'ply6', 4, [BW - 2 * railT, hp, hpT], [0, yb + t + hp / 2, D - hpT / 2 - k * hpT], {
      notes: r >= t
        ? `Flush with the frame front, against the head end. Glue + screws into the head end and the ${beams ? 'beams' : 'rails'}${r > t ? `; a block behind it to the plate (${r1(r - t)} cm)` : ''}.`
        : `${hpLayers} layer${hpLayers > 1 ? 's' : ''} of ${thin * 10} mm glued onto the plate at the head end, flush with the beams' front: the hinges screw through into the plate.`,
    }));
  }
  if (keepSlats) {
    const y0 = yb + t + hp + 2;
    const y1 = yb + BL - t - slatW / 2 - 2;
    for (let i = 0; i < slatN; i++) {
      const y = slatN > 1 ? y0 + slatW / 2 + ((y1 - y0 - slatW / 2) * i) / (slatN - 1) : (y0 + y1) / 2;
      onBed(box(`slat-${i + 1}`, 'Slat (old bed)', 'bed', 'old-slat', 4, [BW - 2 * boardT, slatW, slatT], [0, y, zr - pT - slatT / 2], {
        material: pine, notes: `From the old bed, left in the frame as they are (the frame comes in as one piece), ${r1(slatDrop)} cm below the beams' top: the mattress lies on them${panelFront ? ', the cables lie behind them in the space in front (reach them between the slats with the mattress off)' : ', the plate lies against them (screwed to the beams, not to them)'}.`,
      }));
    }
  }
  // the plate hangs on the 2 beams only (the beams are the frame's only solid parts): screws through each beam into its edge
  if (beams && !panelFront) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        onBed(screw(`screw-plate-${side < 0 ? 'l' : 'r'}-${k + 1}`, 'screw-5x70', 12, [side * (BW / 2), yb + t + 15 + ((BL - 2 * t - 30) * k) / 5, zr - t / 2], 'x', (-side) as 1 | -1, 7, 'bed'));
      }
    }
  }
  for (const [i, [cx, cy]] of [[-1, 0], [1, 0], [-1, 1], [1, 1]].entries()) {
    onBed(box(`bed-corner-${i + 1}`, 'Corner bracket inside the bed box', 'bed', 'angle-bracket', 4, [4, 4, 4], [cx * (BW / 2 - railT - 2), cy ? yb + BL - t - 2 : yb + t + 2, zpb - 2], {
      geometry: { type: 'box', size: [0.3, 4, 4] }, position: [cx * (BW / 2 - railT - 0.15), cy ? yb + BL - t - 2 : yb + t + 2, zpb - 2], color: '#7d7f83', material: undefined,
    }));
  }
  // the three heavy hinges: knuckle resting on the base top right behind the bed rest strip. Fixed leaf flat on the
  // base top (in the strip's gap), bed leaf on the head panel; bed down = hinge closed, the leaves 2R apart.
  for (const [i, x] of hingeX.entries()) {
    knuckle(`hinge-${i + 1}`, `Heavy hinge ${i + 1} (bed ↔ base)`, 'bed', 'hinge-heavy', 8, 10, R, [x, P[0], P[1]], {
      notes: `Knuckle Ø ${r1(2 * R)} lies on the base top against the bed rest strip. Fixed leaf: screws through the base top into the hinge beam (5 × 50). Bed leaf: all its screws into the panel + the head strip behind it (the old ledgers stop short of the head end), the others 4 × 25 into the ${panelFront ? 'panel + the head strip behind it' : 'head panel + plate'} (pre-drill).`,
      with: [`hinge-${i + 1}-base-leaf`, `hinge-${i + 1}-bed-leaf`],
    });
    box(`hinge-${i + 1}-base-leaf`, `Heavy hinge ${i + 1}, fixed leaf`, 'bed', 'hinge-heavy', 8, [10, 0.3, 4.6], [x, Bb + 0.15, P[1] + 2.6], { color: '#9a9ca0', material: undefined, bom: false });
    onBed(box(`hinge-${i + 1}-bed-leaf`, `Heavy hinge ${i + 1}, bed leaf`, 'bed', 'hinge-heavy', 8, [10, 4.6, 0.3], [x, P[0] + 2.6, D + 0.15], { color: '#9a9ca0', material: undefined, bom: false }));
    for (const dx of [-3.5, 0, 3.5]) {
      for (const d of [-1.2, 1.2]) {
        screw(`screw-hinge-${i + 1}-f${dx}${d}`, 'screw-4x40', 13, [x + dx, Bb + 0.3, P[1] + 2.6 + d], 'y', -1, 4, 'bed');
        const inBeam = beams && Math.abs(x + dx) > BW / 2 - railT + 0.4; // over the beam's front edge: a long one into the beam
        onBed(screw(`screw-hinge-${i + 1}-b${dx}${d}`, inBeam ? 'screw-5x50' : 'screw-4x25', 13, [x + dx, P[0] + 2.6 + d, D + 0.3], 'z', -1, inBeam ? 5 : 2.5, 'bed'));
      }
    }
  }

  // ---------- 7. bed legs: standard wall bed folding legs (bought: leg + its own swing hinge on a mounting plate). Bed up:
  // they hang down along the plate (towards the head). Bed coming down: they swing to vertical by themselves. ----------
  // on the plywood ledger's edge (beams): it stops short of the foot end, so the legs sit just inside its end
  const legAt = [beams ? Math.min(BL - t - 2.75, ledger1 - 3.5) : BL - t - 2.25 - 0.5, ...(midLegs ? [midAt] : [])];
  const legX = beams ? edgeX : BW / 2 - railT - 0.6 - 2.25;
  legAt.forEach((a, i) => {
    const which = i === 0 ? 'foot' : 'mid';
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'l' : 'r';
      const x = side * legX;
      const pivotY = yb + a + 2.25; // the leg's own hinge (up pose), foot side of the leg
      const downZ = P[1] + (yb + a - P[0]);
      if (beams) {
        // on the beam's front edge: the leg folds along the bed front, ${legLen} cm from the beam to the floor
        const leg = box(`leg-${which}-${s}`, `Wall bed leg ${which} ${s === 'l' ? 'left' : 'right'} (standard part)`, 'legs', 'bed-leg', 7, [4.5, legLen - 0.6, 4.5], [x, pivotY - (legLen - 0.6) / 2, D + 0.6 + 2.25], {
          color: legColor, material: undefined, with: [`leg-bracket-${which}-${s}`],
          notes: `Bought ready-made. Its mounting plate screws onto the front edge of the beam (${beamT} cm wide). Folds along the bed front when the bed is up, swings straight when it comes down: ${legLen} cm from the beam to the floor. Felt pad under it.`,
        });
        bedState[leg.id] = { position: [x, (legLen - 0.6) / 2, downZ] };
        const br = box(`leg-bracket-${which}-${s}`, `Wall bed leg ${which} ${s === 'l' ? 'left' : 'right'}, mounting plate + hinge`, 'legs', 'bed-leg', 7, [Math.min(6, beamT), 6, 0.6], [x, yb + a, D + 0.3], {
          color: '#9a9ca0', material: undefined, bom: false, notes: 'Comes with the leg.',
        });
        bedState[br.id] = { position: [x, B - 0.3, downZ], rotation: [90, 0, 0] };
        continue;
      }
      const leg = box(`leg-${which}-${s}`, `Wall bed leg ${which} ${s === 'l' ? 'left' : 'right'} (standard part)`, 'legs', 'bed-leg', 7, [4.5, legLen, 4.5], [x, pivotY - legLen / 2, zr + 2.25], {
        color: legColor, material: undefined, with: [`leg-bracket-${which}-${s}`],
        notes: `Bought ready-made with its mounting plate and hinge. Plate screwed to the frame rail inside the recess (per the leg's instructions). Folds into the ${r1(r)} cm recess when the bed is up${r < 4.5 ? ` (sticks out ${r1(4.5 - r)})` : ''}, swings straight when it comes down: ${legLen} cm from the plate to the floor. Felt pad under it.`,
      });
      bedState[leg.id] = { position: [x, legLen / 2, downZ] };
      onBed(box(`leg-bracket-${which}-${s}`, `Wall bed leg ${which} ${s === 'l' ? 'left' : 'right'}, mounting plate + hinge`, 'legs', 'bed-leg', 7, [0.6, 6, Math.min(6, r - 0.2)], [side * (BW / 2 - railT - 0.3), yb + a, zr + Math.min(6, r - 0.2) / 2], {
        color: '#9a9ca0', material: undefined, bom: false, notes: 'Comes with the leg.',
      }));
    }
  });

  // ---------- 5. desk box on the bed's underside ----------
  const boxH = boxTop + t - boxBot;
  const bz0 = panelFront ? D : zr; // the desk box: one box against the bed front (Mark) / its sides reach back into the cable space...
  const bzD = zq - bz0; // ...and sticks out boxD past the frame front
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    onBed(box(`box-side-${s}`, `Desk box side ${s}`, 'desk', 'ply18', 5, [t, boxH, bzD], [side * (BW / 2 - railT - t / 2), boxBot + boxH / 2, bz0 + bzD / 2], {
      notes: panelFront
        ? 'Part of the desk box, made on the floor: 4 × 40 through it straight into the edges of the box top, tray bottom and tray front. On the bed: 3 angle brackets (already on the desk board) inside, against it.'
        : `Inside the frame, against the rail (${r1(r)} cm overlap): glue + 4 screws through the rail, + screws through the plate from the mattress side.`,
    }));
  }
  const tz0 = panelFront ? D + sk : bz0; // the tray bottom lies in front of the 6 mm tray back
  onBed(box('tray-bottom', 'Tray bottom (18 mm: keyboard, mouse, laptop)', 'desk', 'ply18', 5, [boxIn, t, zq - t - tz0], [0, boxBot + t / 2, (tz0 + zq - t) / 2], {
    notes: '18 mm (Mark): screws through the box sides straight into its edges (2 × 4 × 40 per side), and through the tray front into its front edge. On the bed it sits on the 3 tray ledges: 2 × 4 × 16 up into it from below.',
  }));
  onBed(box('tray-lip', 'Tray front (the desk hinges on its top edge)', 'desk', 'ply18', 5, [boxIn, yq - boxBot, t], [0, (boxBot + yq) / 2, D + boxD - t / 2], {
    notes: `Top edge exactly at ${r1(yq)} cm when the bed is up: the desk lands on its ${r1(legH)} cm legs, top at ${r1(deskH)} cm.`,
  }));
  onBed(box('box-top', 'Desk box top', 'desk', 'ply18', 5, [boxIn, t, bzD], [0, boxTop + t / 2, bz0 + bzD / 2]));
  {
    let dn = 0;
    for (const side of [-1, 1]) {
      // box side → beam (from inside the box), and from the box side's free front part into the tray front + box top
      if (!panelFront) for (const k of [0, 1, 2, 3]) onBed(screw(`screw-boxside-${++dn}`, 'screw-4x50', 15, [side * (BW / 2 - railT - t), boxBot + 5 + ((boxH - 10) * k) / 3, panelFront ? D - pT / 2 : zr + Math.min(0.6, r / 2)], 'x', side as 1 | -1, 5, 'desk'));
      for (const [y, z] of [[(boxBot + yq) / 2 - 3, D + boxD - t / 2], [(boxBot + yq) / 2 + 3, D + boxD - t / 2], [boxTop + t / 2, bz0 + 3], [boxTop + t / 2, zq - 3], [boxBot + t / 2, tz0 + 3], [boxBot + t / 2, zq - t - 3]] as const) {
        onBed(screw(`screw-box-${++dn}`, 'screw-4x40', 15, [side * (BW / 2 - railT), y, z], 'x', (-side) as 1 | -1, 4, 'desk'));
      }
      // made on the floor: also straight through the tray front into the tray bottom's front edge
      if (panelFront) for (const f of [0.25, 0.75]) onBed(screw(`screw-box-lip-${side < 0 ? 'l' : 'r'}-${f * 4}`, 'screw-4x40', 15, [side * (BW / 2 - railT - t) * f, boxBot + t / 2, zq], 'z', -1, 4, 'desk'));
    }
  }
  // desk hinges: 4 small butt hinges on the FACES (tray front's front face + the desk's underside), knuckle at the joint:
  // face screws hold fine in 18 mm plywood, so no extra batten. ~4 kg each with the desk down and loaded.
  const deskHingeX = [-(dw / 2 - 8), -(dw / 2 - 8) / 3, (dw / 2 - 8) / 3, dw / 2 - 8];
  deskHingeX.forEach((hx, i) => {
    onBed(knuckle(`desk-hinge-${i + 1}`, `Desk hinge ${i + 1} (small butt hinge)`, 'desk', 'small-hinge', 6, 5, 0.35, [hx, yq, zq + 0.35], {
      notes: 'Surface-mounted on the faces, knuckle right at the joint between the tray front and the desk. 2 × 3.5 × 16 per leaf (pre-drill 2 mm). All 4 knuckles in one line: a straight edge along them.',
      with: [`desk-hinge-${i + 1}-lip-leaf`, `desk-hinge-${i + 1}-desk-leaf`],
    }));
    onBed(box(`desk-hinge-${i + 1}-lip-leaf`, `Desk hinge ${i + 1}, tray-front leaf`, 'desk', 'small-hinge', 6, [5, 2, 0.15], [hx, yq - 1, zq + 0.075], { color: '#9a9ca0', material: undefined, bom: false }));
    const dl = box(`desk-hinge-${i + 1}-desk-leaf`, `Desk hinge ${i + 1}, desk leaf`, 'desk', 'small-hinge', 6, [5, 2, 0.15], [hx, yq + 1, zq + 0.075], { color: '#9a9ca0', material: undefined, bom: false });
    deskState[dl.id] = rotX(dl, Q, 90);
    bedState[dl.id] = rotX(dl, P, 90);
    for (const dx of [-1.3, 1.3]) {
      onBed(screw(`screw-deskhinge-${i + 1}-l${dx}`, 'screw-3x16', 17, [hx + dx, yq - 1, zq + 0.15], 'z', -1, 1.6, 'desk'));
      const ds = screw(`screw-deskhinge-${i + 1}-d${dx}`, 'screw-3x16', 17, [hx + dx, yq + 1, zq + 0.15], 'z', -1, 1.6, 'desk');
      for (const p of [ds, parts.find((x) => x.id === `${ds.id}-head`)!]) {
        deskState[p.id] = rotX(p, Q, 90);
        bedState[p.id] = rotX(p, P, 90);
      }
    }
  });
  // desk locks: 2 turn buttons on the box top's front edge, turned down over the folded desk (a positive lock)
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    onBed(box(`desk-catch-${s}`, `Desk lock ${s} (turn button)`, 'desk', 'turn-button', 6, [1.6, 6, 0.8], [side * 30, boxTop + 0.4, zq + 0.4], {
      color: '#b08d57', material: undefined,
      notes: 'On the box top front edge (4 × 30 screw, pre-drill), turned down over the folded desk. Turn it flat to open the desk. Always locked before the bed goes down.',
    }));
    deskState[`desk-catch-${s}`] = { rotation: [0, 0, 90] };
  }

  // ---------- 6. desk: home = folded up, `desk` = down on its legs ----------
  const desk = box('desk-top', 'Desk top', 'desk', 'ply18', 6, [dw, dd, dt], [0, yq + dd / 2, zq - dt / 2], {
    notes: 'Fits between the box sides with 2 mm play. Round the front edge well (forearms).',
  });
  deskState[desk.id] = rotX(desk, Q, 90);
  bedState[desk.id] = rotX(desk, P, 90);
  // knob on the desk's outside, below the folded legs, to pull it down
  const deskKnobY = yq + dd - 9 - 1.5 - 6;
  const knob = box('desk-knob', 'Desk knob (pull the desk down)', 'desk', 'knob', 6, [3, 3, 2], [0, deskKnobY, zq + 1], {
    geometry: { type: 'cylinder', radius: 1.5, height: 2, segments: 16 }, rotation: [90, 0, 0], color: '#d8c39a', material: undefined,
    notes: `On the desk's underside (outside when folded), ${r1(deskKnobY - yq)} cm from the hinge, below the folded legs. Flat: it's under the desk when you sit.`,
  });
  deskState[knob.id] = rotX(knob, Q, 90);
  bedState[knob.id] = rotX(knob, P, 90);

  // ---------- 10. screen + electrics ----------
  // the screen hangs flat on the plate INSIDE the desk box: the folded desk closes over it, so it's packed away when the bed
  // goes down. Bottom just above an open laptop on the desk, top under the box top.
  const monitors = Math.max(0, Math.round(num(params.monitors, 1)));
  const mW = num(params.monitorWidth, 54);
  const mH = num(params.monitorHeight, 32.5);
  const mD = num(params.monitorDepth, 5);
  const mount = 2.5;
  const mTop = boxTop - 1;
  const mBot = mTop - mH;
  const laptopTop = deskH + 24; // an open 14–15" laptop on the desk
  const mZ = zr + mount + mD / 2;
  for (let i = 0; i < monitors; i++) {
    const x = (i - (monitors - 1) / 2) * (mW + 1);
    onBed(box(`monitor-${i + 1}`, `Screen ${i + 1} (24", on a flat VESA mount inside the desk box)`, 'desk', 'monitor', 10, [mW, mH, mD], [x, (mBot + mTop) / 2, mZ], {
      color: '#2b2c2f', material: undefined, with: [`vesa-mount-${i + 1}`],
      notes: `Inside the desk box: the folded desk closes in front of it (packed away when the bed is down). Bottom at ${r1(mBot)} cm, just above an open laptop (~${r1(laptopTop)}).`,
    }));
    onBed(box(`vesa-mount-${i + 1}`, `VESA mount ${i + 1}`, 'desk', 'vesa-mount', 10, [12, 12, mount], [x, (mBot + mTop) / 2, zr + mount / 2], {
      color: '#3a3b3e', material: undefined, notes: panelFront ? 'M5 bolts into the T-nuts in the desk board (18 mm, held by the beams): the screen hangs on the beams, and the mount comes off any time.' : 'Bolted through the bed plate (M5 + large washers): when the bed is down the screen hangs from it.',
    }));
  }
  // ---------- the bed front (panel mode): 18 mm strips in the cable space, screwed through the beams; the 6 mm panel
  // on them in 3 pieces (around the desk box sides). Built with the frame upside down on the floor. ----------
  if (panelFront) {
    const sT = Math.min(t, pT - sk); // strip thickness (leaves a gap to the slats)
    const sz = D - sk - sT / 2;
    const iw = BW - 2 * railT; // between the beams
    const bx = BW / 2 - railT - t; // the desk box sides' inner face
    const strips: [string, string, number, number, number][] = [
      // id, name, y from, y to, half width
      ['bed-strip-head', 'Head strip (the hinges screw into it)', yb + t, yb + t + hp, iw / 2],
      ['bed-strip-foot', 'Foot strip', yb + ledger1 - 5, yb + BL - t, iw / 2],
    ];
    let sn2 = 0;
    for (const [id, name, y0, y1, hw] of strips) {
      onBed(box(id, name, 'bed', 'ply18', 12, [2 * hw, y1 - y0, sT], [0, (y0 + y1) / 2, sz], {
        notes: `${r1(y1 - y0)} cm wide strip of 18 mm plywood across the cable space, ${id === 'bed-strip-screen' ? 'between the desk box sides: 2 × 6 × 80 through each beam + box side into its ends. 4 M5 T-nuts hammered into its back (VESA 75 / 100 pattern) before the panel goes on: the mount bolts in from the front with M5 bolts, the screen hangs on the beams' : 'beam to beam: 2 × 5 × 70 through each beam into its ends'}. The panel screws onto it.`,
      }));
      // its ends are screwed through the old side (board + ledger): only where the ledger is (it stops short of the ends)
      const ys0 = Math.max(y0 + 1, yb + ledger0 + 1.2);
      const ys1 = Math.min(y1 - 1, yb + ledger1 - 1.2);
      for (const side of [-1, 1]) {
        for (const yy of [ys0 + (ys1 - ys0) * 0.15, ys0 + (ys1 - ys0) * 0.85]) {
          const dy = yy - (y0 + y1) / 2;
          onBed(screw(`screw-bedstrip-${++sn2}`, id === 'bed-strip-screen' ? 'screw-6x80' : 'screw-5x70', 12, [side * (BW / 2), (y0 + y1) / 2 + dy, sz], 'x', (-side) as 1 | -1, 7, 'bed'));
        }
      }
    }
    // side strips along the beams, between the cross strips (the desk box sides take their place at the box)
    // the old frame's own plywood ledgers run along the sides of the cable space: they replace the side strips
    const segs: [number, number][] = [[yb + t + hp, panelFront ? boxBot - 5 : boxBot], [boxTop + t, keepSlats ? yb + ledger1 - 5 : yb + BL - t - 6]];
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'l' : 'r';
      segs.forEach(([y0, y1], i) => {
        onBed(box(`bed-strip-${s}-${i + 1}`, `Side strip ${side < 0 ? 'left' : 'right'} ${i + 1} (along the beam)`, 'bed', 'ply18', 12, [4, y1 - y0, sT], [side * (iw / 2 - 2), (y0 + y1) / 2, sz], {
          notes: '4 cm strip of 18 mm plywood against the beam: 5 × 70 through the beam into it every ~40 cm. The panel edge screws onto it.',
        }));
        const n = Math.max(1, Math.round((y1 - y0) / 40));
        for (let k = 0; k < n; k++) onBed(screw(`screw-bedstrip-${++sn2}`, 'screw-5x70', 12, [side * (BW / 2), y0 + ((y1 - y0) * (k + 0.5)) / n, sz], 'x', (-side) as 1 | -1, 7, 'bed'));
      });
    }
    // inside the desk box: ONE 18 mm board between the box sides, flush with the beams' fronts (Mark: screw anything into it
    // later). Held by the beams: through each beam + box side into its edges. The screen bolts into T-nuts in its back.
    // (Mark) the top board over ~75 %, an 18 mm strip at the bottom, and a 6 mm tray back over the gap, screwed into both;
    // the cable runs behind the tray back and comes in through a small hole in it
    const dbY0 = boxBot + Math.round((boxTop - boxBot) * 0.25);
    const lowTop = boxBot + 5;
    const dbY1 = boxTop + t; // up to the box top's top: the foot panel starts there
    onBed(box('bed-desk-board', 'Desk board (18 mm, the back of the desk box)', 'bed', 'ply18', 12, [iw, dbY1 - dbY0, t], [0, (dbY0 + dbY1) / 2, D - t / 2], {
      notes: `The upper ${r1(dbY1 - dbY0)} cm of the desk box back, beam to beam, flush with the beams' fronts (best face out): 4 × 6 × 80 through each beam into its edges. 9 angle brackets on its front before it goes in: 3 under the box top, 3 + 3 for the box sides. Below it: a gap down to the bottom strip, closed by the 6 mm tray back (screwed into both); the desk cable runs behind it. 4 M5 T-nuts hammered into its back (VESA 75 / 100, screen centre at ${r1((mBot + mTop) / 2)} cm) before it goes in: the screen mount bolts in from the front. Screw anything else into it later.`,
    }));
    const lowBot = boxBot - 5; // reaches 5 cm below the box: the tray's 3 ledges screw into it
    onBed(box('bed-desk-board-low', 'Desk board bottom strip (18 mm)', 'bed', 'ply18', 12, [iw, lowTop - lowBot, t], [0, (lowBot + lowTop) / 2, D - t / 2], {
      notes: `A ${r1(lowTop - lowBot)} cm strip: the bottom 5 cm of the desk box back + 5 cm below the box, flush with the beams' fronts. 2 × 6 × 80 through each beam into its ends. The 3 tray ledges (angle brackets) screw into its lower half.`,
    }));
    // ledges the desk box parts rest on before they're screwed (Mark): 3 under the tray (outside the box, on the strip below it,
    // screwed up into the tray bottom from below) and 3 under the box top (inside the box, on the desk board)
    for (const [k, dx] of [-bx / 2, 0, bx / 2].entries()) {
      onBed(box(`box-ledge-low-${k + 1}`, 'Tray ledge (angle bracket under the tray)', 'desk', 'angle-bracket', 12, [4, 4, 0.3], [dx, boxBot - 2, D + 0.15], {
        color: '#e8a33a', material: undefined, notes: 'On the bottom strip below the desk box (2 × 4 × 16), its other leg sticking out under the tray: the tray U sits on it at exactly the right height. Last: 2 × 4 × 16 up into the tray bottom, from below.',
      }));
      for (const side of [-1, 1]) {
        const y = [dbY0 + 5, (dbY0 + boxTop) / 2, boxTop - 8][k];
        onBed(box(`box-ledge-side-${side < 0 ? 'l' : 'r'}-${k + 1}`, `Box side bracket ${side < 0 ? 'left' : 'right'} (angle bracket)`, 'desk', 'angle-bracket', 12, [4, 4, 0.3], [side * (bx - 2), y, D + 0.15], {
          color: '#e8a33a', material: undefined, notes: 'On the desk board (2 × 4 × 16), its other leg sticking out along the inside of the box side: the box slides over it. Then 2 × 4 × 16 sideways into the box side, from inside the box.',
        }));
      }
      onBed(box(`box-ledge-top-${k + 1}`, 'Box top ledge (angle bracket under the box top)', 'desk', 'angle-bracket', 12, [4, 4, 0.3], [dx, boxTop - 2, D + 0.15], {
        color: '#e8a33a', material: undefined, notes: "On the top desk board just under its top edge (2 × 4 × 16), the other leg sticking out under the box top: it rests there (and on the board's edge). Last: 2 × 4 × 16 up into the box top, from inside the box.",
      }));
    }
    // the 6 mm tray back over the gap: overlaps the strip and the top board 2 cm each, screwed into both from the front
    const tbY0 = boxBot;
    const tbY1 = dbY0 + 2;
    onBed(box('tray-back', 'Tray back (6 mm, over the gap)', 'desk', 'ply6', 20, [2 * bx, tbY1 - tbY0, sk], [0, (tbY0 + tbY1) / 2, D + sk / 2], {
      notes: 'Over the gap between the bottom strip and the top desk board, before the box goes on: 3 × 3 × 16 into the strip, 3 into the board, from the front. Ø 15 hole low on the right: thread the desk cable through it first. Keeps the tray\'s stuff out of the cable space.',
    }));
    for (const dx of [-bx / 2, 0, bx / 2]) {
      onBed(screw(`screw-box-tb-${dx.toFixed(0)}`, 'screw-3x16', 20, [dx, dbY0 + 1, D + sk], 'z', -1, 1.6, 'desk'));
      onBed(screw(`screw-box-tbb-${dx.toFixed(0)}`, 'screw-3x16', 20, [dx, (boxBot + lowTop) / 2 + 1, D + sk], 'z', -1, 1.6, 'desk'));
    }
    for (const side of [-1, 1]) {
      for (const [k, y] of [boxBot + 4, lowTop - 4].entries()) onBed(screw(`screw-deskboard-${side < 0 ? 'l' : 'r'}-low-${k + 1}`, 'screw-6x80', 12, [side * (BW / 2), y, D - t / 2], 'x', (-side) as 1 | -1, 8, 'bed'));
    }
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) onBed(screw(`screw-deskboard-${side < 0 ? 'l' : 'r'}-${k + 1}`, 'screw-6x80', 12, [side * (BW / 2), dbY0 + 5 + ((boxTop - dbY0 - 10) * k) / 3, D - t / 2], 'x', (-side) as 1 | -1, 8, 'bed'));
    }
    // the panel: 3 pieces (head side of the box, inside the box, foot side), flush with the beams' fronts
    const pieces: [string, string, number, number, number][] = [
      ['bed-plate', 'Bed front panel, head piece (6 mm, decorative)', yb + t, boxBot - 5, iw / 2],
      ['bed-plate-foot', 'Bed front panel, foot piece (6 mm, decorative)', boxTop + t, yb + BL - t, iw / 2],
    ];
    let pn = 0;
    for (const [id, name, y0, y1, hw] of pieces) {
      onBed(box(id, name, 'bed', 'ply6', 12, [2 * hw, y1 - y0, sk], [0, (y0 + y1) / 2, D - sk / 2], {
        notes: id === 'bed-plate'
          ? `Flush with the beams' fronts, ${r1(pT - sk)} cm off the slats: the cables lie in between (the slats keep the mattress off them; reach them between the slats with the mattress off). 3.5 × 25 into the strips every ~25 cm. Ø 15 hole just above the head strip, right side: the desk lead comes in there.`
          : 'Flush with the beams\' fronts. 3.5 × 25 into the strips every ~25 cm.',
      }));
      for (const side of [-1, 1]) {
        const n = Math.max(1, Math.round((y1 - y0) / 30));
        for (let k = 0; k <= n; k++) onBed(screw(`screw-panel-${++pn}`, 'screw-3x20', 12, [side * (hw - 2), y0 + 2 + ((y1 - y0 - 4) * k) / n, D], 'z', -1, 2.5, 'bed'));
      }
    }
  }
  // desk: socket strip on the right box side (reach it over the desk), LED strip under the box top
  onBed(box('desk-sockets', 'Desk socket strip (3 + USB)', 'electric', 'power-strip', 10, [3.5, 24, 5], [boxIn / 2 - 1.75, yq + 3 + 12, zq - dt - 3.5], {
    color: '#f2f1ee', material: undefined, notes: 'On the inside of the right box side (the power comes from the Kallax side), between the desk hinge and the screen: laptop charger, screen, lamp. Its lead goes out through the tray cable hole.',
  }));
  onBed(box('desk-light', 'Desk light (LED strip under the box top)', 'electric', 'led-strip', 10, [boxIn - 6, 0.8, 1.6], [0, boxTop - 0.4, zq - dt - 2], {
    color: '#fff3d6', material: undefined, notes: 'Under the box top, at the front: lights the desk when it is open.',
  }));
  // a 90 cm bed only needs one side (Mark): everything on the Kallax side (= your LEFT lying in bed). Reading light = an LED
  // strip in a profile (easy to buy, like the desk light) along the side frame rail, which is what its screws go into
  const spotZ = Math.min(14, D - fh - 4);
  const rlZ0 = lathT + bt + lw + 1;
  const rlZ1 = D - fh - 1;
  const nz0 = lathT + bt + lw + 0.25;
  const nz1 = D - (fillers ? sk : 0) - stickT - 0.25;
  box('reading-light-right', 'Reading light (LED profile under the niche middle shelf, Kallax side)', 'electric', 'reading-light', 10, [1.6, 1.6, nz1 - nz0 - 4], [HI / 2 + sk + 1.5, nicheY1 - t - 0.8, (nz0 + nz1) / 2], {
    color: '#fff3d6', material: undefined,
    notes: `Under the middle shelf of the niche in the Kallax-side panel (your left lying in bed), at its front edge, shining down and out: its clips screw into the 18 mm shelf. Nothing sticks out into the bed's play.`,
  });
  // phone outlet by the bed (Mark): flat, on the right side panel just below the reading light. Stays clear of the bed
  // when it's up (behind the beams' zone, beside the mattress). Its cable goes the same way as the light's.
  // On the side frame rail behind the skin (like the reading light): something solid to screw into.
  const outD = 3;
  // the outlet lies on the niche bottom, sockets up (plug in from above)
  // (Mark) against the back of the niche, not on its bottom: the shelf stays free for a phone / book / glasses
  const outY = nicheY0 + t + 1 + 5;
  const outZ = lathT + bt + lw + 8;
  if (beams) box('bed-outlet', 'Phone outlet (socket + 2 USB) by the bed', 'electric', 'socket-unit', 9, [outD, 10, 6], [W / 2 - 0.2 - nicheBackT - outD / 2, outY, outZ], {
    color: '#f2f1ee', material: undefined,
    notes: `On the niche back, low in the lower section (sockets facing the bed): reach it lying in bed, the shelf stays free. Screwed onto the 6 mm back on the table, before the niche goes in. Its cable: down the back corner through the hole in the niche bottom, behind the skin, under the cover strip, into the service corner.`,
  });
  // power (Mark, 29 Nov): his own 1-socket extension comes from behind the Kallax. Everything ends in a SERVICE CORNER at
  // the back of the right base bay: a flap hinged at the top hides it, lift it to reach the splitter. No conduits: every
  // cable is reachable (the service corner, removable cover strips, the cable space behind the slats with the mattress off).
  // Plugs: Mark cuts them off and fits Home Center rewireable plugs, so the holes are small (Ø 15).
  const rb0 = divX(bays - 1) + t / 2; // the right bay
  const rbW = inner / 2 - rb0;
  const rbX = rb0 + rbW / 2;
  const svcD = 12; // service corner depth
  const flapTop = Bb - sk - lw; // under the cleat
  box('service-cleat', 'Service corner cleat (the flap hangs on it)', 'base', 'stick-thin', 7, [rbW, lw, lw], [rbX, Bb - sk - lw / 2, svcD - lw / 2], {
    notes: `Screwed under the base top on a table BEFORE the top goes on (Mark: no lying on the floor): 3 × 3.5 × 25 down through the top into it, ${svcD} cm from the top's back edge, over the right bay. The flap hangs on it.`,
  });
  box('service-flap', 'Service corner flap (6 mm, lifts up)', 'base', 'ply6', 7, [rbW - 0.4, flapTop - sk - 0.4, sk], [rbX, (sk + flapTop) / 2, svcD + sk / 2], {
    notes: 'A false back for the right bay: hangs on 2 small hinges on the cleat, lift it up to reach the splitter. A finger notch at the bottom edge, and a small notch where the cables pass under it. Not screwed shut.',
  });
  for (const dx of [-rbW / 3, 0, rbW / 3]) screw(`screw-svc-${Math.round(dx)}`, 'screw-3x25', 7, [rbX + dx, Bb, svcD - lw / 2], 'y', -1, 2.5, 'base');
  for (const [i, dx] of [-rbW / 3, rbW / 3].entries()) {
    knuckle(`service-hinge-${i + 1}`, `Service flap hinge ${i + 1} (small butt hinge)`, 'base', 'small-hinge', 7, 5, 0.35, [rbX + dx, flapTop, svcD + sk + 0.35], { notes: 'Leaves on the cleat and the flap, knuckle at the joint: 2 × 3.5 × 16 per leaf.' });
  }
  box('splitter', 'Splitter, 4 sockets (in the service corner)', 'electric', 'splitter', 7, [14, 3, 5], [rbX - 5, sk + 1.5, 6], {
    color: '#f2f1ee', material: undefined, tags: ['electric', 'loose'],
    notes: 'Behind the service flap, on the bay floor (2 screws through its hanging holes). The extension plugs it in; the desk strip, 2 reading lights and a phone charger plug into it.',
  });
  box('extension', 'Extension cable, 1 socket (ours, from behind the Kallax)', 'electric', 'extension', 7, [9, 6, 6], [rbX + 8, sk + 3, 6], {
    color: '#f2f1ee', material: undefined, tags: ['electric', 'loose'],
    notes: 'Comes from behind the Kallax through the 1.5 cm gap behind the unit (above the skirting) into the service corner: the bay is open at the back under the back beam. Too tight at the skirting? Cut a square in the corner: the flap hides it.',
  });
  const CABLE = '#f4f4f0';
  let cn = 0;
  const cable = (kind: 'ext' | 'desk' | 'cav' | 'light', stockId: string, a: Vec3, b: Vec3, bed = false, note?: string) => {
    const c: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const sz: Vec3 = [Math.abs(a[0] - b[0]) || 0.6, Math.abs(a[1] - b[1]) || 0.6, Math.abs(a[2] - b[2]) || 0.6];
    const p = box(`cable-${kind}-${++cn}`, kind === 'desk' || kind === 'cav' ? 'Desk strip cable' : kind === 'light' ? 'Reading light cable' : 'Extension cable', 'electric', stockId, 18, sz, c, { color: CABLE, material: undefined, bom: false, notes: note, tags: ['electric', 'loose'] });
    if (bed) onBed(p);
    return p;
  };
  // the extension: behind the Kallax → the gap behind the unit → into the service corner
  cable('ext', 'extension', [W / 2 + 8, 12, -wallGap / 2], [rbX + 8, 12, -wallGap / 2], false, 'Behind the Kallax and the unit, in the 1.5 cm gap above the skirting.');
  cable('ext', 'extension', [rbX + 8, 12, -wallGap / 2], [rbX + 8, 12, 4]);
  cable('ext', 'extension', [rbX + 8, sk + 6, 4], [rbX + 8, 12, 4]);
  // desk strip cable: in the cable space next to the right side strip (head hole → box hole), out at the head end, a loop
  // over the hinge line, into the base through a Ø 15 hole in the right hinge gap, under the base top to the service corner
  const cX = BW / 2 - railT - 7;
  const cZ = D - sk - 1;
  const headHoleY = yb + t + hp + 3;
  const gapZ = (hingeBeamZ + fbT / 2 + BD - fbT) / 2;
  if (panelFront) {
    const inY = boxBot + 5 + 3; // behind the tray back, just above the bottom strip
    cable('cav', 'power-strip', [cX, headHoleY, cZ], [cX, inY, cZ], true, 'In the cable space next to the right side strip, flat on the panel side: the slats keep the mattress off it. Reach it between the slats with the mattress off.');
    cable('cav', 'power-strip', [cX, inY, cZ], [cX, inY, D + 2], true, 'Into the tray through the Ø 15 hole in the tray back...');
    cable('cav', 'power-strip', [cX, inY, D + 2], [cX, yq + 5, D + 2], true, '...to the desk strip.');
    cable('cav', 'power-strip', [cX, yq + 5, D + 2], [boxIn / 2 - 4, yq + 5, D + 2], true);
    cable('cav', 'power-strip', [cX, headHoleY, cZ], [cX, headHoleY, D + 0.5], true, 'Out through a Ø 15 hole in the panel just above the head strip.');
  }
  const loop = [
    cable('desk', 'power-strip', [cX, Bb + 2 * R + 0.5, D + 0.5], [cX, headHoleY, D + 0.5], false, 'A short loop over the hinge line: it barely moves there (leave ~20 cm slack).'),
    cable('desk', 'power-strip', [cX, Bb + 2 * R + 0.5, D + 0.5], [cX, Bb + 2 * R + 0.5, gapZ]),
    cable('desk', 'power-strip', [cX, 20, gapZ], [cX, Bb + 2 * R + 0.5, gapZ], false, 'Ø 15 hole in the base top in the right hinge gap (between the hinge beam and the front beam).'),
  ];
  for (const p of loop) bedState[p.id] = { visible: false };
  cable('desk', 'power-strip', [cX, 20, gapZ], [cX, 20, svcD + 2], false, 'Under the base top along the right bay (clips), to the service corner.');
  cable('desk', 'power-strip', [cX, sk + 3, svcD + 2], [cX, 20, svcD + 2]);
  cable('desk', 'power-strip', [cX, sk + 3, svcD + 2], [cX, sk + 3, 6], false, 'Under the flap (notch) to the splitter.');
  // reading light cables: back along the skin to the back corner, down it and along the back edge under removable cover
  // strips, through a Ø 15 hole in the base top's back right corner into the service corner
  const lz = lathT + bt + 1.1;
  const holeX = inner / 2 - 2;
  {
    // from the niche: through a Ø 15 hole in its bottom's back corner, down behind the lower skin (hidden), out through a
    // notch at the skin's bottom back corner, then along the back edge (under the cover strip) to the hole
    const cxn = W / 2 - 1.5;
    const czn = lathT + bt + lw + 1.5;
    cable('light', 'reading-light', [cxn, Bb + 1.1, czn], [cxn, nicheY0, czn], false, 'Light + outlet cables: through a Ø 15 hole in the niche bottom, down behind the skin (hidden).');
    cable('light', 'reading-light', [HI / 2 - 0.4, Bb + 1.1, czn], [cxn, Bb + 1.1, czn], false, 'Out through a notch at the skin\'s bottom back corner.');
    cable('light', 'reading-light', [HI / 2 - 0.4, Bb + 1.1, lz], [HI / 2 - 0.4, Bb + 1.1, czn]);
    cable('light', 'reading-light', [HI / 2 - 0.4, Bb + 1.1, lz], [holeX, Bb + 1.1, lz], false, '...a short way along the back edge to the hole.');
  }
  box('cable-cover-back', 'Cable cover strip, back edge (short)', 'housing', 'stick-thin', 9, [HI / 2 - holeX + 2, 2.2, 2.2], [(HI / 2 + holeX - 2) / 2, Bb + 1.1, lz], {
    notes: 'From the corner to the hole, against the back panel: 2 × 3 × 16 into the base top (it only holds itself; removable, no glue).',
  });
  cable('light', 'reading-light', [holeX, sk + 3, lz], [holeX, Bb + 1.1, lz], false, 'Ø 15 hole in the base top, back right corner: into the service corner.');
  cable('light', 'reading-light', [rbX + 2, sk + 3, lz], [holeX, sk + 3, lz], false, 'To the splitter.');
  // legs + brackets are drawn in the desk-down frame, then folded (−90 about the desk hinge) for the home pose
  const legOut = (x: number, zf: number): Pose => ({ position: [x, legH / 2, zq + dd - zf], rotation: [0, 0, 0] });
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    const x = side * (dw / 2 - 4);
    const stagger = side < 0 ? 4 : 9;
    // folded under the desk along its front edge, towards the middle (the two legs side by side)
    const foldedUnder: Pose = { position: [x - side * (legH / 2 - 2), legH - 1.5, zq + dd - stagger], rotation: [0, 0, 90] };
    const home = rotX(foldedUnder, Q, -90);
    const leg = box(`desk-leg-${s}`, `Desk leg ${s}`, 'desk', 'desk-legs', 6, [3, legH, 3], home.position, {
      rotation: home.rotation, color: legColor, material: undefined, bom: side < 0, notes: 'Folds flat under the desk; the bracket locks it straight.',
      with: side < 0 ? ['desk-leg-right', 'desk-leg-bracket-left', 'desk-leg-bracket-right'] : undefined,
    });
    deskState[leg.id] = legOut(x, 4);
    bedState[leg.id] = rotX(home, P, 90);
    const bracketOut: Pose = { position: [x, legH - 0.3, zq + dd - stagger], rotation: [0, 0, 0] };
    const bh2 = rotX(bracketOut, Q, -90);
    const br = box(`desk-leg-bracket-${s}`, `Desk leg bracket ${s}`, 'desk', 'desk-legs', 6, [6, 0.6, 6], bh2.position, { rotation: bh2.rotation, color: '#9a9ca0', material: undefined, bom: false });
    deskState[br.id] = { position: [x, legH - 0.3, zq + dd - 4], rotation: [0, 0, 0] };
    bedState[br.id] = rotX(bh2, P, 90);
  }

  // ---------- 9. mattress, bedding, straps (on the bed) ----------
  const mz = zpb - mt / 2;
  onBed(box('mattress', `Mattress ${mw} × ${ml} (we have it)`, 'bed', 'mattress', 9, [mw, ml, mt], [0, yb + t + lp + ml / 2, mz], {
    color: '#eeece6', material: undefined, notes: `Sinks ${r1(rh)} cm into the box, sticks out ${r1(mt - rh)} cm.`,
  }));
  const surf = zpb - mt;
  onBed(box('duvet', 'Duvet, folded (stays on the bed)', 'bed', 'bedding', 9, [mw - 6, ml - 48, 6], [0, yb + t + 44 + (ml - 48) / 2, surf - 3], { color: '#dfe6ee', material: undefined }));
  onBed(box('pillow', 'Pillow (stays on the bed)', 'bed', 'bedding', 9, [55, 36, 11], [0, yb + t + 22, surf - 5.5], { color: '#f4f2ec', material: undefined, geometry: { type: 'box', size: [55, 36, 11], radius: 4 } }));
  for (const [i, y] of [yb + 75, yb + BL - 35].entries()) {
    const strap = onBed(box(`strap-${i + 1}`, `Mattress strap ${i + 1}`, 'bed', 'strap', 9, [BW + 0.4, 4, 0.4], [0, y, surf - 6.2], { color: '#3f4651', material: undefined, notes: 'Around the bed box: holds mattress + bedding when the bed is up.' }));
    // undone when the bed is down
    bedState[strap.id] = { ...bedState[strap.id], visible: false };
  }

  // ---------- checks ----------
  // swinging: every piece that turns with the bed (frame, mattress, duvet, desk box, legs...) about the hinge line; its
  // farthest corner from the pins passes straight above them, under the top board
  const half = (p: DesignPart): Vec3 => {
    const g = p.geometry;
    if (!g) return [0, 0, 0];
    let sz: Vec3 = g.type === 'box' ? [...g.size] as Vec3 : g.type === 'cylinder' ? [g.radius * 2, g.height, g.radius * 2] : [0, 0, 0];
    const [rx, , rz] = p.rotation.map((a) => Math.round(a / 90) % 2 !== 0);
    if (rx) sz = [sz[0], sz[2], sz[1]];
    if (rz) sz = [sz[1], sz[0], sz[2]];
    return [sz[0] / 2, sz[1] / 2, sz[2] / 2];
  };
  let reach = 0;
  let reachName = '';
  for (const p of parts.filter((x) => bedState[x.id] && x.group !== 'housing' && !x.hidden)) {
    const h = half(p);
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const d = Math.hypot(p.position[1] + sy * h[1] - P[0], p.position[2] + sz * h[2] - P[1]);
      if (d > reach) { reach = d; reachName = p.name; }
    }
  }
  const topGap = sideH - (P[0] + reach);
  const floorGap = B - boxD - legFold;
  const midLegBottom = yb + midAt + 2.25 - legLen;
  const beddingGap = surf - 12 - (backZ + bt);
  // what you lift: everything that swings with the bed, its weight times its distance from the hinge line
  const partial = { parts, stock } as unknown as Design;
  const moving = parts.filter((p) => bedState[p.id] && p.group !== 'housing');
  const bedKg = moving.reduce((a, p) => a + partWeight(partial, p), 0);
  const moment = moving.reduce((a, p) => a + partWeight(partial, p) * (p.position[1] - P[0]), 0);
  const liftKg = moment / BL;
  // the desk swings on its own hinge: desk top + its legs, half of it at the front edge when it's level
  const deskParts = parts.filter((p) => p.id === 'desk-top' || p.id.startsWith('desk-leg-'));
  const deskKg = deskParts.reduce((a, p) => a + partWeight(partial, p), 0);
  const deskEdgeKg = deskKg / 2;
  // swinging down, the desk box (+ folded desk legs) must pass in front of the base: sweep its outline
  const env = { y0: boxBot - P[0], y1: boxTop + t - P[0], z0: D - P[1], z1: D + boxD + legFold - P[1] };
  let sweepHit = false;
  for (let deg = 0; deg <= 90 && !sweepHit; deg += 1) {
    const c = Math.cos(deg * DEG);
    const sn = Math.sin(deg * DEG);
    for (let f = 0; f <= 1.0001; f += 0.05) {
      const pts = [[env.y0 + f * (env.y1 - env.y0), env.z0], [env.y0 + f * (env.y1 - env.y0), env.z1], [env.y0, env.z0 + f * (env.z1 - env.z0)], [env.y1, env.z0 + f * (env.z1 - env.z0)]];
      for (const [dy, dz] of pts) {
        const y = P[0] + dy * c - dz * sn;
        const z = P[1] + dy * sn + dz * c;
        if (y < B && z > fz0 && z < fz1) sweepHit = true;
      }
    }
  }
  // the bolts sit on the plate front at the sides, like the hanging legs: keep them out of the legs' height range
  const lockSpans: [number, number][] = [[boxBot, boxTop + t], ...legAt.flatMap((a) => [[yb + a + 2.25 - legLen, yb + a + 3] as [number, number]])];
  const lockClear = lockSpans.every(([lo, hi]) => lockY + 1.2 < lo || lockY - 1.2 > hi);
  // ---------- strength: simple beam sums (birch ply E ≈ 7000 N/mm², bending strength ≈ 40 N/mm²; N and cm) ----------
  const E = 700000; // N/cm²
  const fBend = 4000; // N/cm²
  const g = 9.81;
  // composite I of a flange (w × h at the bottom) + webs (count × tw × hw standing on it)
  const tee = (w: number, h: number, webs: number, tw: number, hw: number) => {
    const a1 = w * h, a2 = webs * tw * hw, y1 = h / 2, y2 = h + hw / 2;
    const na = (a1 * y1 + a2 * y2) / (a1 + a2);
    const I = (w * h ** 3) / 12 + a1 * (na - y1) ** 2 + (webs * tw * hw ** 3) / 12 + a2 * (y2 - na) ** 2;
    return { I, c: Math.max(na, h + hw - na) };
  };
  // 1. bed box as a beam, bed down, 2 adults (2 × 90 kg) + the bed, between the head support (strip) and the legs
  const headAt = 2 * R + fd / 2 - R; // from the head end
  const footAt = legAt[0];
  const box2 = tee(BW - 2 * railT, t, 2, railT, fh); // plate + full-height rails
  const loadN = (180 + bedKg) * g;
  const spanL = footAt - headAt;
  const boxSag = (5 * loadN * spanL ** 3) / (384 * E * box2.I);
  const boxSF = fBend / (((loadN * spanL) / 8) * box2.c / box2.I);
  // what each foot leg carries (head strip takes the rest) — with middle legs the stiff box makes the share unpredictable
  const footLegKg = ((180 + bedKg) * ((BL / 2 - headAt) / spanL)) / 2;
  // 2. bed plate across, between the rails: lying (60 kg on a 50 cm strip) and someone kneeling (100 kg on ~30 cm)
  const plateSpan = BW - 2 * railT;
  const Ip = (b: number) => (b * t ** 3) / 12;
  const lyingSag = (5 * 60 * g * plateSpan ** 3) / (384 * E * Ip(50));
  const kneelSag = (100 * g * plateSpan ** 3) / (48 * E * Ip(30));
  const kneelSF = fBend / ((((100 * g * plateSpan) / 4) * (t / 2)) / Ip(30));
  // 3. top board with 30 kg of boxes on it, between the side panels; with the back rail it is an L
  const topI = backPanel ? tee(D, t, 1, t, rail).I : Ip(D);
  const topSag = (5 * 30 * g * HI ** 3) / (384 * E * topI);
  // 5. bed down: the folded desk is the bottom of the box's upper part. The tray's stuff swings towards the fixed tray
  // front (gravity never points up into the desk part during the swing), so the desk locks only carry the desk itself:
  // the 4 small hinges one side, the 2 turn buttons the other; a landing bed jolts it ~3×
  const deskLockKg = (deskKg / 2 / 2) * 3;
  // desk down: half the desk + someone leaning ~30 kg on it (half of that at the hinge side), shared by the 4 small hinges
  const deskHingeKg = (deskKg / 2 + 15) / 4;
  // 4. hinges while lifting: what the hinges carry, shared by all of them
  const perHinge = (bedKg - liftKg) / hingeX.length;
  const checks: DesignCheck[] = [
    { ok: topGap >= 0.8, text: `Swinging, the farthest corner (${reachName.replace(/ \(.*$/, '')}, with the mattress and bedding counted) passes ${r1(P[0] + reach)} cm high, under the top board at ${r1(sideH)}: ${r1(topGap)} cm to spare${topGap < 0.8 ? ' (too tight!)' : ''}` },
    { ok: true, text: topOnShelf ? `Tied to the Kallax at the side (spacers into its end panel) and on top (top board ${r1(ext)} cm over the Kallax top shelf, ${2 * nxTop} long screws into the Kallax)` : 'Tied to the Kallax at the side only (spacers into its end panel)' },
    { ok: true, text: `${wallGap} cm off the window wall and the back wall everywhere (skirting boards stay); tight against the Kallax` },
    { ok: gap >= 7, text: `Side zones ${r1(gap + sk)} cm each (${frameFirst ? 'post' : 'spacer'} ${r1(gap)} + ${frameFirst ? 'skin' : 'panel'} ${sk}): room for the ~7 cm the window and Kallax stick out` },
    { ok: bp >= 0.8, text: `${r1(bp)} cm play each side between the bed box and the side panels` },
    { ok: floorGap >= 5, text: `Bed down: the desk box (folded desk + legs) is ${r1(floorGap)} cm above the floor` },
    { ok: !midLegs || midLegBottom >= boxTop + t + 2, text: midLegs ? `Bed up: the middle legs hang down to ${r1(midLegBottom)} cm, just above the desk box (${r1(boxTop + t)} cm)` : 'No middle legs' },
    { ok: beddingGap >= 3 || beams, text: `Bed up: ${r1(beddingGap)} cm between the ${backPanel ? 'back panel' : 'wall'} and the strapped bedding (pillow ~12 cm)${beddingGap < 3 && beams ? ': tight, accepted (Mark, 22 Dec: pillow + bedding stay strapped on; if it rubs, the pillow goes into a base bay)' : ''}` },
    { ok: bzD - t - dt >= 9, text: `Tray inside: ${r1(bzD - t)} cm deep (${r1(r)} of it from the recess), ${r1(tray)} cm high, ${r1(boxIn)} cm wide: laptop on its side + keyboard + mouse` },
    { ok: legH < dw, text: `Desk legs (standard ${r1(legH)} cm, desk top at ${r1(deskH)}) fold flat side by side under the ${r1(dw)} cm desk` },
    { ok: fd >= 8, text: `Bed down: it lies on the bed rest strip over ${r1(fd)} cm (not only on the hinges); the strip is ${r1(2 * R)} thick = the knuckle Ø` },
    { ok: !sweepHit, text: sweepHit ? 'Swinging down, the desk box hits the base!' : 'Swinging down, the desk box passes in front of the base' },
    { ok: lp >= 0.2 || beams, text: beams ? `Mattress ${ml} × ${mw} between the old sides (${beamL} long): fits exactly (Mark checked it, 22 Dec)` : `Mattress ${ml}: ${r1(2 * lp)} cm play` },
    { ok: true, text: `Bed down: mattress top at ${r1(B + r + t + (keepSlats ? slatT : 0) + mt)} cm, base top = shelf behind the pillow at ${r1(Bb)} cm` },
    { ok: lockY <= 195, text: `Locks: bed = 2 plain slide bolts at ${r1(lockY)} cm + ${panelFront ? '2 bar handles on the beams' : 'a bar handle'} at ${r1(handleY)} (Heli, 1.62 m, reaches ~205); desk = 2 turn buttons + a knob` },
    { ok: lockClear, text: lockClear ? `The bed bolts (${r1(lockY)} cm) sit between the hanging legs and above the desk box` : `The bed bolts (${r1(lockY)} cm) hit a hanging leg or the desk box: move them` },
    { ok: liftKg <= 25 || liftAccepted, text: `The swinging part weighs ~${Math.round(bedKg)} kg (with mattress + bedding); the hinges carry ~${Math.round(bedKg - liftKg)}, you lift ~${Math.round(liftKg)} kg at the foot end at first, ~${Math.round(liftKg * Math.cos(60 * DEG))} at 60°, ~0 upright${liftKg <= 25 ? '' : liftAccepted ? ' (accepted: weight is no problem for Mark or Heli; the bed locks at the top are the reach limit)' : ' (heavy: gas struts, or lighter plywood / desk box)'}` },
    { ok: monitors <= 1 || monitors * mW + (monitors - 1) <= boxIn, text: monitors ? `Screen: ${monitors} × 24" (${mW} wide) inside the desk box (${r1(boxIn)} inside)${monitors > 1 && monitors * mW + (monitors - 1) > boxIn ? ': two do not fit side by side' : `; a second one would need ${r1(2 * mW + 1)} cm`}` : 'No screen' },
    { ok: !monitors || (mZ + mD / 2 <= zq - dt - 1 && mBot >= laptopTop), text: `Screen inside the box: ${r1(zq - dt - (mZ + mD / 2))} cm in front of it to the folded desk, bottom at ${r1(mBot)} above the open laptop (~${r1(laptopTop)}), top at ${r1(mTop)}` },
    { ok: true, text: `Reading light + phone outlet sit IN the Kallax-side niche (${r1(W / 2 - HI / 2 - sk)} deep, ${r1(nicheY0)}–${r1(nicheY2)} cm, 2 sections): nothing sticks out into the bed's ${r1(bp)} cm play` },
    { ok: backPanel, text: backPanel ? `Strength: the housing is a rigid box by itself (${bt * 10} mm back panel on a lath frame all round): it can't rack sideways, without any screw in the walls` : 'Strength: no back panel, the housing stays square only through the Kallax screws' },
    { ok: true, text: `Strength: bed up, someone pulls its top edge forward with 20 kg: each bolt holds ~${Math.round((20 * (yb + BL - P[0])) / (lockY - P[0]) / 2)} kg, pushing on its side panel in the panel's own plane (very stiff); the side panels pass it to the base, the back panel and the top board, which is screwed onto the Kallax` },
    { ok: true, text: 'Nothing screwed into the walls: the niche stands on its base and is held by the Kallax (spacers into its side, top board onto its top shelf)' },
    { ok: boxSF >= 3 && boxSag < 0.6, text: `Strength: bed box (plate + rails = a stiff tray) with 2 adults + bed between the head strip and the foot legs: sags ~${r1(boxSag * 10)} mm, ${Math.round(boxSF)}× stronger than needed${midLegs ? '. Middle legs: the box is so stiff they share the load unpredictably' : ''}` },
    { ok: footLegKg <= 65, text: `Strength: each foot leg carries ~${Math.round(footLegKg)} kg with 2 adults on the bed: the standard wall bed legs are made for this (check: rated ≥ ${Math.ceil(footLegKg / 10) * 10} kg per leg)` },
    keepSlats ? { ok: true, text: `Strength: the ${slatN} old slats carry the mattress as in the old bed; the plate under them only closes the front and carries the desk box + screen` } : { ok: lyingSag < 0.4 && kneelSF >= 2.5, text: `Strength: bed plate across (${r1(plateSpan)} cm between the rails): ~${r1(lyingSag * 10)} mm sag lying, ~${r1(kneelSag * 10)} mm with someone kneeling in the middle (${r1(kneelSF)}× safety). Fine for a bed, no jumping` },
    { ok: topSag * 2 < topGap, text: `Strength: top board with 30 kg of boxes: ~${r1(topSag * 10)} mm sag (×2 over the years), the bed has ${r1(topGap)} cm` },
    { ok: true, text: 'Power: everything on the 1-socket extension (from behind the Kallax) through one splitter in the right bay: laptop ~65 W + screen ~30 + LED ~10 + 2 lights ~10 + phones ~40 = ~155 W, far under the 3500 W (16 A) it takes. No heater / kettle on it' },
    { ok: deskHingeKg <= 10, text: `Strength: desk down, each of the 4 small hinges holds ~${r1(deskHingeKg)} kg (desk + 30 kg leaning on it; a 50 mm butt hinge with 2 screws per leaf takes ~10+ in shear). Face screws in 18 mm plywood: no extra batten needed` },
    { ok: deskLockKg <= 25, text: `Strength: bed down, the folded desk hangs on its 2 turn buttons: ~${Math.round(deskLockKg)} kg each when the bed lands. The tray's stuff ends up on the fixed tray front, not on the desk. A positive lock, so nothing drops even if something is stored behind the desk` },
    ...(frameFirst ? [(() => {
      // a cross beam between two dividers, someone's weight (60 kg) in the middle of the span
      const span = bayW + t;
      const I = (stickT ** 4) / 12;
      const sigma = (((60 * g * span) / 4) * (stickT / 2)) / I / 100; // N/mm²
      return { ok: sigma <= 12, text: `Strength: base beams ${stickT * 10} × ${stickT * 10} between the dividers (${r1(span)} cm), 60 kg on the middle: ~${r1(sigma)} N/mm² (pine takes 30–40). ${stickT < 4 ? '30 × 30 works; 40 × 40 is better' : 'Fine'}` };
    })()] : []),
    { ok: perHinge <= 30, text: `Strength: while lifting, each hinge holds ~${Math.round(perHinge)} kg (a 100 mm heavy hinge takes ~40+)` },
    { ok: deskEdgeKg <= 8, text: `Opening the desk (Heli): ~${r1(deskKg)} kg desk + legs, at most ~${r1(deskEdgeKg)} kg at its front edge; turn the 2 buttons, pull the knob` },
  ];

  const sheetParts = parts.filter((p) => p.stock === 'ply18' && p.bom !== false);
  // Built IN PLACE (the storage room is already full and nothing big goes through its door), nothing into the walls:
  // small units in the living room, then the niche from the back to the front with every screw from the front / inside,
  // then the bed built lying in its own spot and tipped up.
  const doorW = num(params.doorWidth, 80);
  const doorH = num(params.doorHeight, 211);
  // frame-first: which build step each part belongs to (first match wins), in the order of frameSteps
  // which build step each part belongs to (first match wins), by step key (frameSteps below are in this order).
  // One job per step (Mark): frame, then what goes behind a panel, then the panel, then what goes on it.
  const frameKeys = ['top', 'posts', 'rails', 'enddiv', 'beams', 'dividers', 'basetop', 'reststrips', 'service', 'back', 'cleats', 'skins', 'lights', 'cover',
    'frame', 'strips', 'deskboard', 'panel', 'standup', 'hinges', 'bolts', 'legs', 'deskbox', 'deskpower', 'deskloop', 'desk', 'desklegs', 'screen', 'power', 'mattress'];
  const frameRules: [RegExp, string][] = [
    [/^(service-|screw-svc-)/, 'basetop'],
    [/^(splitter$|extension$|cable-ext-)/, 'service'],
    [/^(reading-light-|bed-outlet$|cable-light-|cable-cover-)/, 'lights'],
    [/^(niche-|side-rail-.*-light|side-cleat-|screw-(siderail|cleat|railtoe|niche)-)/, 'cleats'],
    [/^(bed-strip-|screw-bedstrip-)/, 'strips'],
    [/^(screw-boxside-|bed-desk-board|screw-deskboard-|box-ledge-)/, 'deskboard'],
    [/^(cable-cav-|screw-panel-|bed-plate|bed-head-panel|screw-plate-)/, 'panel'],
    [/^(desk-sockets|desk-light)/, 'deskpower'],
    [/^cable-desk-/, 'deskloop'],
    [/^(top|kallax-screw-\d+|kallax-bolt-\d+)$/, 'top'],
    [/^(spacer-|post-filler-|pillar-|screw-post-|screw-kallaxpost-|screw-pillar-)/, 'posts'],
    [/^(base-bottom|side-rail-(left|right)$|screw-rail-)/, 'rails'],
    [/^(base-end-|screw-enddiv-)/, 'enddiv'],
    [/^(base-.*-beam|beam-bracket-|screw-beamtoe-)/, 'beams'],
    [/^(base-divider-|base-guide-|screw-beam-|screw-guide-)/, 'dividers'],
    [/^base-top$/, 'basetop'],
    [/^(bed-rest-|screw-strip-)/, 'reststrips'],
    [/^(top-back-rail|screw-lath-)/, 'top'],
    [/^(bottom-back-rail|back-panel|screw-blath-|screw-back-)/, 'back'],
    [/^(side-(left|right)(-upper|-back|-front)?$|screw-skin-)/, 'skins'],
    [/^cover-/, 'cover'],
    [/^(bed-rail|bed-ledger|bed-end|bed-corner|screw-end-|slat-)/, 'frame'],
    [/^(hinge-|screw-hinge-)/, 'hinges'],
    [/^bed-(lock|handle)/, 'bolts'],
    [/^leg-/, 'legs'],
    [/^(tray-|box-top$|box-side-|screw-box-)/, 'deskbox'],
    [/^(desk-top|desk-hinge|screw-deskhinge-)/, 'desk'],
    [/^(desk-leg|desk-catch|desk-knob)/, 'desklegs'],
    [/^(monitor|vesa-mount)/, 'screen'],
    [/^(mattress|duvet|pillow|strap)/, 'mattress'],
  ];



  const stepOf = (p: DesignPart): number => {
    // a screw head goes in with its screw
    const id = p.tags?.includes('screw') ? p.id.replace(/-head$/, '') : p.id;
    if (frameFirst) {
      const rule = frameRules.find(([re]) => re.test(id));
      return rule ? frameKeys.indexOf(rule[1]) + 1 : p.step;
    }
    if (p.group === 'base') return 2;
    if (/^(monitor|vesa-mount)-/.test(id) || p.group === 'electric') return 10;
    if (p.group === 'desk') return 3;
    if (/^(spacer|side|side-bracket)-/.test(id)) return 4;
    if (/^(back-panel|top-back-rail|bottom-back-rail|back-lath)/.test(id)) return 5;
    if (/^(top|kallax-screw|kallax-bolt|cover|top-bracket)/.test(id) || /^bed-lock-.*-keeper$/.test(id)) return 6;
    if (/^(bed-rail|bed-end|bed-plate|bed-head-panel|slat|bed-corner)/.test(id)) return 7;
    if (p.group === 'legs' || /^hinge-/.test(id)) return 8;
    if (/^bed-(lock|handle)/.test(id)) return 9;
    if (/^(mattress|duvet|pillow|strap)/.test(id)) return 11;
    return p.step;
  };
  for (const p of parts) p.step = stepOf(p);
  // what has to fit through the door: the 2 units built in the living room and the biggest flat pieces
  const fits = (dims: number[]) => {
    const [, b, c] = [...dims].sort((x, y) => y - x);
    return c <= doorW - 2 && b <= doorH - 2; // carried edge-first, upright
  };
  const baseUnit = [HI + 2 * t, Bb + 2 * R, BD];
  const deskUnit = [boxIn + 2 * t, boxTop + t - boxBot, bzD + 3];
  const bigPieces = parts.filter((p) => p.cut && p.bom !== false).map((p) => ({ name: p.name, dims: p.cut as number[] }));
  const notFitting = [...(frameFirst ? [] : [{ name: 'base unit', dims: baseUnit }]), { name: 'desk unit', dims: deskUnit }, ...bigPieces].filter((x) => !fits(x.dims));
  checks.push({ ok: !notFitting.length, text: notFitting.length ? `Doesn't fit through the ${doorW} × ${doorH} door: ${notFitting.map((x) => x.name).join(', ')}` : `Everything fits through the ${doorW} × ${doorH} door: ${frameFirst ? 'every piece is loose (built in place)' : `the base unit (${baseUnit.map(r1).join(' × ')})`}, the desk unit (${deskUnit.map(r1).join(' × ')}), every panel; the bed is built in its own spot` });

  const panelSteps = [
    {
      title: 'Buy, cut, sand',
      text: [
        `Have the plywood cut at the shop from the cut list (${sheetParts.length} pieces of 18 mm + the thin ones). Timber: cut the spacers and laths yourself from the lengths.`,
        'Sand everything (120 → 180), round visible edges ~2 mm. Finish before assembly: 2 coats matt water-based lacquer or hardwax oil (not on glue faces).',
        "Every screw: pre-drill 3 mm (also into plywood edges, so they don't split) and countersink.",
      ],
    },
    {
      title: 'Living room: the base box',
      text: [
        `Bottom, 2 sides, ${bays - 1} dividers, back rail, top: glue + 4 × 40 screws through the faces into the edges, every ~15 cm. ${bays} open bays ${r1(bayW)} × ${r1(bayClear)}.`,
        `Bed rest strips (${r1(2 * R)} thick) glued + screwed (4 × 30) onto the top along the front, with gaps for the 2 hinges at the ends (2 cm wider than the hinge: room to line them up).`,
        `It's ${baseUnit.map(r1).join(' × ')} cm: carry it into the storage room.`,
      ],
    },
    {
      title: 'Living room: the desk unit',
      text: [
        `Desk box: 2 sides, tray front, box top (18 mm, glue + 4 × 40), tray bottom (${thin * 10} mm, glue + brad nails).`,
        'Desk on 4 small butt hinges (2 × 3.5 × 16 per leaf), folding legs on the desk, 2 turn buttons (4 × 30) on the box top front edge, knob on the desk.',
        `It's ${deskUnit.map(r1).join(' × ')} cm: it goes onto the bed later.`,
      ],
    },
    {
      title: 'Storage room: spacers, base, side panels',
      text: [
        `Right spacers into the Kallax side (5 × 50, within 3 cm of its edges: Kallax boards are hollow). Left spacers: a snug fit against the window wall with felt tape, NOT screwed into it.`,
        'Slide the base box in between the spacers, against the back wall.',
        `Side panels on the base sides. Screw them from inside the niche into the spacers (4 × 40, countersunk, every ~30 cm) + 2 angle brackets each down to the base top. Exactly ${r1(HI)} cm apart inside, check with the tape at the top too.`,
      ],
    },
    {
      title: 'Storage room: back frame + back panel',
      text: [
        `Laths (${lathT * 10} × ${lathW * 10}) on the inside back edges of the side panels (4 × 30) and on the base top, all reachable from the front.`,
        'Back panel in from the front, between the side panels, onto the laths: measure the diagonals equal, then glue + 3.5 × 25 screws every 10 cm. This squares the whole niche without touching the wall.',
      ],
    },
    {
      title: 'Storage room: top board + covers',
      text: [
        topOnShelf
          ? `Top board (${r1(W + ext)} long) onto the side panels and the Kallax top shelf, up against the shelf's lip. From a step ladder: screw down into the side panels and spacers (4 × 50).`
          : `Top board on top (${r1(H)} cm, flush with the Kallax top), screwed down into the side panels and spacers.`,
        ...(topOnShelf ? [`${2 * nxTop} long screws (5 × 80) through top board + shelf into the Kallax, every ~10 cm along its front and back edge strips (3 cm in: the only solid part of a Kallax board). Now the niche, the Kallax and its top shelves are one block.`] : []),
        'Top back lath under it, screwed up into the top board from below (holds the back panel at the top).',
        `Cover strips on the front (glue + brad nails). Drill the Ø 12 bolt holes into the side panels at ${r1(lockY)} cm + the strike plates.`,
      ],
    },
    {
      title: 'Storage room: the bed, lying in its spot',
      text: [
        `On the floor in front of the niche (that spot has to stay free for the bed anyway): the old bed's beams + slats, end boards over the beam ends (glue + 6 × 80 + an angle bracket in each corner).`,
        `Plate (${keepSlats ? `${t * 10} mm, under the slats` : 'inside the frame'}) onto the slats from below / the desk side, head panel at the head end.`,
        'Screw the desk unit onto the beams (4 × 50 through the box sides) and the screen mount through the plate into a slat.',
      ],
    },
    {
      title: 'Storage room: legs, tip it up, hinges',
      text: [
        `Legs on the beams' front edges at the foot end (per their instructions).`,
        'Two people: tip the bed up onto the base, frame front flush with the side panels. Prop it.',
        `2 heavy hinges in the strip gaps, from the front: fixed leaf on the base top, bed leaf on the head panel (6 × 4 × 16 each leaf). Swing it down and up slowly: top ${r1(topGap)} cm spare, sides ${r1(bp)} cm.`,
      ],
    },
    {
      title: 'Bolts + handle',
      text: [`2 slide bolts on the plate at ${r1(lockY)} cm, their bolts through the beams into the side panels; bar handle in the middle just below. Always bolted when the bed is up.`],
    },
    {
      title: 'Screen, sockets, lights',
      text: [
        `Screen on its VESA mount inside the desk box (bottom at ${r1(mBot)} cm). Not a desk clamp arm.`,
        'Reading lights on the side panels. Desk power strip on the right box side, LED strip under the box top.',
        'Everything plugs into one splitter in the right base bay (on the 1-socket extension from behind the Kallax). Desk lead: loop at the hinge line, over the base front edge. Test the swing with the cables in place.',
      ],
    },
    { title: 'Mattress + bedding', text: ['Mattress in, duvet + pillow on, 2 straps around the bed. Spare bedding in the base bays.'] },
  ];  const fT = (v: number) => `**${r1(v)} cm**`;
  const frameStepsByKey: [string, DesignStep][] = [
    ['top', { title: 'Top board on the Kallax', text: [
      '**Pre-drill** every screw; **nothing** into the walls',
      'On a **table** first: **back lath** under it (3 × 4 × 40)',
      'Onto the Kallax desk top, against the **lip**',
      `**3 long screws** over the end panel + **${2 * (nxTop - 1)}** along the edges`,
      '**Felt pads** at the wall end + back: it presses on the walls',
    ] }],
    ['posts', { title: 'The 4 posts', text: [
      '**Front posts** 40 × 40, **back posts** 40 × 30',
      'Kallax side: **6 screws** each into the Kallax',
      '(within **3 cm** of its front / back edge)',
      `Wall side: **${r1(wallGap)} cm** off the wall`,
      '**2 screws** down through the top board each',
      '**Pillar** beside each front post',
      'Kallax side: an **extra thin post** at the back',
      '**1 cm shim** under each, **plumb**, prop out',
    ] }],
    ['rails', { title: 'Base bottom + side rails', text: [
      '**Thin bottom** on the floor',
      '**Side rails** ★ inside the posts',
      '⚠️ **Exact**: the bed must land on strip + legs at once',
      `So: rail top = **real leg − ${r1(2 * R + sk)}** (mark it from a leg)`,
      '**2 screws** through the rail into each post',
    ] }],
    ['enddiv', { title: 'End dividers', text: [
      '**2 thick end dividers**, full height',
      'Against the **inside** of the side rails',
      '**3 screws** straight through into the rail',
    ] }],
    ['beams', { title: 'Cross beams', text: [
      '**Back beam** (thin), **hinge beam** ★, **front beam** ★',
      `Hinge beam centred ${fT(hingeBeamZ)} from the back`,
      'Between the end dividers, **from above**:',
      '**2 angled screws** at each end into the divider',
      `**Pencil line** ${fT(inner / 2 - (hingeX[1] - 5))} in from each end`,
      '= the **inner edge** of each hinge',
    ] }],
    ['dividers', { title: 'Middle dividers', text: [
      `**${bays - 1} dividers**: slide in under the beams`,
      '**Screw down** through each beam into them',
      `**Bays** ${fT(bayW)} wide`,
    ] }],
    ['basetop', { title: 'Base top (with the service flap)', text: [
      'On a **table** first, top upside down:',
      '**Cleat** at its right end (3 screws through the top)',
      '**Flap** on 2 small hinges on the cleat',
      'Then lay the top on the frame: **glue + brad nails**',
    ] }],
    ['reststrips', { title: 'Bed rest strips', text: [
      '**Copy the pencil lines** onto the base top',
      `**${hingeX.length + 1} strips** along the front, stop **2 cm** inside the lines`,
      '**2 screws** per strip, into the beams',
      '**Ø 15 holes**: back right corner + right hinge gap',
    ] }],
    ['service', { title: 'Service corner', text: [
      'Lift the **flap** at the back of the right bay',
      '**Extension** in from behind the Kallax',
      '**Splitter** on the floor behind the flap',
    ] }],
    ['back', { title: 'Back panel', text: [
      '**Bottom lath** on the base top (3 × 4 × 50 down)',
      '(the top lath came with the top board)',
      '**Back panel** in from the front',
      '**Diagonals** equal, then screw',
      'Screws every **10 cm**: posts + both laths',
    ] }],
    ['cleats', { title: 'Behind the side panels', text: [
      'All from the **inside**, before the skins',
      '**Back cleat** in front of the back panel',
      '**4 screws** straight through into the back post',
      'Window side: **rail** between cleat and post',
      'Kallax side: **niche** made on a table: 3 shelves + 6 mm back',
      'Outlet on its back first, then slide it in + screw like a shelf',
    ] }],
    ['skins', { title: 'Side panels', text: [
      '**Thin skins** on the inside',
      'Kallax side: **4 pieces** around the niche',
      `Exactly ${fT(HI)} apart`,
      '**Screws** into post, cleat, rail / board',
      'Every **~35 cm**, countersunk',
    ] }],
    ['lights', { title: 'Reading light + phone outlet', text: [
      'Kallax side only (your **left** in bed)',
      '**LED profile** under the niche middle shelf',
      'Cables: hole in the niche bottom, **down** behind the skin',
      'Out at the bottom back corner, under the **cover strip**',
      'Through the hole into the **service corner**',
    ] }],
    ['cover', { title: panelFront ? 'Front cover strips' : 'Cover strips + bolt holes', text: [
      '**Cover strips** on the front',
      'Over the posts + pillars: glue + brad nails',
    ] }],
    ['frame', { title: 'Bed frame upside down', state: 'flipped', text: [
      '**Old bed frame** in one piece',
      '**Upside down** on the floor in front',
      '**End boards** over the beam ends',
      '**2 screws** into each beam end',
      '**Corner bracket** in each corner',
      '🔩 **16 × 4 × 16** for the brackets',
    ] }],
    ['strips', { title: panelFront ? 'Bed front: strips' : 'Plate + head panel', state: 'flipped', text: panelFront ? [
      '**18 mm strips** across: head + foot only',
      '**Side strips** along the beams',
      '**Screws through the beams** into all of them',
      'The middle stays **empty**',
    ] : [
      '**Plate** onto the slats: it just lies there',
      '**6 screws** through each **beam** into it',
      '**Head panel** at the head end: glue',
    ] }],
    ['deskboard', { title: panelFront ? 'Desk board' : 'Desk box sides', state: 'flipped', text: panelFront ? [
      '**Bottom strip** (10 cm) + **top board**, beam to beam',
      'First on a table: T-nuts (screen) + **12 angle brackets**',
      '(3 under the box, 3 under its top, 3 per side: see the picture)',
      'Gap between them: the tray back closes it later',
      '**6 × 80 from outside**: beam → board',
    ] : ['**2 box sides** against the beams'] }],
    ['panel', { title: panelFront ? 'Bed front: cable + panel' : 'Head panel', state: 'flipped', text: panelFront ? [
      '**Desk strip cable** next to the right strip',
      'Out at the **head hole** + the **gap** between the desk boards',
      '**6 mm panel** above + below the box',
      '**Screws** into the strips every ~25 cm',
      'The slats keep the mattress **off the cable**',
    ] : ['**Head panel** at the head end: glue'] }],
    ['standup', { title: 'Stand it up', text: [
      '**Blanket** on the floor, **2 people** (~40 kg)',
      'Roll it onto its **long side**, head end toward the base',
      'Over onto **2 stools** (~25 cm): desk side **down**',
      'Lift the **foot end**, walk it up on the **head end**',
      'Upright: lift it onto the **base**, push back, **prop** it',
    ] }],
    ['hinges', { title: 'Hinges', text: [
      `**${r1(bp)} cm shims** both sides: bed centred`,
      '**Inner edge** on the pencil line',
      'Knuckle **tight in the corner**, **straight edge**',
      '**1 screw** per leaf, then **all 6**',
    ] }],
    ['bolts', { title: 'Bolts + handles', text: [
      `**2 slide bolts** on the cover strips at ${fT(lockY)}`,
      'Bolt slides over the beam into a **keeper**',
      '**2 handles** on the beam fronts, below',
      '**Always bolted** when the bed is up',
    ] }],
    ['legs', { title: 'Bed legs', text: [
      'Bed **up and bolted**: **step ladder**',
      '**2 legs** on the beam front edges, foot end',
      "Screws: per the **legs' instructions**",
      'First **swing down**: legs **unfold**',
      'Lands on **strip + legs** at once? **Felt pads** to fine-tune',
    ] }],
    ['deskbox', { title: 'Desk box', text: [
      '**On the floor**: sides, top, bottom, front: **screws straight in**',
      'Bed up: **tray back** on, desk cable through its hole',
      '**Box onto the 3 brackets** under it, slide it to the bed',
      'Screw the **3 per side** first, then **up** into the bottom',
      'Then **up** into the box top, from inside',
    ] }],
    ['deskpower', { title: 'Desk power', text: [
      '**Desk strip** on the right box side',
      '**LED strip** under the box top',
      'Strip cable into the cable already in place',
      'Its end hangs out at the **head hole**',
    ] }],
    ['deskloop', { title: 'Desk cable to the service corner', text: [
      'From the **head hole**: a **loop** over the hinge line',
      'Into the hole in the **right hinge gap**',
      'Under the base top to the **service corner**',
    ] }],
    ['desk', { title: 'Desk top', text: [
      '**4 small hinges** on the tray front face',
      'Knuckles **in one line**: straight edge',
      '**Desk top** on them, folded up',
      '**2 screws** per leaf (3.5 × 16)',
    ] }],
    ['desklegs', { title: 'Desk legs + locks', text: [
      'Desk **folded up**: its underside faces you',
      '**Folding legs** near the front corners',
      '**Knob** below them',
      '**2 turn buttons** on the box top: keep it **locked**',
      '(desk not level later? **felt pads** under its legs)',
    ] }],
    ['screen', { title: 'Screen', state: 'desk', text: [
      'Desk **open**',
      '**VESA mount**: M5 bolts into the T-nuts',
      `**Screen** on it, bottom at ${fT(mBot)}`,
      'Screen lead into the **desk strip**',
    ] }],
    ['power', { title: 'Power on + swing test', text: [
      '**Fit the plugs**, plug in at the service corner',
      'Desk **folded + locked**',
      '**Swing** the bed down and up slowly',
      'Nothing pinched? **Done**',
    ] }],
    ['mattress', { title: 'Mattress + bedding', state: 'bed', text: ['**Mattress** in, **duvet** + **pillow** on', '**2 straps** for when it goes up', 'Spare bedding in the **bays**'] }],
  ];
  const frameSteps: DesignStep[] = frameKeys.map((k) => {
    const st = frameStepsByKey.find(([key]) => key === k);
    if (!st) throw new Error(`build step "${k}" has no text`);
    return st[1];
  });

  const steps = frameFirst ? frameSteps : panelSteps;
  const stepNo = (key: string) => frameKeys.indexOf(key) + 1;
  // pencil lines: the hinges' inner edge, on the hinge beam, then copied onto the base top
  const marks: DesignMark[] = frameFirst
    ? hingeX.flatMap((hx) => {
        const x = hx - Math.sign(hx) * 5;
        const s = hx < 0 ? 'left' : 'right';
        return [
          { id: `mark-hinge-beam-${s}`, name: `Pencil line on the hinge beam (${s} hinge, inner edge)`, from: [x, Bb - sk + 0.02, hingeBeamZ - fbT / 2] as Vec3, to: [x, Bb - sk + 0.02, hingeBeamZ + fbT / 2] as Vec3, step: stepNo('beams'), steps: [stepNo('dividers'), stepNo('basetop'), stepNo('reststrips')] },
          { id: `mark-hinge-top-${s}`, name: `Pencil line on the base top (${s} hinge, inner edge)`, from: [x, Bb + 0.02, hingeBeamZ - fbT / 2 - 1] as Vec3, to: [x, Bb + 0.02, BD] as Vec3, step: stepNo('reststrips'), steps: [stepNo('hinges')] },
        ];
      })
    : [];


  // build pose: the old bed frame UPSIDE DOWN on the floor in front of the base (desk side up): the end boards go on, the
  // plate lies on the slats by itself and the beams' outsides are free for the screws (bed up, they're 1 cm from the skins)
  // ---------- fit margins (Mark, 22 Dec): nothing may depend on an exact cut (the gap shows as a neat edge, not a jagged
  // line). ----------
  const fit = num(params.fitPlay, 0.5);
  if (frameFirst) {
    const AX = { x: 0, y: 1, z: 2 } as const;
    const trim = (p: DesignPart, axes: ('x' | 'y' | 'z')[], anchor: 'mid' | 'low' | 'high' = 'mid', by = fit) => {
      if (p.geometry?.type !== 'box') return;
      // the margin goes into the ORDER line (cut); the drawn size follows from it (drawn.ts), the house copy is synced
      const size = (p.cut && p.orient ? p.orient.map((k) => p.cut![k]) : [...p.geometry.size]) as Vec3;
      const pos = [...p.position] as Vec3;
      for (const a of axes) {
        const i = AX[a];
        if (size[i] <= by * 2) continue;
        size[i] -= by;
        if (anchor === 'low') pos[i] -= by / 2; // keeps its low end (it stands there), the gap is at the top / far end
        if (anchor === 'high') pos[i] += by / 2; // keeps its high end (it hangs there), the gap is at the bottom
      }
      p.position = pos;
      if (p.cut && p.orient) {
        const o = cutOf(size, r1);
        p.cut = o.cut;
        p.orient = o.orient;
        p.geometry = { ...p.geometry, size: o.orient.map((k) => o.cut[k]) as Vec3 };
      } else p.geometry = { ...p.geometry, size };
      p.notes = `${p.notes ? p.notes + ' ' : ''}(${r1(by)} cm margin built in: it fits even if the cuts / the frame are a bit off.)`;
    };
    // Mark orders EVERYTHING pre-cut (sheets and battens) and only has a jigsaw: no piece may need trimming on the spot.
    // So every piece that fits between parts already built gets play: 0.5 cm in total across, 1 cm in height where the
    // floor comes in (posts hang from the top board with a shim at the floor, panels have the gap at the top).
    const fitH = num(params.fitPlayHeight, 1);
    const along = (p: DesignPart): 'x' | 'y' | 'z' => {
      const g = (p.geometry as { size: Vec3 }).size;
      return (['x', 'y', 'z'] as const)[g.indexOf(Math.max(...g))];
    };
    const face = (p: DesignPart): ('x' | 'y' | 'z')[] => {
      const g = (p.geometry as { size: Vec3 }).size;
      return (['x', 'y', 'z'] as const).filter((_, i) => i !== g.indexOf(Math.min(...g)));
    };
    for (const p of parts) {
      if (p.tags?.includes('screw') || p.bom === false || p.geometry?.type !== 'box') continue;
      const id = p.id;
      const st = stock.find((x) => x.id === p.stock);
      // the old bed frame is fixed: boards that fit it, 0.5 narrower (and the panels / desk boards 0.5 shorter)
      if (panelFront && /^(tray-bottom|tray-lip|box-top)$/.test(id)) continue; // part of the box made on the floor: no play
      if (/^(bed-plate|bed-strip-|bed-desk-board|tray-|box-top$|desk-top$)/.test(id)) {
        const g = (p.geometry as { size: Vec3 }).size;
        trim(p, ['x'], 'mid', id === 'desk-top' ? Math.max(0, fit - (boxIn - g[0])) : fit);
        if (/^(bed-plate|bed-desk-board)/.test(id)) trim(p, ['y'], id === 'bed-plate' ? 'low' : id === 'bed-plate-foot' ? 'high' : 'mid', fit);
        continue;
      }
      // posts / pillars / fillers: hang from the top board, 1 cm short, a shim (wedge / felt) under each at the floor
      if (/^(spacer-|pillar-|post-filler-)/.test(id)) { trim(p, ['y'], 'high', fitH); p.notes += ' Shim under it at the floor.'; continue; }
      // side skins + front cover strips stand on the base / floor: the gap is at the top, under the top board
      // the Kallax-side skin around the niche: the lower piece's top is the niche floor (exact), the upper piece has the gap
      if (beams && id === 'side-right') { trim(p, ['z'], 'mid', fit); continue; }
      if (/^side-(left|right)(-upper)?$/.test(id)) { trim(p, ['y'], 'low', fit); trim(p, ['z'], 'mid', fit); continue; }
      if (/^cover-(left|right)$/.test(id)) { trim(p, ['y'], 'low', fitH); trim(p, ['x'], 'mid', fit); continue; }
      // dividers slide in under the beams: lower, standing on the bottom
      if (/^base-(divider|end)-/.test(id)) { trim(p, ['y'], 'low', fit); continue; }
      // boards into the built frame: smaller across their face
      if (/^(back-panel|base-bottom|service-flap)$/.test(id)) { trim(p, face(p)); continue; }
      // battens and boards between two built parts: shorter along their length
      if ((st?.kind === 'timber' && /^(side-rail|top-back-rail|bottom-back-rail|side-cleat|service-cleat|base-.*-beam)/.test(id)) || /^(niche-(top|middle|bottom)|bed-rest-)/.test(id)) {
        trim(p, [along(p)]);
      }
    }
  }

  const flipped: Record<string, PartOverride> = {};
  if (frameFirst) {
    const re = /^(bed-rail|bed-ledger|bed-end|bed-corner|slat-|bed-plate|bed-head-panel|screw-end-|screw-plate-|bed-strip-|screw-boxside-|screw-bedstrip-|screw-panel-|cable-cav-|bed-desk-board|screw-deskboard-|box-ledge-)/;
    const ps = parts.filter((p) => re.test(p.id));
    const turned = ps.map((p) => {
      const pose = rotX({ position: p.position, rotation: p.rotation }, P, 270);
      const g = p.geometry;
      const sz: Vec3 = g?.type === 'box' ? g.size : g?.type === 'cylinder' ? [2 * g.radius, g.height, 2 * g.radius] : [0, 0, 0];
      // a part standing along y / z swaps them when turned a quarter (screws: their own axis)
      const yz = p.tags?.includes('screw') ? 0 : Math.abs(Math.round(Math.sin(((p.rotation[0] + 270) % 180) * DEG))) ? [sz[2], sz[1]] : [sz[1], sz[2]];
      return { p, pose, h: yz ? yz[0] : 0, d: yz ? yz[1] : 0 };
    });
    const frame = turned.filter((x) => /^(bed-rail|bed-end)/.test(x.p.id));
    const y0 = Math.min(...frame.map((x) => x.pose.position[1] - x.h / 2));
    const z0 = Math.min(...frame.map((x) => x.pose.position[2] - x.d / 2));
    const dy = -y0;
    const dz = BD + 3 - z0;
    for (const { p, pose } of turned) flipped[p.id] = { position: [pose.position[0], pose.position[1] + dy, pose.position[2] + dz], rotation: pose.rotation };
  }

  return {
    parts,
    marks,
    buildStates: frameFirst ? [{ id: 'flipped', name: 'Bed frame upside down on the floor (building)', parts: flipped }] : [],
    states: [
      { id: 'folded', name: 'Bed up, desk folded', parts: {} },
      { id: 'desk', name: 'Desk down', parts: deskState },
      { id: 'bed', name: 'Bed down', parts: bedState },
    ],
    interactions: [
      ...['bed-plate', 'mattress', 'duvet', 'pillow', 'bed-rail-left', 'bed-rail-right'].map((part) => ({ part, action: 'cycleStates' as const, states: ['folded', 'bed'] })),
      { part: 'desk-top', action: 'cycleStates' as const, states: ['folded', 'desk'] },
    ],
    groups: [
      { id: 'base', name: 'Storage base + bed rest strip', explode: [0, -25, 30] },
      { id: 'housing', name: 'Housing (side panels, spacers, top)', explode: [0, 20, -30] },
      { id: 'bed', name: 'Bed box + hinges', explode: [0, 10, 40] },
      { id: 'legs', name: 'Bed legs', explode: [0, 0, 70] },
      { id: 'desk', name: 'Desk + desk box + screen', explode: [0, 0, 100] },
      { id: 'electric', name: 'Sockets + lights', explode: [0, 10, 60] },
    ],
    stock,
    steps,
    checks,
    extras: frameFirst ? [
      { name: 'Wood screws 4 × 16 mm', qty: `${parts.filter((p) => p.stock === 'angle-bracket').length * 4 + 16}`, note: 'angle brackets (4 each), bolts, strike plates' },
      { name: 'Wood screws 3.5 × 16 mm', qty: '~10', note: 'sockets, lights' },
      { name: 'Brad nails 25 mm', qty: '1 box', note: 'thin skins, base top, cover strips' },
      { name: 'Wood glue (D3)', qty: '500 ml' },
      { name: 'Matt water-based lacquer or hardwax oil', qty: '1 L', note: '2 coats' },
      { name: 'Sandpaper 120 / 180', qty: '5 sheets each' },
      { name: 'Cable clips (nail-in, white)', qty: '~30', note: 'desk + light cables along their routes' },
      { name: 'M5 T-nuts + M5 × 25 bolts + washers', qty: '4 each', note: 'VESA mount into the desk board (T-nuts in its back before it goes in)' },
      { name: 'Rewireable plugs (Home Center)', qty: '3', note: 'desk strip, reading light, phone outlet: cut the moulded plug off, thread the cable, fit these' },
      { name: 'Felt pads Ø 4 cm', qty: '8', note: 'under the legs + where the bed rests on the base' },
    ] : [
      { name: 'Wood screws 4 × 40 mm', qty: '~200 (1 box)', note: 'all plywood joints' },
      { name: 'Wood screws 4 × 16 mm', qty: '~60', note: 'angle brackets, handle, knob' },
      { name: 'Wood screws 4 × 25 mm', qty: '12', note: 'bed leaves of the 2 hinges (head panel + plate)' },
      { name: 'Wood screws 5 × 50 mm', qty: '12', note: 'fixed leaves of the 2 hinges (through the base top into the hinge beam)' },
      ...(backPanel ? [{ name: 'Screws 3.5 × 25 mm', qty: '~60', note: 'back panel onto the lath frame' }, { name: 'Wood screws 4 × 30 mm', qty: '~30', note: 'laths onto the side panels, head panel' }] : []),
      { name: 'Felt tape', qty: '1 roll', note: 'left spacers against the wall (nothing screwed into it)' },
      { name: 'Screws 5 × 50 mm', qty: '6', note: 'right spacers into the Kallax side (near its shelves)' },
      { name: 'Wood glue (D3)', qty: '500 ml' },
      { name: 'Matt water-based lacquer or hardwax oil', qty: '1 L', note: '2 coats' },
      { name: 'Sandpaper 120 / 180', qty: '5 sheets each' },
      { name: 'Wood screws 4 × 30 mm', qty: '8', note: 'bed bolt keepers (stronger than 16 mm)' },
      { name: 'Felt pads Ø 4 cm', qty: '8', note: 'under the legs + where the bed rests on the base' },
    ],
  };
};
