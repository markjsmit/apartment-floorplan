import type { Design, DesignPart, Stock } from './types';

// Cut list, sheet / timber estimate and the shopping list of a design. All cm.

/** kg: sheet / timber from its cut size and density, hardware / owned from the stock's weight per piece. */
export function partWeight(d: Design, p: DesignPart): number {
  const stock = d.stock.find((s) => s.id === p.stock);
  if (!stock || p.bom === false) return 0;
  if (p.cut && stock.density) return (p.cut[0] * p.cut[1] * p.cut[2] * stock.density) / 1000;
  return stock.weight ?? 0;
}

export function designWeight(d: Design): number {
  return d.parts.reduce((a, p) => a + partWeight(d, p), 0);
}

export type CutLine = { stock: Stock; cut: [number, number, number]; qty: number; names: string[]; ids: string[] };
export type HardwareLine = { stock: Stock; qty: number; ids: string[] };

const counted = (p: DesignPart) => p.bom !== false;
const key = (c: number[]) => c.map((v) => v.toFixed(1)).join('x');

/** Plywood and timber pieces, identical ones (same stock + size) together, biggest first. */
export function cutList(d: Design): CutLine[] {
  const lines = new Map<string, CutLine>();
  for (const p of d.parts.filter(counted)) {
    const stock = d.stock.find((s) => s.id === p.stock);
    if (!stock || !p.cut || (stock.kind !== 'sheet' && stock.kind !== 'timber')) continue;
    const k = `${stock.id}|${key(p.cut)}`;
    const line = lines.get(k) ?? { stock, cut: p.cut, qty: 0, names: [], ids: [] };
    line.qty++;
    line.ids.push(p.id);
    const base = p.name.replace(/ (left|right|l|r|\d+)\b/gi, '').trim();
    if (!line.names.includes(base)) line.names.push(base);
    lines.set(k, line);
  }
  // grouped per stock (sheets first, in the design's stock order), biggest pieces first
  const rank = (st: Stock) => (st.kind === 'sheet' ? 0 : 1000) + d.stock.indexOf(st);
  return [...lines.values()].sort((a, b) => rank(a.stock) - rank(b.stock) || b.cut[0] * b.cut[1] - a.cut[0] * a.cut[1]);
}

export function hardwareList(d: Design, kind: 'hardware' | 'owned' = 'hardware'): HardwareLine[] {
  const lines = new Map<string, HardwareLine>();
  for (const p of d.parts.filter(counted)) {
    const stock = d.stock.find((s) => s.id === p.stock);
    if (!stock || stock.kind !== kind) continue;
    const line = lines.get(stock.id) ?? { stock, qty: 0, ids: [] };
    line.qty++;
    line.ids.push(p.id);
    lines.set(stock.id, line);
  }
  return [...lines.values()];
}

export type Placed = { id: string; label: string; x: number; y: number; w: number; h: number };
export type SheetLayout = { size: [number, number]; pieces: Placed[]; used: number };

/**
 * How the plywood pieces fit on sheets (guillotine cuts, best short-side fit, pieces may turn 90°, kerf 0.4 cm).
 * A rough plan for the shop, not an optimiser: the count is what to buy.
 */
export function sheetLayouts(d: Design, stockId: string, kerf = 0.4): SheetLayout[] {
  const stock = d.stock.find((s) => s.id === stockId);
  if (!stock?.sheet) return [];
  const pieces = d.parts
    .filter((p) => counted(p) && p.stock === stockId && p.cut)
    .map((p) => ({ id: p.id, label: p.name, l: p.cut![0], w: p.cut![1] }));
  // a few orders x scores; keep the plan with the fewest sheets (then the fullest first sheets)
  const orders: ((a: Piece, b: Piece) => number)[] = [
    (a, b) => b.l * b.w - a.l * a.w || b.l - a.l,
    (a, b) => b.l - a.l || b.w - a.w,
    (a, b) => b.w - a.w || b.l - a.l,
    (a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w),
  ];
  let best: SheetLayout[] | null = null;
  const tail = (p: SheetLayout[]) => p[p.length - 1]?.used ?? 0;
  const consider = (list: Piece[]) => {
    for (const score of ['short', 'area'] as const) {
      for (const split of ['area', 'long'] as const) {
        const plan = pack(list, stock.sheet!, kerf, score, split);
        if (!best || plan.length < best.length || (plan.length === best.length && tail(plan) < tail(best))) best = plan;
      }
    }
  };
  for (const order of orders) consider([...pieces].sort(order));
  // then shuffled orders (seeded, so the plan is the same every time) until the area says we can't do better
  const area = pieces.reduce((a, p) => a + p.l * p.w, 0);
  const floor = Math.ceil(area / (stock.sheet[0] * stock.sheet[1]));
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const base = [...pieces].sort(orders[0]);
  for (let trial = 0; trial < 3000 && best!.length > floor; trial++) {
    // mostly big-first, with some pieces swapped around
    const list = [...base];
    for (let k = 0; k < 1 + Math.floor(rnd() * 12); k++) {
      const i = Math.floor(rnd() * list.length);
      const j = Math.floor(rnd() * list.length);
      [list[i], list[j]] = [list[j], list[i]];
    }
    consider(list);
  }
  return best ?? [];
}

type Piece = { id: string; label: string; l: number; w: number };

