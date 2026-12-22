import { describe, expect, it } from 'vitest';
import { Euler, Vector3 } from 'three';
import { loadBundleFromDisk } from '../tools/load-files';
import { computeDesign } from '../src/model/design/registry';
import { partTransform } from '../src/model/assets';
import { drawnSize } from '../src/model/design/drawn';
import type { DesignPart } from '../src/model/design/types';
import type { PartOverride } from '../src/model/schema';

// The guest wall bed must be buildable as drawn (Mark, 22 Dec): no two pieces of wood in each other, every screw
// actually holds (it ends in wood, deep enough), no screw has to bridge a gap > 0.5 cm, and no screw sits so close to an
// edge that it splits the wood.

const d = computeDesign(loadBundleFromDisk().designs['guest-wall-bed']);
const DEG = Math.PI / 180;
const woodStocks = new Set(d.stock.filter((s) => s.kind === 'sheet' || s.kind === 'timber').map((s) => s.id).concat(['old-beam', 'old-ledger', 'old-slat']));
const isWood = (p: DesignPart) => woodStocks.has(p.stock) && p.geometry?.type === 'box';
const isScrew = (p: DesignPart) => !!p.tags?.includes('screw') && !p.id.endsWith('-head');
type Box = { min: number[]; max: number[] };

function aabb(p: DesignPart, over?: PartOverride): Box {
  const pose = partTransform(p, over);
  const s = drawnSize(p) ?? [0, 0, 0];
  const e = new Euler(...(pose.rotationDeg.map((v) => v * DEG) as [number, number, number]));
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((u) => u.applyEuler(e));
  const half = [0, 1, 2].map((i) => axes.reduce((acc, u, j) => acc + (Math.abs(u.getComponent(i)) * s[j]) / 2, 0));
  return { min: pose.position.map((v, i) => v - half[i]), max: pose.position.map((v, i) => v + half[i]) };
}
const inside = (b: Box, q: number[], e = 0.01) => q.every((v, k) => v > b.min[k] + e && v < b.max[k] - e);

const wood = d.parts.filter(isWood);
const woodHome = wood.map((p) => ({ p, b: aabb(p) }));
const hardware = d.parts.filter((p) => !isWood(p) && !p.tags?.includes('screw') && p.geometry?.type === 'box').map((p) => ({ p, b: aabb(p) }));

/** What a screw passes through, from its head to its tip: [part id ('' = air), from, to] along it (home pose). */
function path(s: DesignPart) {
  const h = d.parts.find((x) => x.id === `${s.id}-head`)!;
  const head = new Vector3(...h.position);
  const tip = new Vector3(...s.position).multiplyScalar(2).sub(head);
  const dir = tip.clone().sub(head).normalize();
  const L = tip.distanceTo(head);
  const seq: { id: string; from: number; to: number }[] = [];
  for (let t = 0.02; t <= L - 0.02; t += 0.05) {
    const q = head.clone().addScaledVector(dir, t).toArray();
    const id = woodHome.find((x) => inside(x.b, q))?.p.id ?? '';
    const last = seq[seq.length - 1];
    if (last && last.id === id) last.to = t;
    else seq.push({ id, from: t, to: t });
  }
  // through a hinge leaf / bracket / bolt: it fixes hardware, one piece of wood is enough
  const fixesHardware = hardware.some((x) => inside({ min: x.b.min.map((v) => v - 0.3), max: x.b.max.map((v) => v + 0.3) }, head.toArray(), 0));
  return { seq, dir, head, dia: (s.geometry as { radius: number }).radius * 2, fixesHardware };
}
// screws into things that aren't drawn (the Kallax) or down into a post's top from above the top board
const external = (s: DesignPart) => /kallax|screw-post-/.test(s.id);
const screws = d.parts.filter(isScrew);

describe('guest wall bed: buildable as drawn', () => {
  it('no two pieces of wood overlap, in any state', () => {
    for (const st of d.states) {
      const boxes = wood.map((p) => ({ p, b: aabb(p, st.parts[p.id]) }));
      const bad: string[] = [];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const A = boxes[i].b;
          const B = boxes[j].b;
          const depth = [0, 1, 2].map((k) => Math.min(A.max[k], B.max[k]) - Math.max(A.min[k], B.min[k]));
          if (depth.every((v) => v > 0.05)) bad.push(`${st.id}: ${boxes[i].p.id} × ${boxes[j].p.id}`);
        }
      }
      expect(bad).toEqual([]);
    }
  });

  it('every screw ends in wood and bites deep enough (≥ 1 cm, or half the board it ends in)', () => {
    const bad: string[] = [];
    for (const s of screws.filter((x) => !external(x))) {
      const { seq, dir } = path(s);
      const woodSegs = seq.filter((x) => x.id);
      const last = woodSegs[woodSegs.length - 1];
      if (!last) { bad.push(`${s.id}: in no wood at all`); continue; }
      const lb = woodHome.find((x) => x.p.id === last.id)!.b;
      const thick = Math.abs([0, 1, 2].reduce((acc, k) => acc + Math.abs(dir.getComponent(k)) * (lb.max[k] - lb.min[k]), 0));
      const bite = last.to - last.from;
      const poke = seq[seq.length - 1].id ? 0 : seq[seq.length - 1].to - seq[seq.length - 1].from;
      if (bite < Math.min(1, thick / 2) - 0.06) bad.push(`${s.id}: only ${bite.toFixed(1)} cm into ${last.id}`);
      if (poke > 0.3 && last === woodSegs[woodSegs.length - 1] && seq.indexOf(last) < seq.length - 1) bad.push(`${s.id}: its tip pokes ${poke.toFixed(1)} cm out of ${last.id}`);
    }
    expect(bad).toEqual([]);
  });

  it('no screw bridges a gap over 0.5 cm, and each one joins 2 pieces (or fixes hardware to wood)', () => {
    const bad: string[] = [];
    for (const s of screws.filter((x) => !external(x))) {
      const { seq, fixesHardware } = path(s);
      for (let i = 1; i < seq.length - 1; i++) {
        if (!seq[i].id && seq[i - 1].id && seq[i + 1].id && seq[i].to - seq[i].from > 0.5) bad.push(`${s.id}: ${(seq[i].to - seq[i].from).toFixed(1)} cm gap between ${seq[i - 1].id} and ${seq[i + 1].id}`);
      }
      if (!fixesHardware && new Set(seq.filter((x) => x.id).map((x) => x.id)).size < 2) bad.push(`${s.id}: only in ${seq.find((x) => x.id)?.id ?? 'nothing'}`);
    }
    expect(bad).toEqual([]);
  });

  it('no screw is too close to an edge of the wood it goes through (≥ 1.2 × its Ø; angled toe screws excepted)', () => {
    const bad: string[] = [];
    for (const s of screws) {
      const { seq, dir, head, dia } = path(s);
      const ax = [0, 1, 2].find((k) => Math.abs(dir.getComponent(k)) > 0.99);
      if (ax === undefined) continue; // a toe screw starts near an edge by nature
      for (const id of new Set(seq.filter((x) => x.id).map((x) => x.id))) {
        const b = woodHome.find((x) => x.p.id === id)!.b;
        for (const k of [0, 1, 2].filter((k) => k !== ax)) {
          const m = Math.min(head.getComponent(k) - b.min[k], b.max[k] - head.getComponent(k));
          if (m < 1.2 * dia - 0.01) { bad.push(`${s.id} in ${id}: ${m.toFixed(2)} cm from an edge (Ø ${dia * 10} mm)`); break; }
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
