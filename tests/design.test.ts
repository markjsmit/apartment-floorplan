import { describe, expect, it } from 'vitest';
import { loadBundleFromDisk } from '../tools/load-files';
import { computeDesign, inHouse, toPart } from '../src/model/design/registry';
import { cutList, hardwareList, sheetLayouts, shoppingList, timberLengths } from '../src/model/design/bom';
import { partsFile } from '../src/model/design/partsFile';
import { drawnSize } from '../src/model/design/drawn';
import fs from 'node:fs';
import path from 'node:path';
import { assetSize, findState, resolveAsset, resolveParams } from '../src/model/assets';
import { PartSchema } from '../src/model/schema';
import { generators } from '../src/model/generators';

const bundle = loadBundleFromDisk();
const file = bundle.designs['guest-wall-bed'];
const design = computeDesign(file);
const parts = design.parts.filter(inHouse).map(toPart);

describe('guest wall bed design', () => {
  it('loads without errors and is furniture design/guest-wall-bed for rooms', () => {
    expect(bundle.errors.filter((e) => e.kind === 'design')).toEqual([]);
    const asset = bundle.furniture['design/guest-wall-bed'];
    expect(asset).toBeDefined();
    const resolved = resolveAsset(asset, resolveParams(asset, { params: {} }));
    // the screws stay out of the house
    expect(resolved.parts.length).toBe(design.parts.filter(inHouse).length);
    expect(resolved.states.map((s) => s.id)).toEqual(['folded', 'desk', 'bed']);
    expect(generators['design:wall-bed']).toBeDefined();
  });

  it('defines every part properly: unique id, valid geometry, a stock line, a build step', () => {
    const ids = new Set(design.parts.map((p) => p.id));
    expect(ids.size).toBe(design.parts.length);
    for (const p of design.parts) {
      expect(PartSchema.safeParse(toPart(p)).success, p.id).toBe(true);
      const stock = design.stock.find((s) => s.id === p.stock);
      expect(stock, p.id).toBeDefined();
      if (stock!.kind === 'sheet' || stock!.kind === 'timber') expect(p.cut, p.id).toBeDefined();
      expect(p.step).toBeGreaterThanOrEqual(1);
      expect(p.step).toBeLessThanOrEqual(design.steps.length);
      expect(design.groups.some((g) => g.id === p.group), p.id).toBe(true);
    }
  });

  it('passes all its own fit checks (plywood frame); with the old beams only the guessed sizes warn', () => {
    expect(computeDesign(file, { frame: 'ply', frameFirst: false }).checks.filter((c) => !c.ok)).toEqual([]);
    // old bed measured (22 Dec): the side zones (guessed ~7 cm protrusions) and the strapped pillow are the tight ones
    const warn = design.checks.filter((c) => !c.ok).map((c) => c.text);
    for (const w of warn) expect(w).toMatch(/Side zones|strapped bedding/);
  });

  it('fits the space when folded: 118 wide + the top board over the Kallax, top board on the 227.2 shelf', () => {
    const s = assetSize(parts, findState({ ...bundle.furniture['design/guest-wall-bed'], ...design }, 'folded'));
    // the top board runs to 0.5 cm from the window wall (a shim braces it against the wall), tight against the Kallax
    expect(s.max[0] - s.min[0]).toBeCloseTo(118 - 0.5 + 56.2, 1);
    expect(s.max[1]).toBeCloseTo(227.2 + 1.8, 1);
    // only the top board reaches back past the unit's back (to 0.5 from the back wall; the unit stands 2 off it)
    expect(s.min[2]).toBeGreaterThanOrEqual(-(2 - 0.5) - 0.01);
    // bed parts (up) never higher than the top board's underside
    for (const p of design.parts.filter((x) => x.group === 'bed' || x.group === 'legs')) {
      const ps = assetSize([toPart(p)], undefined);
      expect(ps.max[1], p.id).toBeLessThanOrEqual(227.2 + 0.01);
    }
  });

  it('lays the bed down on its legs at 30 cm, mattress inside the box', () => {
    const bedState = design.states.find((s) => s.id === 'bed')!;
    // the standard 30 cm legs sit on the old beams' front edges: the beams are 30 up. The 6 mm front panel is flush with
    // them, the slats a cable space above it (Mark: the slats keep the mattress off the cables)
    const rail = assetSize([parts.find((p) => p.id === 'bed-rail-left')!], bedState);
    expect(rail.min[1]).toBeCloseTo(30, 1);
    const plate = assetSize([parts.find((p) => p.id === 'bed-plate')!], bedState);
    const slat = assetSize([parts.find((p) => p.id === 'slat-1')!], bedState);
    expect(plate.min[1]).toBeCloseTo(rail.min[1], 1);
    expect(plate.h).toBeCloseTo(0.6, 1);
    expect(slat.min[1] - plate.max[1]).toBeGreaterThanOrEqual(1.5);
    // the frame (beams + plywood ends over their ends) is the full bed length around the 190 mattress
    const frame = assetSize(parts.filter((p) => ['bed-rail-left', 'bed-end-head', 'bed-end-foot'].includes(p.id)), bedState);
    expect(frame.d).toBeGreaterThanOrEqual(190 + 2 * 1.8 - 0.01);
    // the standard 30 cm legs: floor to plate
    const leg = assetSize([parts.find((p) => p.id === 'leg-foot-l')!], bedState);
    expect(leg.min[1]).toBeCloseTo(0, 1);
    // + its 6 mm mounting plate = 30
    expect(leg.max[1]).toBeCloseTo(29.4, 1);
    // the desk box hangs under the bed, clear of the floor
    const box = assetSize(parts.filter((p) => design.parts.find((d) => d.id === p.id)!.group === 'desk'), bedState);
    expect(box.min[1]).toBeGreaterThan(5);
  });

  it('one-piece base: bed stands on its top when up, its frame lies on the bed rest strip when down', () => {
    const bedState = design.states.find((s) => s.id === 'bed')!;
    const R = file.params.hingeKnuckle.default as number;
    const get = (id: string, st?: typeof bedState) => assetSize([parts.find((p) => p.id === id)!], st);
    const top = get('base-top');
    const strip = get('bed-rest-2');
    const B = strip.max[1]; // frame front edges when down = the legs' 30 cm
    expect(B).toBeCloseTo(30, 1);
    const p = (k: string) => file.params[k].default as number;
    const cav = p('beamHeight') - p('slatFromTop') - p('slatThickness') - 0.6; // the cable space behind the front panel
    expect(top.max[1]).toBeCloseTo(B - 2 * R, 1);
    // one piece each, full depth, flush with the desk box front
    expect(top.max[2]).toBeCloseTo(get('box-top').max[2], 1);
    expect(get('base-end-left').d).toBeCloseTo(top.d, 1);
    expect(get('base-divider-1').d).toBeCloseTo(top.d, 1);
    // bed up stands on the base top
    expect(get('bed-end-head').min[1]).toBeCloseTo(top.max[1], 1);
    // bed down: the frame rails + the front panel lie on the strip, the slats the cable space higher
    expect(get('bed-rail-left', bedState).min[1]).toBeCloseTo(strip.max[1], 1);
    expect(get('bed-plate', bedState).min[1]).toBeCloseTo(strip.max[1], 1);
    expect(get('slat-1', bedState).min[1]).toBeCloseTo(strip.max[1] + 0.6 + cav, 1);
    // the knuckle lies on the base top, as high as the strip
    const k = get('hinge-1');
    expect(k.min[1]).toBeCloseTo(top.max[1], 1);
    expect(k.max[1]).toBeCloseTo(B, 1);
    // side panels stand on the base sides
    expect(get('side-left').min[1]).toBeCloseTo(top.max[1], 1);
    // the bolts sit on the cover strips (housing), the folded legs on the beams' front (they stick out, Mark: fine)
    expect(get('bed-lock-left').min[2]).toBeGreaterThanOrEqual(39 - 0.01);
    expect(design.parts.find((x) => x.id === 'bed-lock-left')!.group).toBe('housing');
    expect(get('leg-foot-l').min[2]).toBeGreaterThanOrEqual(39 - 0.01);
    // the screen sits inside the desk box, behind the folded desk
    const m = get('monitor-1');
    expect(m.max[2]).toBeLessThan(get('desk-top').min[2]);
    expect(m.max[1]).toBeLessThanOrEqual(get('box-top').min[1]);
  });

  it("puts the desk on its 70 cm legs when down (measured)", () => {
    const deskState = design.states.find((s) => s.id === 'desk');
    const desk = assetSize([parts.find((p) => p.id === 'desk-top')!], deskState);
    expect(desk.min[1]).toBeCloseTo(70, 1);
    expect(desk.max[1]).toBeCloseTo(71.8, 1);
    const leg = assetSize([parts.find((p) => p.id === 'desk-leg-left')!], deskState);
    expect(leg.min[1]).toBeCloseTo(0, 1);
    expect(leg.max[1]).toBeCloseTo(70, 1);
    expect(desk.d).toBeCloseTo(60, 1);
  });

  it('follows the size knobs (wider space → wider unit)', () => {
    const wide = computeDesign(file, { spaceWidth: 124 });
    const top = wide.parts.find((p) => p.id === 'top')!;
    expect(top.cut![0]).toBeCloseTo(124 - 0.5 + 56.2, 1);
  });
});