function pack(pieces: Piece[], [SL, SW]: [number, number], kerf: number, scoring: 'short' | 'area', split: 'area' | 'long' = 'area'): SheetLayout[] {
  type Free = { x: number; y: number; w: number; h: number };
  const sheets: { free: Free[]; layout: SheetLayout }[] = [];
  const newSheet = () => {
    const s = { free: [{ x: 0, y: 0, w: SL, h: SW }], layout: { size: [SL, SW] as [number, number], pieces: [] as Placed[], used: 0 } };
    sheets.push(s);
    return s;
  };
  type Fit = { s: (typeof sheets)[number]; i: number; w: number; h: number; score: number };
  const bestFit = (list: typeof sheets, pc: Piece): Fit | null => {
    let best: Fit | null = null;
    for (const s of list) {
      s.free.forEach((f, i) => {
        for (const [w, h] of [[pc.l, pc.w], [pc.w, pc.l]]) {
          if (w > f.w + 1e-6 || h > f.h + 1e-6) continue;
          const score = scoring === 'short' ? Math.min(f.w - w, f.h - h) : f.w * f.h - w * h;
          if (!best || score < best.score) best = { s, i, w, h, score };
        }
      });
    }
    return best;
  };
  for (const pc of pieces) {
    if (Math.min(pc.l, pc.w) > Math.min(SL, SW) || Math.max(pc.l, pc.w) > Math.max(SL, SW)) continue; // fits no sheet
    const fit = bestFit(sheets, pc) ?? bestFit([newSheet()], pc)!;
    const { s, i, w, h } = fit;
    const f = s.free[i];
    s.layout.pieces.push({ id: pc.id, label: pc.label, x: f.x, y: f.y, w, h });
    s.layout.used += w * h;
    // guillotine cut: the bigger leftover keeps the full side
    const rw = f.w - w - kerf;
    const rh = f.h - h - kerf;
    const fullRight = split === 'area' ? rw * f.h > f.w * rh : f.w >= f.h;
    const right: Free = { x: f.x + w + kerf, y: f.y, w: rw, h: fullRight ? f.h : h };
    const below: Free = { x: f.x, y: f.y + h + kerf, w: fullRight ? w : f.w, h: rh };
    s.free.splice(i, 1, ...[right, below].filter((r) => r.w > 1 && r.h > 1));
  }
  return sheets.map((s) => s.layout);
}

/** Timber: how many stock lengths (first-fit decreasing, kerf 0.4 cm). */
export function timberLengths(d: Design, stockId: string, kerf = 0.4): { lengths: number; total: number; bars: number[][] } {
  const stock = d.stock.find((s) => s.id === stockId);
  const L = stock?.length ?? 300;
  const cuts = d.parts.filter((p) => counted(p) && p.stock === stockId && p.cut).map((p) => p.cut![0]).sort((a, b) => b - a);
  const bars: number[][] = [];
  const left: number[] = [];
  for (const c of cuts) {
    const i = left.findIndex((r) => r >= c);
    if (i >= 0) {
      bars[i].push(c);
      left[i] -= c + kerf;
    } else {
      bars.push([c]);
      left.push(L - c - kerf);
    }
  }
  return { lengths: bars.length, total: cuts.reduce((a, b) => a + b, 0), bars };
}

export type ShoppingLine = { section: 'Wood' | 'Hardware' | 'Small stuff' | 'We have'; name: string; qty: string; spec?: string; note?: string };

/** Everything to buy (and what we already have), for the shop. */
export function shoppingList(d: Design): ShoppingLine[] {
  const out: ShoppingLine[] = [];
  for (const s of d.stock.filter((x) => x.kind === 'sheet')) {
    const sheets = sheetLayouts(d, s.id);
    if (!sheets.length) continue;
    const pieces = sheets.reduce((a, l) => a + l.pieces.length, 0);
    // a nearly empty last sheet: say how big a piece is enough (an offcut or a small panel instead of a whole sheet)
    const last = sheets[sheets.length - 1];
    const size = s.sheet![0] * s.sheet![1];
    if (sheets.length > 1 && last.used / size < 0.25) {
      const bw = Math.ceil(Math.max(...last.pieces.map((p) => p.x + p.w)));
      const bh = Math.ceil(Math.max(...last.pieces.map((p) => p.y + p.h)));
      const n = sheets.length - 1;
      out.push({ section: 'Wood', name: s.name, qty: `${n} sheet${n > 1 ? 's' : ''} + 1 small piece`, spec: s.spec, note: `${pieces} pieces, cut list below (ask the shop to cut). The small piece: at least ${bw} × ${bh} cm (an offcut or a small panel; ${last.pieces.map((p) => p.label).join(', ')})` });
    } else {
      out.push({ section: 'Wood', name: s.name, qty: `${sheets.length} sheet${sheets.length > 1 ? 's' : ''}`, spec: s.spec, note: `${pieces} pieces, cut list below (ask the shop to cut)` });
    }
  }
  for (const s of d.stock.filter((x) => x.kind === 'timber')) {
    const t = timberLengths(d, s.id);
    if (!t.lengths) continue;
    out.push({ section: 'Wood', name: s.name, qty: `${t.lengths} × ${s.length} cm`, spec: s.spec, note: `${Math.round(t.total)} cm in ${t.bars.flat().length} pieces` });
  }
  for (const h of hardwareList(d)) out.push({ section: 'Hardware', name: h.stock.name, qty: `${h.qty}`, spec: h.stock.spec });
  for (const e of d.extras) out.push({ section: 'Small stuff', name: e.name, qty: e.qty, note: e.note });
  for (const h of hardwareList(d, 'owned')) out.push({ section: 'We have', name: h.stock.name, qty: `${h.qty}` });
  return out;
}
