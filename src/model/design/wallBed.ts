import type { PartOverride, Vec3 } from '../schema';
import type { Design, DesignCheck, DesignGenerator, DesignPart, Stock } from './types';
import { partWeight } from './bom';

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
 * `bed`: the bed swung down about the hinge pins (front box top back edge) onto the front box + legs, folded desk underneath.
 *
 * Across the space (wall → Kallax): cover strip + spacer | side panel | play | bed box | play | side panel | spacer + cover strip.
 */
export const wallBed: DesignGenerator = (params) => {
  const W = num(params.spaceWidth, 118);
  const D = num(params.spaceDepth, 39);
  const H = num(params.spaceHeight, 227.2);
  const t = num(params.board, 1.8);
  const mw = num(params.mattressWidth, 90);
  const ml = num(params.mattressLength, 190);
  const mt = num(params.mattressThickness, 14);
  const mp = num(params.mattressPlay, 0.5);
  const lp = num(params.lengthPlay, 0.25);
  const bp = num(params.bedPlay, 1);
  const bh = num(params.bedHeight, 10);
  const B = num(params.baseHeight, 30);
  const bays = Math.max(1, Math.round(num(params.baseBays, 3)));
  const rail = num(params.hingeRail, 6);
  const R = num(params.hingeKnuckle, 0.9); // the big hinges' knuckle radius
  const deskH = num(params.deskHeight, 75);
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
  const legMaterial = String(params.legMaterial ?? 'wood-oak-light');

  // ---- derived sizes ----
  const BW = mw + 2 * mp + 2 * t; // bed box outer width
  const BL = ml + 2 * lp + 2 * t; // bed box outer length
  const rh = bh - t; // rail height above the plate
  const HI = BW + 2 * bp; // housing inside width
  const sideX = HI / 2 + t / 2;
  const gap = W / 2 - (HI / 2 + t); // side panel → wall / Kallax
  const sideD = fillers ? D - t : D;
  // the top board lies ON the Kallax top shelf (side panels up to the shelf's top) and runs on over the Kallax to the
  // lip at the end of that shelf: long screws through board + shelf into the Kallax tie the bed into the Kallax block
  const topOnShelf = params.topOnShelf !== false;
  const ext = topOnShelf ? num(params.topOverKallax, 56.2) : 0;
  const shelfT = num(params.kallaxShelf, 3.2);
  const kallaxTop = num(params.kallaxTopBoard, 4.25);
  const sideH = topOnShelf ? H : H - t;
  const topY = sideH; // top board underside
  // Base in two boxes: the back box (Kallax depth, the bed stands on it when up) and the front box under the desk box
  // (the bed lies on it when down). The hinge pins sit at the front box's back top edge; their fat knuckles fit in a
  // slot (2R) between the boxes, so the back box is R lower and the bed stands R lower when up.
  const P: [number, number] = [B - R, D + R]; // bed hinge line (y, z)
  const yb = B - R; // bed bottom when up = back box top
  const Bb = yb; // back box height
  const fz0 = D + 2 * R; // front box: from the slot...
  const fz1 = D + boxD; // ...to the front of the desk box
  const fd = fz1 - fz0;
  const yq = deskH - dt; // desk hinge height (desk underside when down)
  const zq = D + boxD; // desk hinge: front of the desk box
  const Q: [number, number] = [yq, zq];
  const boxBot = yq - tray - t;
  const boxTop = yq + dd + 0.5; // underside of the box top: the folded desk swings up just under it
  const dw = BW - 2 * t - 0.4;
  const legH = yq;
  const swing = Math.hypot(BL, bh + R); // furthest point of the bed box from the hinge
  const legFold = 3; // folded desk legs stick out this much

  const stock: Stock[] = [
    { id: 'ply18', density: 0.68,  name: `${t * 10} mm birch plywood`, kind: 'sheet', sheet, thickness: t, spec: `birch plywood ${t * 10} mm, ${sheet[0]} × ${sheet[1]} cm sheets (good face one side at least)` },
    { id: 'pine-spacer', density: 0.5,  name: `Planed pine ${spacerT * 10} × ${r1(gap) * 10} mm`, kind: 'timber', length: timberLength, thickness: spacerT, spec: `planed pine 45 × 95 mm (2×4), ripped to ${r1(gap) * 10} mm wide` },
    { id: 'hinge-heavy', weight: 0.45,  name: 'Heavy butt hinge 100 × 100 × 3 mm, steel', kind: 'hardware', spec: 'heavy-duty steel/stainless butt hinge 100 mm, 3 mm thick leaves, ball bearing if possible' },
    { id: 'piano-hinge', weight: 0.5,  name: `Piano hinge ${Math.round(dw)} cm (cut to length)`, kind: 'hardware', spec: 'continuous (piano) hinge, 32 mm open width, 1–1.5 mm steel; buy 100 cm and cut' },
    { id: 'leg-bracket', weight: 0.25,  name: 'Folding leg bracket, self-locking (bed leg)', kind: 'hardware', spec: 'self-locking folding table leg bracket for 45 × 45 mm legs, one per leg' },
    { id: 'bed-leg', weight: 0.4,  name: `Wooden leg ${B} cm, 4.5 × 4.5 cm`, kind: 'hardware', spec: `square solid wood furniture leg 45 × 45 mm, ${B * 10} mm long (or cut from a 45 × 45 batten)` },
    { id: 'desk-legs', weight: 2.4,  name: `Folding table legs ${Math.round(legH)} cm (pair, locking brackets)`, kind: 'hardware', spec: `pair of folding table legs with self-locking brackets, ~${Math.round(legH)} cm incl. bracket (cut if longer), white` },
    { id: 'barrel-bolt', weight: 0.12, name: 'Barrel bolt 10 cm with keeper (bed lock)', kind: 'hardware', spec: 'surface barrel bolt ~100 mm, straight keeper, steel or brass' },
    { id: 'turn-button', weight: 0.03,  name: 'Turn button / cupboard turnbuckle', kind: 'hardware', spec: 'turn button 50–60 mm with one screw, brass or wood' },
    { id: 'strap', weight: 0.15,  name: 'Mattress strap 2 m with buckle', kind: 'hardware', spec: '25 mm webbing strap with cam buckle, ~2 m' },
    { id: 'angle-bracket', weight: 0.05,  name: 'Angle bracket 40 × 40 mm', kind: 'hardware', spec: 'steel angle bracket 40 × 40 × 2 mm, 2 holes per side' },
    { id: 'long-screw', weight: 0.012, name: 'Wood screw 5 × 80 mm (top board → Kallax)', kind: 'hardware', spec: `5 × 80 mm wood screws, countersunk (through ${t} board + ${shelfT} shelf, ~3 cm into the Kallax top)` },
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
    const cut = s.kind === 'sheet' || s.kind === 'timber' ? ([...size].sort((a, b) => b - a).map(r1) as [number, number, number]) : undefined;
    const material = s.kind === 'sheet' ? ply : s.kind === 'timber' ? pine : undefined;
    const p: DesignPart = {
      id, name, group, stock: stockId, step, cut, tags: [group], section: group,
      geometry: isBox(size) ? { type: 'box', size, radius: s.kind === 'sheet' ? 0.2 : undefined } : undefined,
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
  const onBed = (p: DesignPart) => {
    bedState[p.id] = rotX({ position: p.position, rotation: p.rotation }, P, 90);
    return p;
  };

  // ---------- 1. storage base: back box + front box (between / in line with the side panels, open bays to the front) ----------
  const bayW = (HI - (bays - 1) * t) / bays;
  const bayClear = Bb - 2 * t - rail;
  const divX = (i: number) => -HI / 2 + i * (bayW + t) - t / 2;
  box('base-bottom', 'Back box bottom', 'base', 'ply18', 2, [HI, t, D], [0, t / 2, D / 2], { notes: 'Stands on the floor; scribe the back edge if the wall has a skirting board.' });
  box('base-top', 'Back box top (the bed stands on it when up)', 'base', 'ply18', 2, [HI, t, D], [0, Bb - t / 2, D / 2], {
    notes: `${r1(R)} cm lower than the front box top: the hinge knuckles need it. Glue + screw down into the dividers and both rails. Two felt pads where the bed lands.`,
  });
  box('base-front-rail', 'Back box front rail', 'base', 'ply18', 2, [HI, rail, t], [0, Bb - t - rail / 2, D - t / 2], {
    notes: 'Screwed to the front box through the 4 spacer blocks. Glue + 3 screws into every divider and side panel.',
  });
  box('base-back-rail', 'Back box back rail', 'base', 'ply18', 2, [HI, rail, t], [0, Bb - t - rail / 2, t / 2], { notes: 'Keeps the box square; screw it to the wall too.' });
  for (let i = 1; i < bays; i++) {
    box(`base-divider-${i}`, `Back box divider ${i}`, 'base', 'ply18', 2, [t, Bb - 2 * t, D - 2 * t], [divX(i), Bb / 2, D / 2], { notes: `Bays ${r1(bayW)} wide × ${r1(bayClear)} high, open right through the front box (spare bedding).` });
  }
  // front box: the bed's head end lies on its top when down (not only on the hinges)
  const fzm = (fz0 + fz1) / 2;
  box('front-top', 'Front box top (the bed lies on it when down)', 'front', 'ply18', 2, [HI + 2 * t, t, fd], [0, B - t / 2, fzm], {
    notes: `The bed plate rests on it over ${r1(fd)} cm. Mortise the hinges' bed leaves 3 mm into its back edge so the plate lies flat. Felt pads at the front.`,
  });
  for (const side of [-1, 1]) {
    box(`front-side-${side < 0 ? 'left' : 'right'}`, `Front box side ${side < 0 ? 'left' : 'right'}`, 'front', 'ply18', 2, [t, B - t, fd], [side * sideX, (B - t) / 2, fzm], {
      notes: 'In line with the side panel behind it.',
    });
  }
  box('front-bottom', 'Front box bottom', 'front', 'ply18', 2, [HI, t, fd], [0, t / 2, fzm]);
  box('front-back-rail', 'Front box back rail (the hinges screw onto it)', 'front', 'ply18', 2, [HI, rail, t], [0, B - t - rail / 2, fz0 + t / 2], {
    notes: "The heavy hinges' fixed leaves go on its back face (towards the wall). Glue + 3 screws into every divider and side.",
  });
  box('front-front-rail', 'Front box front rail', 'front', 'ply18', 2, [HI, rail, t], [0, B - t - rail / 2, fz1 - t / 2]);
  for (let i = 1; i < bays; i++) {
    box(`front-divider-${i}`, `Front box divider ${i}`, 'front', 'ply18', 2, [t, B - 2 * t, fd - 2 * t], [divX(i), B / 2, fzm], { notes: 'In line with the back box divider.' });
  }
  // spacer blocks in the hinge slot, between the two rails (below the knuckles)
  const blockY0 = B - t - rail;
  const blockY1 = Bb - t;
  for (const [i, x] of [-HI / 2 + 6, -18, 18, HI / 2 - 6].entries()) {
    box(`slot-block-${i + 1}`, 'Spacer block in the hinge slot', 'front', 'ply18', 2, [8, blockY1 - blockY0, 2 * R], [x, (blockY0 + blockY1) / 2, D + R], {
      notes: `${r1(2 * R)} cm thick (= the knuckle Ø): the two boxes screw together through it (4 × 50 mm).`,
    });
  }

  // ---------- 2. housing: side panels, top, spacers to the wall / Kallax, cover strips ----------
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    const where = side < 0 ? 'window wall' : 'Kallax';
    box(`side-${s}`, `Side panel ${s} (${where} side)`, 'housing', 'ply18', 3, [t, sideH, sideD], [side * sideX, sideH / 2, sideD / 2], {
      notes: `Exactly ${r1(bp)} cm play to the bed box. The base screws to it from the inside.`,
    });
    for (const [k, z] of [['back', spacerT / 2], ['front', sideD - spacerT / 2]] as const) {
      box(`spacer-${s}-${k}`, `Spacer ${s} ${k} (side panel → ${where})`, 'housing', 'pine-spacer', 3, [gap, sideH, spacerT], [side * (HI / 2 + t + gap / 2), sideH / 2, z], {
        notes: side < 0
          ? 'Screwed to the wall with plugs (3 screws). Notch it where the window frame / sill sticks out.'
          : 'Screwed into the Kallax end panel (5 × 50, 3 per Kallax) and into the side panel. Kallax boards are hollow inside: screw only within ~3 cm of their edges (front, back, top, bottom of each Kallax).',
      });
    }
    if (fillers) {
      box(`cover-${s}`, `Front cover strip ${s}`, 'housing', 'ply18', 3, [gap + t, sideH, t], [side * (HI / 2 + (gap + t) / 2), sideH / 2, D - t / 2], {
        notes: 'Covers the spacer and the side panel edge, flush with the base front and the Kallax front. Glue + brad nails or screws from behind.',
      });
    }
  }
  box('top', topOnShelf ? `Top board (${r1(W + ext)} long: wall → over the Kallax top shelf)` : 'Top board (flush with the Kallax top shelf)', 'housing', 'ply18', 3, [W + ext, t, D], [ext / 2, topY + t / 2, D / 2], {
    notes: topOnShelf
      ? `Lies on the side panels and, for ${r1(ext)} cm, on the Kallax top shelf (up to its lip). Underside ${r1(topY)} cm: the bed swings up to ${r1(yb + swing)} cm. 6 long screws into the Kallax tie it all together.`
      : `Wall to Kallax. Its underside is ${r1(sideH)} cm from the floor: the bed swings up to ${r1(yb + swing)} cm.`,
  });
  if (topOnShelf) {
    // through the board + shelf into the Kallax: only where Kallax boards are solid (edges): above its end panel and along the front/back edges
    const xs = [W / 2 + 2.1, W / 2 + ext / 2, W / 2 + ext - 4];
    let n = 0;
    for (const x of xs) {
      for (const z of [3, D - 3]) {
        n++;
        knuckle(`kallax-screw-${n}`, 'Long screw, top board → Kallax', 'housing', 'long-screw', 3, 8, 0.45, [x, topY + t - 4, z], {
          rotation: [0, 0, 0], tags: ['housing', 'hardware'], color: '#7d7f83',
          notes: `Through the top board (${t}) + Kallax shelf (${shelfT}) into the Kallax top (${kallaxTop}). Pre-drill 3 mm, ${n <= 2 ? 'above the Kallax end panel' : '3 cm from the edge (Kallax boards are hollow in the middle)'}.`,
        });
      }
    }
  }
  for (const side of [-1, 1]) {
    box(`top-bracket-${side < 0 ? 'left' : 'right'}`, 'Angle bracket, top board → wall', 'housing', 'angle-bracket', 3, [4, 4, 4], [side * 30, topY - 2, 2], {
      geometry: { type: 'box', size: [4, 4, 0.3] }, position: [side * 30, topY - 2, 0.15], color: '#7d7f83', material: undefined,
    });
  }
  // bed lock: a barrel bolt at each top corner of the bed front, shooting sideways onto a keeper on the cover strip
  const lockY = Math.min(num(params.lockHeight, 180), yb + BL - 8);
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    const bodyX = side * (BW / 2 - 5);
    const bolt = box(`bed-lock-${s}`, `Bed lock ${s} (barrel bolt at the top)`, 'bed', 'barrel-bolt', 8, [8, 2.4, 1], [bodyX, lockY, D + 0.5], {
      color: '#b08d57', material: undefined, with: [`bed-lock-${s}-pin`, `bed-lock-${s}-keeper`],
      notes: `Slid into the keeper on the cover strip whenever the bed is up (${r1(lockY)} cm high, Heli reaches it): the bed can never fall forward by itself. Keeper with 4 × 30 mm screws (the screws are the weak spot, not the bolt).`,
    });
    onBed(bolt);
    // the bolt itself: shot across the 1 cm gap when locked, pulled back when the bed is down
    const pinLocked: Pose = { position: [side * (BW / 2 + 0.5), lockY, D + 0.5], rotation: [0, 0, 90] };
    const pin = knuckle(`bed-lock-${s}-pin`, `Bed lock ${s}, bolt`, 'bed', 'barrel-bolt', 8, 5, 0.45, pinLocked.position, { color: '#b08d57', bom: false });
    bedState[pin.id] = rotX({ position: [pinLocked.position[0] - side * 3.5, lockY, D + 0.5], rotation: pinLocked.rotation }, P, 90);
    box(`bed-lock-${s}-keeper`, `Bed lock ${s}, keeper`, 'housing', 'barrel-bolt', 8, [2, 2.8, 1.2], [side * (HI / 2 + 2.2), lockY, D + 0.6], { color: '#b08d57', material: undefined, bom: false });
  }

  // ---------- 4. bed box (home pose = up) ----------
  const bedY = yb + BL / 2;
  onBed(box('bed-plate', 'Bed plate (mattress lies on it; the underside is the finished front)', 'bed', 'ply18', 4, [BW, BL, t], [0, bedY, D - t / 2], {
    notes: 'One piece. Drill ~20 holes Ø 3 cm in the middle area so the mattress can breathe. Best face out (it is the front when the bed is up).',
  }));
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    onBed(box(`bed-rail-${s}`, `Bed side rail ${s}`, 'bed', 'ply18', 4, [t, BL, rh], [side * (BW / 2 - t / 2), bedY, D - t - rh / 2], {
      notes: 'On the plate edge: glue + screws through the plate every 15 cm.',
    }));
  }
  onBed(box('bed-end-head', 'Bed head end (bottom when up)', 'bed', 'ply18', 4, [BW - 2 * t, t, rh], [0, yb + t / 2, D - t - rh / 2], { notes: 'Between the rails. Stands on the back box top when the bed is up.' }));
  onBed(box('bed-end-foot', 'Bed foot end (top when up)', 'bed', 'ply18', 4, [BW - 2 * t, t, rh], [0, yb + BL - t / 2, D - t - rh / 2], { notes: 'Between the rails.' }));
  for (const [i, [cx, cy]] of [[-1, 0], [1, 0], [-1, 1], [1, 1]].entries()) {
    onBed(box(`bed-corner-${i + 1}`, 'Corner bracket inside the bed box', 'bed', 'angle-bracket', 4, [4, 4, 4], [cx * (BW / 2 - t - 2), cy ? yb + BL - t - 2 : yb + t + 2, D - t - 2], {
      geometry: { type: 'box', size: [0.3, 4, 4] }, position: [cx * (BW / 2 - t - 0.15), cy ? yb + BL - t - 2 : yb + t + 2, D - t - 2], color: '#7d7f83', material: undefined,
    }));
  }
  // the three heavy hinges: pin at the front box's back top edge, knuckle in the slot between the boxes.
  // Fixed leaf on the front box back rail (hanging down), bed leaf on the plate front (up when the bed is up).
  for (const [i, x] of [-BW / 2 + 12, 0, BW / 2 - 12].entries()) {
    knuckle(`hinge-${i + 1}`, `Heavy hinge ${i + 1} (bed ↔ front box)`, 'bed', 'hinge-heavy', 8, 10, R, [x, P[0], P[1]], {
      notes: `Knuckle Ø ${r1(2 * R)} in the slot, its top flush with the front box top. 6 screws 4 × 16 mm per leaf (pre-drill).`,
      with: [`hinge-${i + 1}-base-leaf`, `hinge-${i + 1}-bed-leaf`],
    });
    box(`hinge-${i + 1}-base-leaf`, `Heavy hinge ${i + 1}, fixed leaf`, 'bed', 'hinge-heavy', 8, [10, 4.6, 0.3], [x, P[0] - 2.6, fz0 - 0.15], { color: '#9a9ca0', material: undefined, bom: false });
    onBed(box(`hinge-${i + 1}-bed-leaf`, `Heavy hinge ${i + 1}, bed leaf`, 'bed', 'hinge-heavy', 8, [10, 4.6, 0.3], [x, P[0] + 2.6, D + 0.15], { color: '#9a9ca0', material: undefined, bom: false }));
  }

  // ---------- 7. bed legs: on self-locking folding brackets. Bed up: unlocked, they hang down along the plate (towards
  // the head). Bed coming down: they swing to vertical and the brackets click locked. ----------
  const legAt = [BL - t - 2.25 - 0.5, ...(midLegs ? [midAt] : [])];
  const legX = BW / 2 - t - 2.25 - 1;
  legAt.forEach((a, i) => {
    const which = i === 0 ? 'foot' : 'mid';
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'l' : 'r';
      const x = side * legX;
      const pivotY = yb + a + 2.25; // the bracket's pivot (up pose): on the plate, foot side of the leg
      const leg = box(`leg-${which}-${s}`, `Bed leg ${which} ${s === 'l' ? 'left' : 'right'}`, 'legs', 'bed-leg', 7, [4.5, B - 0.6, 4.5], [x, pivotY - (B - 0.6) / 2, D + 0.6 + 2.25], {
        material: legMaterial, notes: 'Felt pad under it. Hangs down along the plate when the bed is up, locks straight when it is down.',
      });
      bedState[leg.id] = { position: [x, (B - 0.6) / 2, P[1] + a] };
      const br = box(`leg-bracket-${which}-${s}`, `Leg bracket ${which} ${s === 'l' ? 'left' : 'right'}`, 'legs', 'leg-bracket', 7, [6, 6, 0.6], [x, yb + a, D + 0.3], {
        color: '#9a9ca0', material: undefined, notes: 'Screwed to the plate (4 × 16 mm). Press its lever to fold the leg before lifting the bed.',
      });
      bedState[br.id] = { position: [x, B - 0.3, P[1] + a], rotation: [90, 0, 0] };
    }
  });

  // ---------- 5. desk box on the bed's underside ----------
  const boxH = boxTop + t - boxBot;
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'left' : 'right';
    onBed(box(`box-side-${s}`, `Desk box side ${s}`, 'desk', 'ply18', 5, [t, boxH, boxD], [side * (BW / 2 - t / 2), boxBot + boxH / 2, D + boxD / 2], {
      notes: 'Flush with the bed rail. Screwed from the mattress side through the plate (hidden under the mattress).',
    }));
  }
  onBed(box('tray-bottom', 'Tray bottom (drop-in for keyboard, mouse, laptop)', 'desk', 'ply18', 5, [BW - 2 * t, t, boxD - t], [0, boxBot + t / 2, D + (boxD - t) / 2], {
    notes: 'Drill a Ø 6 cm cable hole at one end.',
  }));
  onBed(box('tray-lip', 'Tray front (the desk hinges on its top edge)', 'desk', 'ply18', 5, [BW - 2 * t, yq - boxBot, t], [0, (boxBot + yq) / 2, D + boxD - t / 2], {
    notes: `Top edge exactly at ${r1(yq)} cm when the bed is up: the desk top lands at ${deskH} cm.`,
  }));
  onBed(box('box-top', 'Desk box top', 'desk', 'ply18', 5, [BW - 2 * t, t, boxD], [0, boxTop + t / 2, D + boxD / 2]));
  onBed(knuckle('desk-hinge', 'Desk piano hinge', 'desk', 'piano-hinge', 6, dw, 0.4, [0, yq, zq + 0.4], { notes: 'Screws 3.5 × 16 mm every ~8 cm on both leaves.' }));
  for (const side of [-1, 1]) {
    onBed(box(`desk-catch-${side < 0 ? 'left' : 'right'}`, 'Desk catch (turn button on the box top)', 'desk', 'turn-button', 6, [1.6, 5, 0.8], [side * 30, boxTop + 0.6, zq + 0.4], {
      color: '#b08d57', material: undefined, notes: 'Turned down over the folded desk: holds it up. Turn it flat to open the desk.',
    }));
    deskState[`desk-catch-${side < 0 ? 'left' : 'right'}`] = { rotation: [0, 0, 90] };
  }

  // ---------- 6. desk: home = folded up, `desk` = down on its legs ----------
  const desk = box('desk-top', 'Desk top', 'desk', 'ply18', 6, [dw, dd, dt], [0, yq + dd / 2, zq - dt / 2], {
    notes: 'Fits between the box sides with 2 mm play. Round the front edge well (forearms).',
  });
  deskState[desk.id] = rotX(desk, Q, 90);
  bedState[desk.id] = rotX(desk, P, 90);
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
      rotation: home.rotation, color: '#ecebe7', material: undefined, bom: side < 0, notes: 'Folds flat under the desk; the bracket locks it straight.',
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
  const mz = D - t - mt / 2;
  onBed(box('mattress', `Mattress ${mw} × ${ml} (we have it)`, 'bed', 'mattress', 9, [mw, ml, mt], [0, yb + t + lp + ml / 2, mz], {
    color: '#eeece6', material: undefined, notes: `Sinks ${r1(rh)} cm into the box, sticks out ${r1(mt - rh)} cm.`,
  }));
  const surf = D - t - mt;
  onBed(box('duvet', 'Duvet, folded (stays on the bed)', 'bed', 'bedding', 9, [mw - 6, ml - 48, 6], [0, yb + t + 44 + (ml - 48) / 2, surf - 3], { color: '#dfe6ee', material: undefined }));
  onBed(box('pillow', 'Pillow (stays on the bed)', 'bed', 'bedding', 9, [55, 36, 11], [0, yb + t + 22, surf - 5.5], { color: '#f4f2ec', material: undefined, geometry: { type: 'box', size: [55, 36, 11], radius: 4 } }));
  for (const [i, y] of [yb + 75, yb + BL - 35].entries()) {
    const strap = onBed(box(`strap-${i + 1}`, `Mattress strap ${i + 1}`, 'bed', 'strap', 9, [BW + 0.4, 4, 0.4], [0, y, surf - 6.2], { color: '#3f4651', material: undefined, notes: 'Around the bed box: holds mattress + bedding when the bed is up.' }));
    // undone when the bed is down
    bedState[strap.id] = { ...bedState[strap.id], visible: false };
  }

  // ---------- checks ----------
  const topGap = sideH - (yb + swing);
  const floorGap = B - boxD - legFold;
  const midLegBottom = yb + midAt + 2.25 - (B - 0.6);
  const beddingGap = surf - 12;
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
  // swinging down, the desk box (+ folded desk legs) must pass in front of the front box: sweep its outline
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
  const lockSpans: [number, number][] = [[boxBot, boxTop + t], ...legAt.flatMap((a) => [[yb + a + 2.25 - (B - 0.6), yb + a + 3] as [number, number]])];
  const lockClear = lockSpans.every(([lo, hi]) => lockY + 1.2 < lo || lockY - 1.2 > hi);
  const checks: DesignCheck[] = [
    { ok: topGap >= 0.8, text: `Bed swings up to ${r1(yb + swing)} cm, the top board is at ${r1(sideH)}: ${r1(topGap)} cm to spare${topGap < 0.8 ? ' (too tight!)' : ''}` },
    { ok: true, text: topOnShelf ? `Tied to the Kallax at the side (spacers into its end panel) and on top (top board ${r1(ext)} cm over the Kallax top shelf, 6 long screws into the Kallax)` : 'Tied to the Kallax at the side only (spacers into its end panel)' },
    { ok: gap >= 7, text: `Side zones ${r1(gap + t)} cm each (spacer ${r1(gap)} + panel ${t}): room for the ~7 cm the window and Kallax stick out` },
    { ok: bp >= 0.8, text: `${r1(bp)} cm play each side between the bed box and the side panels` },
    { ok: floorGap >= 5, text: `Bed down: the desk box (folded desk + legs) is ${r1(floorGap)} cm above the floor` },
    { ok: !midLegs || midLegBottom >= boxTop + t + 2, text: midLegs ? `Bed up: the middle legs hang down to ${r1(midLegBottom)} cm, just above the desk box (${r1(boxTop + t)} cm)` : 'No middle legs' },
    { ok: beddingGap >= 3, text: `Bed up: ${r1(beddingGap)} cm between the wall and the strapped bedding (pillow ~12 cm)` },
    { ok: boxD - t - dt >= 9, text: `Tray inside: ${r1(boxD - t)} cm deep, ${r1(tray)} cm high, ${r1(BW - 2 * t)} cm wide: laptop on its side + keyboard + mouse` },
    { ok: legH < dw, text: `Desk legs (${r1(legH)} cm) fold flat side by side under the ${r1(dw)} cm desk` },
    { ok: fd >= 8, text: `Bed down: the head end lies on the front box over ${r1(fd)} cm (not only on the hinges); the back box is ${r1(R)} cm lower for the ${r1(2 * R)} cm knuckles` },
    { ok: !sweepHit, text: sweepHit ? 'Swinging down, the desk box hits the front box!' : 'Swinging down, the desk box passes in front of the front box' },
    { ok: true, text: `Bed down: mattress top at ${r1(B + t + mt)} cm, back box top = shelf behind the pillow at ${r1(Bb)} cm` },
    { ok: lockY <= 195, text: `Locks: bed = 2 barrel bolts at ${r1(lockY)} cm (Heli, 1.62 m, reaches ~205), desk = 2 turn buttons on the desk box top at ${r1(boxTop + t)} cm` },
    { ok: lockClear, text: lockClear ? `The bed bolts (${r1(lockY)} cm) sit between the hanging legs and above the desk box` : `The bed bolts (${r1(lockY)} cm) hit a hanging leg or the desk box: move them` },
    { ok: liftKg <= 25 || liftAccepted, text: `The swinging part weighs ~${Math.round(bedKg)} kg (with mattress + bedding); the hinges carry ~${Math.round(bedKg - liftKg)}, you lift ~${Math.round(liftKg)} kg at the foot end at first, ~${Math.round(liftKg * Math.cos(60 * DEG))} at 60°, ~0 upright${liftKg <= 25 ? '' : liftAccepted ? ' (accepted: weight is no problem for Mark or Heli; the bed locks at the top are the reach limit)' : ' (heavy: gas struts, or lighter plywood / desk box)'}` },
    { ok: deskEdgeKg <= 8, text: `Opening the desk (Heli): ~${r1(deskKg)} kg desk + legs, at most ~${r1(deskEdgeKg)} kg at its front edge; the turn buttons are at ${r1(boxTop + t)} cm` },
  ];

  const sheetParts = parts.filter((p) => p.stock === 'ply18' && p.bom !== false);
  const steps = [
    {
      title: 'Buy, cut, sand',
      text: [
        `Have the plywood cut at the shop from the cut list (${sheetParts.length} pieces). Check the space first: ${W} wide, ${D} deep, ${H} high.`,
        'Sand everything (120 → 180), round all visible edges ~2 mm, pre-drill every screw (3 mm) and countersink.',
        'Finish before assembly: 2 coats matt water-based lacquer or hardwax oil (not on glue faces).',
      ],
    },
    {
      title: 'Storage base (back box + front box)',
      text: [
        `Back box (${r1(Bb)} high, ${D} deep) and front box (${B} high, ${r1(fd)} deep): bottom, ${bays - 1} dividers, rails, top: glue + 4 × 40 screws. Bays ${r1(bayW)} wide.`,
        `The back box is ${r1(R)} cm lower than the front box: that's for the hinge knuckles, not a mistake.`,
        `Screw the boxes together through the 4 spacer blocks (${r1(2 * R)} cm slot between them, dividers in line).`,
      ],
    },
    {
      title: 'Housing',
      text: [
        `Stand the side panels on the floor against the base sides (${r1(HI)} cm apart inside) and screw the base to them.`,
        `Spacers (${r1(gap)} cm) between the side panels and the wall / Kallax; dry-fit in the niche, notch for the window frame.`,
        'Screw the left spacers to the wall (plugs), the right ones into the Kallax side near its shelves.',
        topOnShelf
          ? `Top board (${r1(W + ext)} long) on the side panels and the Kallax top shelf, against the shelf's lip. Screw it down into the side panels + spacers, 2 angle brackets to the back wall.`
          : `Top board on top (${r1(H)} cm, flush with the Kallax top) + 2 angle brackets to the back wall.`,
        ...(topOnShelf ? [`6 long screws (5 × 80) through top board + shelf into the Kallax: 2 above the Kallax end panel, the rest 3 cm from the front and back edge (Kallax boards are hollow in the middle). Now bed, Kallax and the Kallax top shelf are one block.`] : []),
        'Cover strips on the front.',
      ],
    },
    {
      title: 'Bed box',
      text: [
        `Plate ${r1(BW)} × ${r1(BL)} face down. Rails and ends (${r1(rh)} high) on its edges: glue + screws through the plate every 15 cm.`,
        '4 corner brackets inside. ~20 vent holes Ø 3 cm in the middle of the plate.',
      ],
    },
    {
      title: 'Desk box on the bed underside',
      text: [
        `Turn the box over. Box sides flush with the rails, from ${r1(boxBot - yb)} to ${r1(boxTop + t - yb)} cm from the head end.`,
        `Tray bottom + tray front (top edge ${r1(yq - yb)} cm from the head end = ${r1(yq)} cm from the floor when up), box top.`,
        'Screw them from the mattress side through the plate.',
      ],
    },
    {
      title: 'Desk',
      text: [
        'Piano hinge on the tray front top edge, desk top on it (good face up when the desk is down).',
        'Folding leg brackets near the front corners, staggered so the legs fold side by side. 2 turn buttons on the box top hold the desk up.',
      ],
    },
    {
      title: 'Bed legs',
      text: [
        `${legAt.length * 2} legs (${r1(B - 0.6)} cm + bracket) on self-locking folding brackets, centred ${legAt.map((a) => `${r1(a)}`).join(' and ')} cm from the head end, ${r1(legX)} cm left and right of the middle.`,
        'Mount the brackets so the legs fold towards the head end (they hang down when the bed is up). Felt pads under the legs.',
      ],
    },
    {
      title: 'Hang the bed',
      text: [
        `Two people. Bed upright on the back box, plate flush with its front. 3 heavy hinges: knuckle in the slot (top flush with the front box top), fixed leaf on the front box back rail, bed leaf on the plate.`,
        "Mortise the bed leaves 3 mm into the front box top's back edge so the plate lies flat when down.",
        `Swing it down and up slowly: check the top (${r1(topGap)} cm spare) and the sides (${r1(bp)} cm).`,
        `Barrel bolts on the bed front at ${r1(lockY)} cm (easy to move later: only 4 screw holes), keepers on the cover strips with 4 × 30 screws: always shot when the bed is up.`,
      ],
    },
    { title: 'Mattress + bedding', text: ['Mattress in, duvet + pillow on, 2 straps around the box. Spare bedding in the base bays.'] },
  ];

  return {
    parts,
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
      { id: 'base', name: 'Back box (storage, the bed stands on it)', explode: [0, -25, 20] },
      { id: 'front', name: 'Front box (the bed lies on it)', explode: [0, -25, 60] },
      { id: 'housing', name: 'Housing (side panels, spacers, top)', explode: [0, 20, -30] },
      { id: 'bed', name: 'Bed box + hinges', explode: [0, 10, 40] },
      { id: 'legs', name: 'Bed legs', explode: [0, 0, 70] },
      { id: 'desk', name: 'Desk + desk box', explode: [0, 0, 100] },
    ],
    stock,
    steps,
    checks,
    extras: [
      { name: 'Wood screws 4 × 40 mm', qty: '~200 (1 box)', note: 'all plywood joints' },
      { name: 'Wood screws 4 × 16 mm', qty: '~80', note: 'hinges, brackets, turn buttons' },
      { name: 'Screws 5 × 70 mm + wall plugs 8 mm', qty: '8', note: 'left spacers + angle brackets into the wall' },
      { name: 'Screws 5 × 50 mm', qty: '6', note: 'right spacers into the Kallax side (near its shelves)' },
      { name: 'Wood glue (D3)', qty: '500 ml' },
      { name: 'Matt water-based lacquer or hardwax oil', qty: '1 L', note: '2 coats' },
      { name: 'Sandpaper 120 / 180', qty: '5 sheets each' },
      { name: 'Wood screws 4 × 50 mm', qty: '8', note: 'front box → spacer blocks → back box' },
      { name: 'Wood screws 4 × 30 mm', qty: '8', note: 'bed bolt keepers (stronger than 16 mm)' },
      { name: 'Felt pads Ø 4 cm', qty: '8', note: 'under the legs + where the bed rests on the two boxes' },
    ],
  };
};