describe('cut list and shopping', () => {
  it('groups identical pieces', () => {
    const lines = cutList(design);
    const ends = lines.find((l) => l.ids.includes('base-end-left'))!;
    expect(ends.qty).toBe(2);
    expect(ends.ids).toContain('base-end-right');
  });

  it('places every plywood piece on a sheet, inside it, without overlaps', () => {
    const sheets = sheetLayouts(design, 'ply18');
    const placed = sheets.flatMap((s) => s.pieces);
    const expected = design.parts.filter((p) => p.stock === 'ply18' && p.bom !== false).length;
    expect(placed.length).toBe(expected);
    // 3 sheets, plus at most a small piece (an offcut)
    expect(sheets.length).toBeLessThanOrEqual(4);
    if (sheets.length === 4) expect(sheets[3].used / (sheets[3].size[0] * sheets[3].size[1])).toBeLessThan(0.1);
    for (const s of sheets) {
      for (const a of s.pieces) {
        expect(a.x + a.w).toBeLessThanOrEqual(s.size[0] + 1e-6);
        expect(a.y + a.h).toBeLessThanOrEqual(s.size[1] + 1e-6);
        for (const b of s.pieces) {
          if (a === b) continue;
          const overlap = a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
          expect(overlap, `${a.id} / ${b.id}`).toBe(false);
        }
      }
    }
  });

  it('counts timber lengths and hardware', () => {
    const t = timberLengths(design, 'stick-thick');
    expect(t.lengths).toBeGreaterThanOrEqual(1);
    // already bought (Mark): listed under 'We have'
    const hinges = hardwareList(design, 'owned').find((h) => h.stock.id === 'hinge-heavy')!;
    // the second leaves are only drawn
    expect(hinges.qty).toBe(2);
    const list = shoppingList(design);
    expect(list.some((l) => l.section === 'Wood' && /sheet/.test(l.qty))).toBe(true);
    expect(list.some((l) => l.section === 'We have' && /Mattress/.test(l.name))).toBe(true);
  });
});

