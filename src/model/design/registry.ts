import type { AssetState, FurnitureAsset, Part } from '../schema';
import type { Design, DesignFile, DesignGenerator, DesignPart } from './types';
import { wallBed } from './wallBed';

// Design generators by name (design.json → "generator"). A room item uses a design as asset `design/<id>`: the
// bundle adds one furniture asset per design whose procedural generator is `design:<generator>` (see designAsset).

export const designGenerators: Record<string, DesignGenerator> = {
  'wall-bed': wallBed,
};

export const DESIGN_PREFIX = 'design/';

export function designDefaults(file: DesignFile): Record<string, unknown> {
  return Object.fromEntries(Object.entries(file.params).map(([k, v]) => [k, v.default]));
}

export function computeDesign(file: DesignFile, overrides: Record<string, unknown> = {}): Design {
  const gen = designGenerators[file.generator];
  if (!gen) throw new Error(`unknown design generator "${file.generator}"`);
  return gen({ ...designDefaults(file), ...overrides });
}

/** A design part as a plain furniture part (drops the build info). */
export function toPart(p: DesignPart): Part {
  const { name: _n, group: _g, stock: _s, cut: _c, notes: _no, step: _st, bom: _b, with: _w, ...part } = p;
  return part;
}

/** The furniture asset a room item gets for `design/<id>`. */
export function designAsset(file: DesignFile, design: Design): FurnitureAsset {
  return {
    id: `${DESIGN_PREFIX}${file.id}`,
    name: file.name,
    tags: ['diy', 'design', 'workshop'],
    description: `${file.description ?? ''} 🪚 Workshop design: designs/${file.id}/design.json`.trim(),
    source: { kind: 'procedural', generator: `design:${file.generator}`, license: 'self-made', notes: `🪚 Workshop design ${file.id}` },
    params: file.params,
    parts: [],
    states: design.states.map((s): AssetState => ({ id: s.id, name: s.name, parts: {} })),
    defaultState: design.states[0]?.id,
    interactions: [],
  };
}

/** The generator entries (`design:<name>`) for the furniture generator registry. */
export const designFurnitureGenerators = Object.fromEntries(
  Object.entries(designGenerators).map(([name, gen]) => [
    `design:${name}`,
    (params: Record<string, unknown>) => {
      const d = gen(params);
      // in the house the screws stay out (they're inside the wood anyway, and cost draw calls)
      const parts = d.parts.filter((p) => !p.tags?.includes('screw'));
      const keep = new Set(parts.map((p) => p.id));
      const states = d.states.map((st) => ({ ...st, parts: Object.fromEntries(Object.entries(st.parts).filter(([id]) => keep.has(id))) }));
      return { parts: parts.map(toPart), states, interactions: d.interactions };
    },
  ]),
);
