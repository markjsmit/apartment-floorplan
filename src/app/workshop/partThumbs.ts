import {
  AmbientLight, Box3, DefaultLoadingManager, DirectionalLight, Euler, Group, HemisphereLight, Mesh, PerspectiveCamera, Scene, SRGBColorSpace,
  Vector3, WebGLRenderer,
} from 'three';
import type { Bundle } from '../../model/bundle';
import type { Part } from '../../model/schema';
import { partGeometry } from '../../scene/cmGeometry';
import { drawnGeometry } from '../../model/design/drawn';
import type { DesignPart } from '../../model/design/types';
import { getMaterial } from '../../scene/materials';

// One small offscreen renderer that draws every design part on its own (a picture per piece for the parts list).
// Pictures are cached per part look; when textures finish loading they're drawn again.

const W = 320;
const H = 220;
const DEG = Math.PI / 180;
let renderer: WebGLRenderer | null = null;
const cache = new Map<string, string>();
let version = 0;
const listeners = new Set<() => void>();

// textures arrive later than the first pictures: redraw then (keeps any handler set before us)
const prevOnLoad = DefaultLoadingManager.onLoad;
DefaultLoadingManager.onLoad = () => {
  prevOnLoad?.();
  cache.clear();
  version++;
  listeners.forEach((l) => l());
};

export function subscribeThumbs(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export const thumbsVersion = () => version;

function keyOf(p: Part, extra: Part[]): string {
  return JSON.stringify([p.geometry, p.material, p.color, p.rotation, extra.map((x) => [x.id, x.geometry, x.position, x.rotation])]);
}

/** A PNG data URL of the part alone: longest side lying left-right, seen from the front-right, a bit from above. */
export function partThumb(bundle: Bundle | null, part: Part, companions: Part[] = []): string | null {
  if (!part.geometry || part.geometry.type === 'model') return null;
  const key = keyOf(part, companions);
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    if (!renderer) {
      renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
      renderer.setSize(W, H, false);
      renderer.outputColorSpace = SRGBColorSpace;
    }
    const scene = new Scene();
    scene.add(new AmbientLight('#ffffff', 0.9));
    scene.add(new HemisphereLight('#ffffff', '#8a8070', 1.2));
    const sun = new DirectionalLight('#ffffff', 2.2);
    sun.position.set(2, 3, 2.5);
    scene.add(sun);
    // the part (+ companions, placed around it as in the design) in one group
    const mesh = new Group();
    for (const p of [part, ...companions]) {
      if (!p.geometry || p.geometry.type === 'model') continue;
      const m = new Mesh(partGeometry(drawnGeometry(p as DesignPart)), getMaterial(bundle, p.material, p.color, p.glass));
      m.rotation.copy(new Euler(p.rotation[0] * DEG, p.rotation[1] * DEG, p.rotation[2] * DEG));
      m.position.set(p.position[0] - part.position[0], p.position[1] - part.position[1], p.position[2] - part.position[2]);
      mesh.add(m);
    }
    // lay it down: the longest side left-right, the shortest front-back... except thin boards stay upright facing us
    const size = new Box3().setFromObject(mesh).getSize(new Vector3());
    if (size.y > size.x && size.y >= size.z) mesh.rotateOnWorldAxis(new Vector3(0, 0, 1), Math.PI / 2);
    else if (size.z > size.x && size.z >= size.y) mesh.rotateOnWorldAxis(new Vector3(0, 1, 0), Math.PI / 2);
    scene.add(mesh);
    const box = new Box3().setFromObject(mesh);
    const centre = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2;
    const cam = new PerspectiveCamera(28, W / H, 0.1, 10000);
    const dir = new Vector3(0.55, 0.5, 1).normalize();
    // fit the bounding sphere into the narrower (vertical) field of view
    const dist = (radius / Math.sin((28 / 2) * DEG)) * 0.92;
    cam.position.copy(centre).addScaledVector(dir, dist);
    cam.lookAt(centre);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    cache.set(key, url);
    return url;
  } catch {
    return null;
  }
}
