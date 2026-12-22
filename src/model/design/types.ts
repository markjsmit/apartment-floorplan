import { z } from 'zod';
import { AssumptionSchema, type AssetState, type Part, type Vec3 } from '../schema';

// 🪚 Furniture designs: things Mark builds himself, defined part by part (every board, batten, hinge and leg he has to
// buy or cut), separate from the house. A design lives in designs/<id>/design.json (the knobs: sizes, choices, notes)
// and a design generator in src/model/design/ (how it's built: the parts, their poses per state, the build steps).
// A room uses one as an ordinary item: { "asset": "design/<id>" } (see designAsset).

export const DesignFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  /** which design generator builds it (designGenerators) */
  generator: z.string(),
  /** the knobs, all cm unless the description says otherwise; an item using the design can override them */
  params: z.record(z.object({ default: z.unknown(), description: z.string().optional() })).default({}),
  /** how sure we are: measured / Mark's estimate / my guess */
  assumptions: z.array(AssumptionSchema).default([]),
  /** loose notes for the build (shown in the 🪚 Workshop) */
  notes: z.array(z.string()).default([]),
  /** where the design is in the house, for "Show in the house" */
  usedIn: z.array(z.object({ room: z.string(), item: z.string(), version: z.string().default('current') })).default([]),
});
export type DesignFile = z.infer<typeof DesignFileSchema>;

/** What a part is made of: a stock line in the shopping list. */
export type Stock = {
  id: string;
  name: string;
  /** sheet = cut from plywood sheets, timber = cut from lengths, hardware = bought as is, owned = we have it */
  kind: 'sheet' | 'timber' | 'hardware' | 'owned';
  /** sheet size (cm) for the sheet estimate */
  sheet?: [number, number];
  /** stock length (cm) for timber */
  length?: number;
  /** cm */
  thickness?: number;
  /** how to ask for it in a shop */
  spec?: string;
  /** g/cm³ (sheet / timber), for the weight */
  density?: number;
  /** kg per piece (hardware / owned) */
  weight?: number;
};

/**
 * One physical piece. The 3D geometry (box etc.) is the piece itself in its home pose (the design's first state); the
 * other states move it. `cut` = its size for the cut list (length × width × thickness, cm). Hardware parts count once
 * each; a part with `bom: false` is only drawn (the second leaf of a hinge).
 */
export type DesignPart = Part & {
  name: string;
  /** assembly it belongs to (base, housing, bed, desk...) = the section in the house */
  group: string;
  stock: string;
  cut?: [number, number, number];
  /** which cut dimension lies along x, y, z (indexes into cut): the Workshop draws boards and battens from cut + orient */
  orient?: [number, number, number];
  notes?: string;
  /** build step (1-based) it's added in */
  step: number;
  bom?: boolean;
  /** parts drawn with it when it's shown alone (a hinge's leaves, the second leg of a pair) */
  with?: string[];
};

/** A build step. `text`: short lines, `**bold**` for what to find. `state`: how the 3D view shows the design at this step (e.g. the bed lying down while it is built). */
export type DesignStep = { title: string; text: string[]; state?: string };
export type DesignCheck = { ok: boolean; text: string };
/** A pencil line on the wood (cm, design space): drawn green in its `step`, dark in the later `steps` that use it. */
export type DesignMark = { id: string; name: string; from: Vec3; to: Vec3; step: number; steps: number[] };
/** Things that aren't drawn but have to be bought (screws, glue, finish). */
export type ExtraLine = { name: string; qty: string; note?: string };

export type Design = {
  parts: DesignPart[];
  states: AssetState[];
  interactions: { part: string; action: 'cycleStates'; states?: string[] }[];
  groups: { id: string; name: string; explode: Vec3 }[];
  stock: Stock[];
  steps: DesignStep[];
  checks: DesignCheck[];
  extras: ExtraLine[];
  marks?: DesignMark[];
  /** extra poses only the build steps use (e.g. the bed frame upside down on the floor); not states of the furniture */
  buildStates?: AssetState[];
};

export type DesignGenerator = (params: Record<string, unknown>) => Design;
