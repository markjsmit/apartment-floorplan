import { create } from 'zustand';
import type { MoveKey } from '../../scene/input';

/** Movement keys held in the Workshop (the same keys as walking in the house, Mark), and pending look deltas (degrees).
 *  Separate from the house's, so the house camera behind the Workshop doesn't walk along. */
export const wsHeld = new Set<MoveKey>();
export const wsLook = { yaw: 0, pitch: 0 };

// 🪚 Workshop: a screen over the 3D house for furniture designs (designs/<id>/design.json), like the gallery.
// The address bar carries `workshop=<id>` (or `workshop=1` = the first design) + `part`, `wstate`, `step`, `explode`,
// `alone`, so a link (and `npm run design -- snap`) opens exactly that view. `wclean=1` hides the panels (renders).

export type WorkshopTab = 'parts' | 'cut' | 'shop' | 'steps' | 'checks';

type WorkshopState = {
  open: boolean;
  designId: string | null;
  partId: string | null;
  /** the design's state shown (null = its first) */
  state: string | null;
  /** build step shown (1-based): the parts up to it, its own parts highlighted; null = everything */
  step: number | null;
  /** 0..1 */
  explode: number;
  /** only the selected part, with its sizes */
  alone: boolean;
  tab: WorkshopTab;
  /** 📏 measure mode: clicks set 2 points instead of picking parts */
  measure: boolean;
  /** the measured points (design space, cm) and the parts they're on */
  measurePts: { p: [number, number, number]; id: string; name: string }[];
  show: (designId?: string | null) => void;
  close: () => void;
  set: (s: Partial<Pick<WorkshopState, 'designId' | 'partId' | 'state' | 'step' | 'explode' | 'alone' | 'tab' | 'measure' | 'measurePts'>>) => void;
};

const KEYS = ['workshop', 'part', 'wstate', 'step', 'explode', 'alone', 'wtab'] as const;
const TAB_IDS: WorkshopTab[] = ['parts', 'cut', 'shop', 'steps', 'checks'];

function syncUrl(s: WorkshopState) {
  const q = new URLSearchParams(location.search);
  KEYS.forEach((k) => q.delete(k));
  if (s.open) {
    q.set('workshop', s.designId ?? '1');
    if (s.partId) q.set('part', s.partId);
    if (s.state) q.set('wstate', s.state);
    if (s.step) q.set('step', String(s.step));
    if (s.explode) q.set('explode', String(Math.round(s.explode * 100) / 100));
    if (s.alone) q.set('alone', '1');
    if (s.tab !== 'parts') q.set('wtab', s.tab);
  }
  history.replaceState(null, '', `?${q.toString()}`);
}

/** The workshop view a link asks for (null = no workshop in the link). */
export function parseWorkshopParams(search: string): Partial<WorkshopState> | null {
  const q = new URLSearchParams(search);
  const w = q.get('workshop');
  if (!w) return null;
  const step = Number(q.get('step'));
  const explode = Number(q.get('explode'));
  return {
    open: true,
    designId: w === '1' ? null : w,
    partId: q.get('part'),
    state: q.get('wstate'),
    step: Number.isFinite(step) && step > 0 ? step : null,
    explode: Number.isFinite(explode) ? Math.min(1, Math.max(0, explode)) : 0,
    alone: q.get('alone') === '1',
    tab: TAB_IDS.find((t) => t === q.get('wtab')) ?? 'parts',
  };
}

export const useWorkshop = create<WorkshopState>((set, get) => ({
  open: false,
  designId: null,
  partId: null,
  state: null,
  step: null,
  explode: 0,
  alone: false,
  tab: 'parts',
  measure: false,
  measurePts: [],
  show: (designId = null) => {
    set({ open: true, designId: designId ?? get().designId });
    syncUrl(get());
  },
  close: () => {
    set({ open: false });
    syncUrl(get());
  },
  set: (s) => {
    set(s);
    syncUrl(get());
  },
}));
