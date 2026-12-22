import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { computeDesign } from '../../model/design/registry';
import { cutList, designWeight, partWeight, sheetLayouts, shoppingList, timberLengths, type SheetLayout } from '../../model/design/bom';
import type { Design, DesignFile, DesignPart } from '../../model/design/types';
import { useStore } from '../store';
import { DesignCanvas, posedBox, shownState } from './DesignCanvas';
import { partThumb, subscribeThumbs, thumbsVersion } from './partThumbs';
import { useWorkshop, wsHeld, type WorkshopTab } from './workshopStore';
import { moveKeyFor } from '../../scene/input';

const r1 = (v: number) => Math.round(v * 10) / 10;
const dims = (c: number[]) => c.map(r1).join(' × ');

/** 📏 the measurement, split per direction: across (left-right), up (height), deep (front-back). A gap between two
 * facing surfaces is exact along their direction, wherever on the surface you click. */
function MeasureBar() {
  const ws = useWorkshop();
  const [a, b] = ws.measurePts;
  const d = (i: number) => (b ? Math.abs(b.p[i] - a.p[i]) : 0);
  return (
    <div className="workshop-selected measure-bar">
      <strong>📏 Measure</strong>
      {!a && <span>Click a first spot (a surface of any part)</span>}
      {a && !b && <span>From <b>{a.name}</b>: now click a second spot</span>}
      {a && b && (
        <span className="where-it-sits">
          <b>{r1(Math.hypot(d(0), d(1), d(2)))} cm</b> straight · ↔ {r1(d(0))} across · ↕ {r1(d(1))} up · ⤓ {r1(d(2))} deep — {a.name} → {b.name}
        </span>
      )}
      <button onClick={() => ws.set({ measurePts: [] })}>Clear</button>
      <button onClick={() => ws.set({ measure: false, measurePts: [] })} aria-label="Stop measuring">✕</button>
    </div>
  );
}

/** Where the picked part sits, as shown (cm): from the floor, from the unit's window-side edge, from its back. To check
 * the design by hand: every number here is something you can measure with a tape. */
function WhereItSits({ design, part }: { design: Design; part: DesignPart }) {
  const ws = useWorkshop();
  const state = shownState(design, ws.step, ws.state);
  const b = posedBox(part, state);
  // the unit's own edges (the housing + base, as built): window side = its lowest x, back = z 0
  const left = useMemo(() => {
    let m = Infinity;
    const home = design.states[0];
    for (const p of design.parts) {
      if (p.tags?.includes('screw') || p.tags?.includes('loose') || (p.group !== 'housing' && p.group !== 'base')) continue;
      const pb = posedBox(p, home);
      if (pb) m = Math.min(m, pb.min.x);
    }
    return m;
  }, [design]);
  if (!b) return null;
  const range = (a: number, c: number) => `${r1(a)}–${r1(c)}`;
  return (
    <span className="where-it-sits" title={part.notes ?? ''}>
      ↕ {range(b.min.y, b.max.y)} above the floor · ↔ {range(b.min.x - left, b.max.x - left)} from the window-side edge · ⤓ {range(b.min.z, b.max.z)} from the back
    </span>
  );
}

const TABS: { id: WorkshopTab; label: string }[] = [
  { id: 'parts', label: '🧩 Parts' },
  { id: 'cut', label: '🪚 Cut list' },
  { id: 'shop', label: '🛒 Shopping' },
  { id: 'steps', label: '🔨 Build' },
  { id: 'checks', label: '✅ Checks' },
];