describe('the drawing, the parts file and the order list never differ (Mark, 22 Dec)', () => {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const orderable = design.parts.filter((p) => p.bom !== false);

  it('the Workshop draws every board and batten FROM its order line (cut + orient); the house copy matches it', () => {
    for (const p of orderable) {
      const st = design.stock.find((s) => s.id === p.stock)!;
      if (st.kind !== 'sheet' && st.kind !== 'timber') continue;
      // drawn from the order line, not from a size of its own
      expect(p.cut, p.id).toBeDefined();
      expect(p.orient, p.id).toBeDefined();
      expect([...p.orient!].sort(), p.id).toEqual([0, 1, 2]);
      const drawn = drawnSize(p)!;
      expect([...drawn].sort((a, b) => b - a), p.id).toEqual([...p.cut!].sort((a, b) => b - a));
      // the house's own copy of the size is the same
      expect((p.geometry as { size: number[] }).size.map(r1), p.id).toEqual(drawn.map(r1));
    }
  });

  it('every drawn board is on a sheet plan, every drawn batten in the timber lengths', () => {
    for (const st of design.stock) {
      const drawn = orderable.filter((p) => p.stock === st.id).length;
      if (st.kind === 'sheet') expect(sheetLayouts(design, st.id).flatMap((s) => s.pieces).length, st.id).toBe(drawn);
      if (st.kind === 'timber') expect(timberLengths(design, st.id).bars.flat().length, st.id).toBe(drawn);
    }
    // and the cut list counts the same pieces
    expect(cutList(design).reduce((a, l) => a + l.qty, 0)).toBe(orderable.filter((p) => ['sheet', 'timber'].includes(design.stock.find((s) => s.id === p.stock)!.kind)).length);
  });

  it('every hardware / owned line counts exactly the drawn pieces', () => {
    for (const kind of ['hardware', 'owned'] as const) {
      for (const line of hardwareList(design, kind)) {
        expect(line.qty, line.stock.id).toBe(orderable.filter((p) => p.stock === line.stock.id).length);
      }
    }
  });

  it('designs/<id>/parts.md is current (regenerate: npm run -s design -- partsfile <id>)', () => {
    const onDisk = fs.readFileSync(path.join(__dirname, '..', 'designs', file.id, 'parts.md'), 'utf8');
    expect(onDisk).toBe(partsFile(design, file.name));
  });
});
