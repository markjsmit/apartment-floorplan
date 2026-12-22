import type { Design, DesignPart } from './types';
import type { Vec3 } from '../schema';
import { drawnGeometry } from './drawn';

// designs/<id>/parts.md: every component of a design as Mark can check it with a tape — its size (= the cut / order size)
// and where it sits in the built unit. Generated from the SAME part definitions the 3D view draws and the cut list and
// shopping list count (`npm run -s design -- partsfile <id>`); a test fails when the file in the repo is out of date.

const r1 = (v: number) => Math.round(v * 10) / 10;
const DEG = Math.PI / 180;

/** Half-extents of a part's box after its rotation (Euler XYZ, degrees), design space. */
function halfExtents(p: DesignPart): Vec3 | null {
  if (!p.geometry) return null;
  const g = drawnGeometry(p);
  const size: Vec3 | null = g.type === 'box' || g.type === 'ellipsoid' ? g.size : g.type === 'cylinder' ? [2 * g.radius, g.height, 2 * g.radius] : null;
  if (!size) return null;
  const [a, b, c] = p.rotation.map((d) => d * DEG);
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  // R = Rx · Ry · Rz (three.js Euler XYZ)
  const R = [
    [cb * cc, -cb * sc, sb],
    [ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb],
    [sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb],
  ];
  const h = size.map((v) => v / 2);
  return R.map((row) => row.reduce((acc, v, i) => acc + Math.abs(v) * h[i], 0)) as Vec3;
}

/** A part's box in its home pose (the first state: bed up, desk folded). */
export function homeBox(p: DesignPart): { min: Vec3; max: Vec3 } | null {
  const h = halfExtents(p);
  if (!h) return null;
  return { min: p.position.map((v, i) => v - h[i]) as Vec3, max: p.position.map((v, i) => v + h[i]) as Vec3 };
}

export function partsFile(design: Design, title: string): string {
  const isScrew = (p: DesignPart) => !!p.tags?.includes('screw');
  // the unit's window-side edge: the lowest x of the housing + base
  let left = Infinity;
  for (const p of design.parts) {
    if (isScrew(p) || p.tags?.includes('loose') || (p.group !== 'housing' && p.group !== 'base')) continue;
    const b = homeBox(p);
    if (b) left = Math.min(left, b.min[0]);
  }
  const out: string[] = [
    `# ${title}: every component`,
    '',
    'Generated from the design (`npm run -s design -- partsfile <id>`): the same definitions the 3D view draws and the',
    'cut list / shopping list count, so this file, the drawing and the order list never differ (a test checks it).',
    '',
    'Size = what you order / cut (length × width × thickness, cm). Where = the bed up and the desk folded, in cm:',
    '↕ above the floor · ↔ from the unit\'s window-side edge · ⤓ from the unit\'s back. Measure the real thing against these.',
    '',
  ];
  for (const g of design.groups) {
    const parts = design.parts.filter((p) => p.group === g.id && !isScrew(p));
    if (!parts.length) continue;
    out.push(`## ${g.name}`, '', '| Part | Material | Size | ↕ floor | ↔ window side | ⤓ back | Step |', '|---|---|---|---|---|---|---|');
    for (const p of parts) {
      const st = design.stock.find((s) => s.id === p.stock);
      const b = homeBox(p);
      const size = p.cut ? p.cut.map(r1).join(' × ') : b ? b.max.map((v, i) => r1(v - b.min[i])).join(' × ') : '';
      const range = (i: number, o = 0) => (b ? `${r1(b.min[i] - o)}–${r1(b.max[i] - o)}` : '');
      const name = `${p.name}${p.bom === false ? ' *(drawn only)*' : ''}`.replace(/\|/g, '/');
      out.push(`| ${name} | ${(st?.name ?? p.stock).replace(/\|/g, '/')} | ${size} | ${range(1)} | ${range(0, left)} | ${range(2)} | ${p.step} |`);
    }
    out.push('');
  }
  // screws: by type (there are hundreds; each is drawn where it goes)
  const screws = new Map<string, number>();
  for (const p of design.parts) if (isScrew(p) && p.bom !== false) screws.set(p.stock, (screws.get(p.stock) ?? 0) + 1);
  if (screws.size) {
    out.push('## Screws (drawn where they go)', '', '| Screw | Count |', '|---|---|');
    for (const [id, n] of screws) out.push(`| ${design.stock.find((s) => s.id === id)?.name ?? id} | ${n} |`);
    out.push('');
  }
  if (design.extras.length) {
    out.push('## Not drawn (small stuff on the shopping list)', '', ...design.extras.map((e) => `- ${e.qty} ${e.name}${e.note ? ` (${e.note})` : ''}`), '');
  }
  return out.join('\n');
}