/** 🪚 Workshop: furniture designs Mark builds himself, part by part. */
export function Workshop() {
  const ws = useWorkshop();
  const bundle = useStore((s) => s.bundle);
  const designs = bundle?.designs ?? {};
  const ids = Object.keys(designs);
  const file: DesignFile | undefined = designs[ws.designId ?? ''] ?? designs[ids[0]];
  const design = useMemo(() => {
    try {
      return file ? computeDesign(file) : null;
    } catch {
      return null;
    }
  }, [file]);
  const clean = useMemo(() => new URLSearchParams(location.search).get('wclean') === '1', []);

  // keys belong to the workshop while it's open
  useEffect(() => {
    if (!ws.open) return;
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) return;
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return;
      e.stopImmediatePropagation();
      // the house's keys move the Workshop camera (arrows walk + turn, W A S D, E / C look up / down)
      const mk = moveKeyFor(e);
      if (mk) {
        if (e.type === 'keydown') wsHeld.add(mk);
        else wsHeld.delete(mk);
        e.preventDefault();
      }
      if (e.type !== 'keydown') return;
      const s = useWorkshop.getState();
      if (e.key === 'Escape') {
        if (s.measure) s.set(s.measurePts.length ? { measurePts: [] } : { measure: false });
        else if (s.alone) s.set({ alone: false });
        else if (s.partId) s.set({ partId: null });
        else s.close();
      }
      // build steps: [ ] or Page Up / Down (the arrows walk, like in the house)
      const stepKey = e.key === ']' || e.key === 'PageDown' ? 1 : e.key === '[' || e.key === 'PageUp' ? -1 : 0;
      if (design && stepKey && s.step !== null) {
        const n = design.steps.length;
        s.set({ step: Math.min(n, Math.max(1, s.step + stepKey)) });
        e.preventDefault();
      }
    };
    const blur = () => wsHeld.clear();
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', key, true);
      window.removeEventListener('blur', blur);
      wsHeld.clear();
    };
  });

  // a snapshot / link may name the design before the bundle is there: settle on a real one
  useEffect(() => {
    if (ws.open && file && ws.designId !== file.id) ws.set({ designId: file.id });
  }, [ws.open, file?.id]);

  if (!ws.open) return null;
  if (!file || !design) {
    return (
      <div className="workshop">
        <header className="workshop-bar">
          <button onClick={ws.close}>‹ 3D</button>
          <h2>🪚 Workshop</h2>
        </header>
        <p className="gallery-intro" style={{ padding: 16 }}>{bundle ? 'No furniture designs yet (designs/<id>/design.json).' : 'Loading…'}</p>
      </div>
    );
  }

  const selected = design.parts.find((p) => p.id === ws.partId) ?? null;
  const showInHouse = () => {
    const u = file.usedIn[0];
    if (!u) return;
    ws.close();
    const s = useStore.getState();
    s.setVersion(u.version, u.room);
    s.setRoom(u.room);
    setTimeout(() => useStore.getState().lookAt(u.item), 300);
  };

  return (
    <div className={clean ? 'workshop clean' : 'workshop'}>
      {!clean && (
        <header className="workshop-bar">
          <button onClick={ws.close} aria-label="Back to the house">‹ 3D</button>
          <h2>
            🪚{' '}
            {ids.length > 1 ? (
              <select value={file.id} onChange={(e) => ws.set({ designId: e.target.value, partId: null, step: null, state: null })}>
                {ids.map((id) => <option key={id} value={id}>{designs[id].name}</option>)}
              </select>
            ) : file.name}
          </h2>
          {file.usedIn.length > 0 && <button onClick={showInHouse} title="Close the workshop and look at it in its room">🏠 In the house</button>}
          <button onClick={ws.close} aria-label="Close workshop">✕</button>
        </header>
      )}
      <div className="workshop-body">
        <div className="workshop-view">
          <DesignCanvas design={design} clean={clean} />
          {!clean && <ViewControls design={design} />}
          {!clean && ws.measure && <MeasureBar />}
          {!clean && selected && !ws.measure && (
            <div className="workshop-selected">
              <strong>{selected.name}</strong>
              <span>{selected.cut ? dims(selected.cut) + ' cm' : design.stock.find((s) => s.id === selected.stock)?.name}</span>
              <WhereItSits design={design} part={selected} />
              {selected.notes && <small className="sel-notes">{selected.notes}</small>}
              <button className={ws.alone ? 'on' : ''} onClick={() => ws.set({ alone: !ws.alone })}>{ws.alone ? '↩ Whole design' : '🔍 Alone + sizes'}</button>
              <button onClick={() => ws.set({ partId: null, alone: false })} aria-label="Deselect">✕</button>
            </div>
          )}
        </div>
        {!clean && (
          <aside className="workshop-panel">
            <nav className="workshop-tabs">
              {TABS.map((t) => (
                <button key={t.id} className={ws.tab === t.id ? 'on' : ''} onClick={() => ws.set({ tab: t.id })}>{t.label}</button>
              ))}
            </nav>
            <div className="workshop-scroll">
              {ws.tab === 'parts' && <PartsTab design={design} />}
              {ws.tab === 'cut' && <CutTab design={design} />}
              {ws.tab === 'shop' && <ShopTab design={design} />}
              {ws.tab === 'steps' && <StepsTab design={design} />}
              {ws.tab === 'checks' && <ChecksTab design={design} file={file} />}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function ViewControls({ design }: { design: Design }) {
  const ws = useWorkshop();
  const state = ws.state ?? design.states[0].id;
  return (
    <div className="workshop-controls">
      <div className="seg">
        {design.states.map((s) => (
          <button key={s.id} className={state === s.id ? 'on' : ''} onClick={() => ws.set({ state: s.id })}>{s.name}</button>
        ))}
      </div>
      <label className="workshop-slider" title="Pull the parts apart">
        💥 <input type="range" min={0} max={1} step={0.05} value={ws.explode} onChange={(e) => ws.set({ explode: Number(e.target.value) })} />
      </label>
      <button className={ws.measure ? 'measure-btn on' : 'measure-btn'} onClick={() => ws.set({ measure: !ws.measure, measurePts: [], partId: null, alone: false })} title="Measure between 2 spots (click 2 surfaces)">📏 Measure</button>
      <div className="seg">
        <button onClick={() => ws.set({ step: ws.step === null ? 1 : Math.max(1, ws.step - 1) })} aria-label="Previous build step">‹</button>
        <button className={ws.step !== null ? 'on' : ''} onClick={() => ws.set({ step: ws.step === null ? 1 : null, tab: 'steps' })}>
          {ws.step === null ? '🔨 Build steps' : `Step ${ws.step} / ${design.steps.length}`}
        </button>
        <button onClick={() => ws.set({ step: ws.step === null ? 1 : Math.min(design.steps.length, ws.step + 1) })} aria-label="Next build step">›</button>
      </div>
    </div>
  );
}

function usePartThumb(part: DesignPart, design: Design): string | null {
  const bundle = useStore((s) => s.bundle);
  const v = useSyncExternalStore(subscribeThumbs, thumbsVersion);
  return useMemo(() => partThumb(bundle, part, (part.with ?? []).flatMap((id) => design.parts.filter((p) => p.id === id))), [bundle, part, design, v]);
}

function PartCard({ part, design }: { part: DesignPart; design: Design }) {
  const ws = useWorkshop();
  const src = usePartThumb(part, design);
  const stock = design.stock.find((s) => s.id === part.stock);
  const on = ws.partId === part.id;
  const ref = useRef<HTMLButtonElement>(null);
  // picked in the 3D view (or a link): bring its card into view
  useEffect(() => {
    if (on) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [on]);
  return (
    <button
      ref={ref}
      className={on ? 'part-card on' : 'part-card'}
      onClick={() => ws.set({ partId: on ? null : part.id, alone: on ? false : ws.alone })}
      onDoubleClick={() => ws.set({ partId: part.id, alone: true })}
      title="Click: show it in the design · double-click: alone with its sizes"
    >
      {src ? <img src={src} alt="" /> : <span className="part-card-noimg" />}
      <span className="part-card-text">
        <strong>{part.name}</strong>
        <span>{part.cut ? `${dims(part.cut)} cm` : ''}{part.cut ? ' · ' : ''}{stock?.name}{partWeight(design, part) >= 0.1 ? ` · ${r1(partWeight(design, part))} kg` : ''}</span>
        {on && part.notes && <em>{part.notes}</em>}
        {on && <em>Build step {part.step}: {design.steps[part.step - 1]?.title}</em>}
      </span>
    </button>
  );
}

function PartsTab({ design }: { design: Design }) {
  return (
    <>
      <p className="workshop-intro">
        Every piece to cut or buy. Click one to find it in the design, double-click to see it alone with its sizes.
      </p>
      {design.groups.map((g) => {
        const ps = design.parts.filter((p) => p.group === g.id && p.bom !== false && !p.tags?.includes('screw'));
        if (!ps.length) return null;
        return (
          <section key={g.id} className="workshop-group">
            <h3>{g.name} <span>{ps.length}</span></h3>
            <div className="part-grid">
              {ps.map((p) => <PartCard key={p.id} part={p} design={design} />)}
            </div>
          </section>
        );
      })}
    </>
  );
}

function SheetSvg({ layout, n, of }: { layout: SheetLayout; n: number; of: number }) {
  const ws = useWorkshop();
  const [L, Wd] = layout.size;
  return (
    <figure className="sheet">
      <figcaption>Sheet {n} / {of} · {L} × {Wd} · {Math.round((layout.used / (L * Wd)) * 100)}% used</figcaption>
      <svg viewBox={`-1 -1 ${L + 2} ${Wd + 2}`}>
        <rect x={0} y={0} width={L} height={Wd} className="sheet-board" />
        {layout.pieces.map((p) => (
          <g key={p.id} onClick={() => ws.set({ partId: p.id, tab: 'parts' })} className={ws.partId === p.id ? 'on' : ''}>
            <rect x={p.x} y={p.y} width={p.w} height={p.h} className="sheet-piece" />
            {p.w > 18 && p.h > 6 && (
              <text x={p.x + p.w / 2} y={p.y + p.h / 2} fontSize={Math.min(5.5, p.h * 0.45, p.w / 7)} textAnchor="middle" dominantBaseline="middle">
                {r1(p.w)}×{r1(p.h)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </figure>
  );
}

function CutTab({ design }: { design: Design }) {
  const ws = useWorkshop();
  const lines = cutList(design);
  const stocks = [...new Set(lines.map((l) => l.stock.id))].map((id) => design.stock.find((s) => s.id === id)!);
  return (
    <>
      <p className="workshop-intro">Sizes in cm: length × width × thickness. Grain / good face along the length.</p>
      {stocks.map((s) => {
        const ls = lines.filter((l) => l.stock.id === s.id);
        const sheets = s.kind === 'sheet' ? sheetLayouts(design, s.id) : [];
        const bars = s.kind === 'timber' ? timberLengths(design, s.id) : null;
        return (
          <section key={s.id} className="workshop-group">
            <h3>{s.name} <span>{ls.reduce((a, l) => a + l.qty, 0)} pieces</span></h3>
            <table className="cut-table">
              <tbody>
                {ls.map((l) => (
                  <tr key={l.ids.join()} className={l.ids.includes(ws.partId ?? '') ? 'on' : ''} onClick={() => ws.set({ partId: l.ids[0] })}>
                    <td className="qty">{l.qty}×</td>
                    <td className="size">{dims(l.cut)}</td>
                    <td>{l.names.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sheets.map((l, i) => <SheetSvg key={i} layout={l} n={i + 1} of={sheets.length} />)}
            {bars && (
              <p className="workshop-note">
                {bars.lengths} × {s.length} cm: {bars.bars.map((b) => b.map(r1).join(' + ')).join(' | ')}
              </p>
            )}
          </section>
        );
      })}
    </>
  );
}

function ShopTab({ design }: { design: Design }) {
  const lines = shoppingList(design);
  const sections = [...new Set(lines.map((l) => l.section))];
  const copy = async () => {
    const text = sections
      .map((s) => `${s}\n${lines.filter((l) => l.section === s).map((l) => `- ${l.qty}  ${l.name}${l.spec ? ` (${l.spec})` : ''}${l.note ? ` - ${l.note}` : ''}`).join('\n')}`)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      useStore.getState().toast('Shopping list copied.');
    } catch {
      window.prompt('Copy this', text);
    }
  };
  return (
    <>
      <p className="workshop-intro">
        What to buy for this design. <button className="link-button" onClick={copy}>📋 Copy as text</button>
      </p>
      {sections.map((s) => (
        <section key={s} className="workshop-group">
          <h3>{s}</h3>
          <ul className="shop-list">
            {lines.filter((l) => l.section === s).map((l, i) => (
              <li key={i}>
                <span className="qty">{l.qty}</span>
                <span>
                  <strong>{l.name}</strong>
                  {l.spec && <em>{l.spec}</em>}
                  {l.note && <em>{l.note}</em>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** What a build step needs, one line per kind of piece: ✂️ timber you cut yourself (with its length), 🪵 plywood
 *  from the shop, 🔩 hardware, 🏠 things we already have. */
function StepNeeds({ design, parts }: { design: Design; parts: DesignPart[] }) {
  const lines = new Map<string, { icon: string; qty: number; name: string; size: string; from?: string }>();
  for (const p of parts) {
    const stock = design.stock.find((x) => x.id === p.stock);
    const kind = stock?.kind ?? 'hardware';
    const icon = kind === 'timber' ? '✂️' : kind === 'sheet' ? '🪵' : kind === 'owned' ? '🏠' : '🔩';
    // hardware / things we have: the stock's own name (it says the size); wood: the part's name without side / number
    const name = kind === 'hardware' || kind === 'owned'
      ? (stock?.name ?? p.name).replace(/ \(.*$/, '')
      : p.name.replace(/ \(.*$/, '').replace(/,.*$/, '').replace(/ (left|right|front|back|l|r|\d+)$/i, '').replace(/ (left|right|front|back|l|r|\d+)$/i, '');
    const size = p.cut ? p.cut.map((v) => Math.round(v * 10) / 10).join(' × ') : '';
    const key = `${p.stock}|${name}|${size}`;
    const line = lines.get(key) ?? { icon, qty: 0, name, size, from: kind === 'timber' ? stock?.name : undefined };
    line.qty++;
    lines.set(key, line);
  }
  return (
    <ul className="steps-needs">
      {[...lines.values()].map((l, i) => (
        <li key={i}>
          <span className="needs-icon">{l.icon}</span> <b>{l.qty} ×</b> {l.name}
          {l.size && <span className="needs-size"> {l.from ? `cut ${l.size.split(' × ')[0]} cm` : `${l.size} cm`}</span>}
          {l.from && <span className="needs-from"> from {l.from.replace(/^Planed /, '').toLowerCase()}</span>}
        </li>
      ))}
    </ul>
  );
}

/** `**word**` → bold (build step text). */
function bold(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
}

function StepsTab({ design }: { design: Design }) {
  const ws = useWorkshop();
  return (
    <>
      <p className="workshop-intro">Click a step: the 3D view shows the build up to it, its new parts in blue. [ ] (or Page Up / Down) to step.</p>
      <ol className="steps">
        {design.steps.map((s, i) => {
          const n = i + 1;
          const parts = design.parts.filter((p) => p.step === n && p.bom !== false);
          return (
            <li key={n} ref={(el) => { if (el && ws.step === n) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }} className={ws.step === n ? 'on' : ''} onClick={() => ws.set({ step: ws.step === n ? null : n, partId: null, alone: false })}>
              <h4>{n}. {s.title}</h4>
              {s.text.length > 1 ? <ul className="steps-lines">{s.text.map((t, k) => <li key={k}>{bold(t)}</li>)}</ul> : s.text.map((t, k) => <p key={k}>{bold(t)}</p>)}
              {parts.length > 0 && <StepNeeds design={design} parts={parts} />}
            </li>
          );
        })}
      </ol>
      {ws.step !== null && <button className="link-button" onClick={() => ws.set({ step: null })}>Show everything</button>}
    </>
  );
}

function ChecksTab({ design, file }: { design: Design; file: DesignFile }) {
  return (
    <>
      <section className="workshop-group">
        <h3>Checks</h3>
        <ul className="check-list">
          {design.checks.map((c, i) => <li key={i}>{c.ok ? '✅' : '⚠️'} {c.text}</li>)}
          <li>⚖️ All together ~{Math.round(designWeight(design))} kg</li>
        </ul>
      </section>
      {file.notes.length > 0 && (
        <section className="workshop-group">
          <h3>Notes</h3>
          <ul className="check-list">{file.notes.map((n, i) => <li key={i}>📝 {n}</li>)}</ul>
        </section>
      )}
      {file.assumptions.length > 0 && (
        <section className="workshop-group">
          <h3>Assumptions (not measured yet)</h3>
          <ul className="check-list">{file.assumptions.map((a, i) => <li key={i}>🔍 <code>{a.path}</code> {a.note}</li>)}</ul>
        </section>
      )}
      <section className="workshop-group">
        <h3>Sizes (design.json)</h3>
        <table className="cut-table">
          <tbody>
            {Object.entries(file.params).map(([k, v]) => (
              <tr key={k}>
                <td className="size">{String(v.default)}</td>
                <td><code>{k}</code> {v.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
