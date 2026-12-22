import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Billboard, Edges, Html, Line, OrbitControls, Text } from '@react-three/drei';
import { MOUSE, Box3, Color, Euler, Matrix4, MeshStandardMaterial, NeutralToneMapping, PCFSoftShadowMap, Quaternion, Vector3, type Group, type Material, type Mesh } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { Design, DesignPart } from '../../model/design/types';
import { drawnGeometry } from '../../model/design/drawn';
import type { Vec3 } from '../../model/schema';
import { partTransform } from '../../model/assets';
import { partGeometry } from '../../scene/cmGeometry';
import { getMaterial } from '../../scene/materials';
import { useStore } from '../store';
import { wsHeld, wsLook } from './workshopStore';
import { mouseLook } from '../../scene/input';
import { useWorkshop } from './workshopStore';
import labelFont from '../../../assets/fonts/inter-latin-600-normal.woff?url';

declare global {
  interface Window { __designReady?: boolean }
}

const DEG = Math.PI / 180;
const r1 = (v: number) => Math.round(v * 10) / 10;

const ghostCache = new Map<string, Material>();
/** see-through copy of a material: 0.16 = barely there (around a selected part), 0.5 = earlier build steps */
function ghost(m: Material, opacity = 0.16): Material {
  const key = `${m.uuid}|${opacity}`;
  let g = ghostCache.get(key);
  if (!g) {
    g = (m as MeshStandardMaterial).clone();
    g.transparent = true;
    g.opacity = opacity;
    g.depthWrite = false;
    ghostCache.set(key, g);
  }
  return g;
}
// the current build step's screws + brackets: bright green, so you see exactly what to put in
const fastenerNow = new MeshStandardMaterial({ color: '#22e06b', emissive: new Color('#11b84f'), emissiveIntensity: 0.9, roughness: 0.4 });
const isFastener = (p: DesignPart) => !!p.tags?.includes('screw') || p.stock === 'angle-bracket';
const glowCache = new Map<string, Material>();
function glow(m: Material): Material {
  let g = glowCache.get(m.uuid);
  if (!g) {
    const c = (m as MeshStandardMaterial).clone();
    c.emissive = new Color('#2f8cff');
    c.emissiveIntensity = 0.45;
    g = c;
    glowCache.set(m.uuid, g);
  }
  return g;
}

// ---- what the current step's screws + brackets go into: those older parts get a thin dark outline ----
type Pose = { position: Vec3; rotationDeg: Vec3 };
function partBox(p: DesignPart, pose: Pose, grow = 0): Box3 | null {
  if (!p.geometry || p.geometry.type === 'model') return null;
  const g = partGeometry(drawnGeometry(p));
  if (!g.boundingBox) g.computeBoundingBox();
  const m = new Matrix4().makeRotationFromEuler(new Euler(...(pose.rotationDeg.map((d) => d * DEG) as Vec3))).setPosition(...pose.position);
  return g.boundingBox!.clone().applyMatrix4(m).expandByScalar(grow);
}
/** does the screw (a cylinder standing along its local y) pass through the box? (slab test on its centre line) */
function screwHits(p: DesignPart, pose: Pose, box: Box3): boolean {
  if (p.geometry?.type !== 'cylinder') return false;
  const axis = new Vector3(0, 1, 0).applyEuler(new Euler(...(pose.rotationDeg.map((d) => d * DEG) as Vec3)));
  const c = new Vector3(...pose.position);
  const a = c.clone().addScaledVector(axis, -p.geometry.height / 2);
  const d = axis.clone().multiplyScalar(p.geometry.height);
  let t0 = 0;
  let t1 = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    const lo = box.min[k] + 0.05;
    const hi = box.max[k] - 0.05;
    if (Math.abs(d[k]) < 1e-9) {
      if (a[k] < lo || a[k] > hi) return false;
      continue;
    }
    let u = (lo - a[k]) / d[k];
    let v = (hi - a[k]) / d[k];
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

/** The state the 3D view shows: a build step's own pose (e.g. the bed upside down) wins over the chosen state. */
export function shownState(design: Design, step: number | null, stateId: string | null) {
  const stepState = step !== null ? design.steps[step - 1]?.state : undefined;
  return [...design.states, ...(design.buildStates ?? [])].find((s) => s.id === (stepState ?? stateId)) ?? design.states[0];
}
/** A part's box (cm, design space) as the view shows it in that state. */
export function posedBox(p: DesignPart, state: ReturnType<typeof shownState>): Box3 | null {
  return partBox(p, partTransform(p, state.parts[p.id]));
}

/** 3D view of a design: all parts in the chosen state (exploded, up to a build step), or one part alone with its sizes. */
export function DesignCanvas({ design, clean }: { design: Design; clean: boolean }) {
  return (
    <Canvas
      shadows={{ type: PCFSoftShadowMap }}
      dpr={[1, 2]}
      camera={{ fov: 35, near: 1, far: 20000, position: [260, 200, 380] }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = NeutralToneMapping;
      }}
      onPointerMissed={(e) => e.type === 'click' && !useWorkshop.getState().alone && useWorkshop.getState().set({ partId: null })}
    >
      {/* furniture design, not the room: a dark neutral background the wood stands out against */}
      <color attach="background" args={['#2b2e33']} />
      <ambientLight intensity={0.7} />
      <hemisphereLight args={['#ffffff', '#9a9080', 1.1]} />
      <directionalLight position={[200, 400, 300]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-300} shadow-camera-right={300} shadow-camera-top={300} shadow-camera-bottom={-300} shadow-camera-far={1500} shadow-bias={-0.0005} />
      <Scene design={design} clean={clean} />
      {/* like the house (Mark): keys walk + turn, two-finger swipe looks, pinch zooms, middle click = mouse look;
          dragging with the mouse still orbits (left) / pans (right) around what you look at */}
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} maxPolarAngle={Math.PI * 0.95} enableZoom={false}
        mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: -1 as MOUSE, RIGHT: MOUSE.PAN }} />
      <HouseKeys />
    </Canvas>
  );
}

function Scene({ design, clean }: { design: Design; clean: boolean }) {
  const ws = useWorkshop();
  const bundle = useStore((s) => s.bundle);
  // a build step can say how to show the design (the bed lying down while it is built)
  const stepState = ws.step !== null ? design.steps[ws.step - 1]?.state : undefined;
  const state = shownState(design, ws.step, ws.state);
  const selected = design.parts.find((p) => p.id === ws.partId) ?? null;
  const alone = ws.alone && !!selected;
  const groupRef = useRef<Group>(null);

  // exploded view: each group moves along its own direction, each part a little away from the middle
  const centre = useMemo(() => {
    const c = new Vector3();
    design.parts.forEach((p) => c.add(new Vector3(...p.position)));
    return c.divideScalar(Math.max(1, design.parts.length));
  }, [design]);
  const explodeOf = (p: DesignPart, pos: Vec3): Vec3 => {
    const e = ws.explode;
    if (!e) return [0, 0, 0];
    const g = design.groups.find((x) => x.id === p.group)?.explode ?? [0, 0, 0];
    const k = 0.35;
    return [(g[0] + (pos[0] - centre.x) * k) * e, (g[1] + (pos[1] - centre.y) * k) * e, (g[2] + (pos[2] - centre.z) * k) * e];
  };

  // a part alone comes with its companions (a hinge's leaves, the second leg of a pair), around the part itself
  const aloneSet = alone ? [selected!, ...(selected!.with ?? []).flatMap((id) => design.parts.filter((p) => p.id === id))] : [];
  const rel = (p: DesignPart): Vec3 => [p.position[0] - selected!.position[0], p.position[1] - selected!.position[1], p.position[2] - selected!.position[2]];
  const shown = alone
    ? aloneSet
    : design.parts.filter((p) => !p.hidden && (ws.step === null || p.step <= ws.step));
  const highlighted = (p: DesignPart) => (selected ? p.id === selected.id : ws.step !== null && p.step === ws.step);
  const ghosted = (p: DesignPart) => !alone && !!selected && p.id !== selected.id;

  // the step's fasteners → the older parts they go into (outlined), the step's pencil lines (green) + older ones it uses (dark)
  const touched = useMemo(() => {
    const out = new Set<string>();
    if (ws.step === null || selected) return out;
    const poseOf = (p: DesignPart) => partTransform(p, state.parts[p.id]);
    const now = design.parts.filter((p) => p.step === ws.step && isFastener(p) && !p.id.endsWith('-head'));
    if (!now.length) return out;
    const older = design.parts.filter((p) => p.step < ws.step! && !isFastener(p) && !p.hidden);
    for (const o of older) {
      const ob = partBox(o, poseOf(o));
      if (!ob) continue;
      for (const f of now) {
        const fp = poseOf(f);
        const hit = f.tags?.includes('screw') ? screwHits(f, fp, ob) : !!partBox(f, fp, 0.2)?.intersectsBox(ob);
        if (hit) { out.add(o.id); break; }
      }
    }
    return out;
  }, [design, ws.step, state, selected]);
  const marks = !alone && ws.step !== null && !selected ? (design.marks ?? []).filter((m) => m.step === ws.step || m.steps.includes(ws.step!)) : [];

  const fitKey = `${alone ? selected!.id : 'all'}|${ws.designId}|${stepState ?? ws.state}|${ws.explode > 0.3 ? 'x' : ''}`;

  return (
    <>
      {!alone && (
        <>
          {/* no room: only a floor that catches the shadow, so the piece stands somewhere */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 150]} receiveShadow>
            <planeGeometry args={[900, 900]} />
            <shadowMaterial opacity={0.3} />
          </mesh>
        </>
      )}
      <group ref={groupRef}>
        {shown.map((p) => {
          const pose = alone ? { position: rel(p), rotationDeg: p.rotation, visible: true } : partTransform(p, state.parts[p.id]);
          const off = alone ? [0, 0, 0] : explodeOf(p, pose.position);
          const base = getMaterial(bundle, p.material, p.color, p.glass);
          // build steps: the step's own parts glow, everything built before is see-through
          const earlier = !selected && ws.step !== null && p.step < ws.step;
          const now = highlighted(p) && !alone;
          const material = now && isFastener(p) && !selected ? fastenerNow : now ? glow(base) : ghosted(p) ? ghost(base) : earlier ? ghost(base, 0.5) : base;
          return (
            <PartMesh
              key={p.id}
              part={p}
              position={[pose.position[0] + off[0], pose.position[1] + off[1], pose.position[2] + off[2]]}
              rotationDeg={pose.rotationDeg}
              visible={pose.visible}
              material={material}
              outline={touched.has(p.id) ? 'touched' : selected?.id === p.id && !alone ? 'picked' : undefined}
              onPick={(pt) => {
                if (alone) return;
                if (ws.measure) {
                  const pts = ws.measurePts.length >= 2 ? [] : ws.measurePts;
                  ws.set({ measurePts: [...pts, { p: pt, id: p.id, name: p.name }] });
                } else ws.set({ partId: ws.partId === p.id ? null : p.id });
              }}
            />
          );
        })}
        {marks.map((m) => (
          <Line key={m.id} points={[m.from, m.to]} color={m.step === ws.step ? '#22e06b' : '#111316'} lineWidth={m.step === ws.step ? 4 : 2.5} />
        ))}
      </group>
      {alone && selected && <Dimensions parts={aloneSet.map((p) => ({ part: p, at: rel(p) }))} />}
      {!alone && ws.measure && <MeasureMarks pts={ws.measurePts.map((m) => m.p)} />}
      {/* a part picked in the whole design: its sizes right where it sits (to check the design by hand) */}
      {!alone && selected && !ws.explode && posedBox(selected, state) && <Dimensions key={selected.id + (stepState ?? ws.state)} parts={[]} box={posedBox(selected, state)!} />}
      <Fit target={groupRef} fitKey={fitKey} clean={clean} alone={alone} />
    </>
  );
}

function PartMesh({ part, position, rotationDeg, visible, material, onPick, outline }: {
  part: DesignPart; position: Vec3; rotationDeg: Vec3; visible: boolean; material: Material; onPick: (point: Vec3) => void; outline?: 'touched' | 'picked';
}) {
  const ref = useRef<Mesh | null>(null);
  const target = useRef({ pos: new Vector3(), quat: new Quaternion() });
  target.current.pos.set(...position);
  target.current.quat.setFromEuler(new Euler(rotationDeg[0] * DEG, rotationDeg[1] * DEG, rotationDeg[2] * DEG));
  const init = useRef(false);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (!init.current) {
      m.position.copy(target.current.pos);
      m.quaternion.copy(target.current.quat);
      init.current = true;
      return;
    }
    const k = 1 - Math.exp(-dt * 9);
    m.position.lerp(target.current.pos, k);
    m.quaternion.slerp(target.current.quat, k);
  });
  if (!part.geometry || part.geometry.type === 'model') return null;
  return (
    <mesh
      ref={ref}
      geometry={partGeometry(drawnGeometry(part))}
      material={material}
      visible={visible}
      castShadow
      receiveShadow
      userData={{ part: part.id }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta > 6) return;
        onPick([e.point.x, e.point.y, e.point.z]);
      }}
      onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = ''; }}
    >
      {/* an older part this step's screws go into: thin dark outline */}
      {outline === 'touched' && <Edges color="#0e1013" threshold={20} lineWidth={1.5} />}
      {/* the part picked in the list or the view: a bright outline, so you find it in the whole design */}
      {outline === 'picked' && <Edges color="#3aa0ff" threshold={20} lineWidth={3} />}
    </mesh>
  );
}

/** 📏 the measured points: dots, the line between them and its length. */
function MeasureMarks({ pts }: { pts: Vec3[] }) {
  if (!pts.length) return null;
  const [a, b] = pts;
  const d = b ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : 0;
  return (
    <group>
      {pts.map((p, i) => (
        <mesh key={i} position={p} renderOrder={10}>
          <sphereGeometry args={[0.7, 16, 12]} />
          <meshBasicMaterial color="#ffd23f" depthTest={false} />
        </mesh>
      ))}
      {b && <Line points={[a, b]} color="#ffd23f" lineWidth={2.5} depthTest={false} />}
      {b && (
        <Html position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} center zIndexRange={[20, 0]}>
          <div className="measure-label">{r1(d)} cm</div>
        </Html>
      )}
    </group>
  );
}

/** Size lines along the three axes (cm) around a part (and its companions). */
function Dimensions({ parts, box: given }: { parts: { part: DesignPart; at: Vec3 }[]; box?: Box3 }) {
  const box = useMemo(() => {
    if (given) return given.clone();
    const b = new Box3();
    for (const { part, at } of parts) {
      if (!part.geometry || part.geometry.type === 'model') continue;
      const g = partGeometry(drawnGeometry(part)).clone();
      g.applyQuaternion(new Quaternion().setFromEuler(new Euler(part.rotation[0] * DEG, part.rotation[1] * DEG, part.rotation[2] * DEG)));
      g.translate(...at);
      g.computeBoundingBox();
      b.union(g.boundingBox!);
    }
    return b;
  }, [parts.map((p) => p.part.id).join()]);
  const { min, max } = box;
  const size = box.getSize(new Vector3());
  const big = Math.max(size.x, size.y, size.z);
  const pad = Math.max(0.8, big * 0.07);
  const font = Math.max(0.9, big * 0.05);
  const dims: { from: Vec3; to: Vec3; label: string; at: Vec3 }[] = [
    { from: [min.x, min.y - pad, max.z + pad], to: [max.x, min.y - pad, max.z + pad], label: `${r1(size.x)}`, at: [(min.x + max.x) / 2, min.y - pad - font, max.z + pad] },
    { from: [min.x - pad, min.y, max.z + pad], to: [min.x - pad, max.y, max.z + pad], label: `${r1(size.y)}`, at: [min.x - pad - font * 1.6, (min.y + max.y) / 2, max.z + pad] },
    { from: [max.x + pad, min.y - pad, min.z], to: [max.x + pad, min.y - pad, max.z], label: `${r1(size.z)}`, at: [max.x + pad + font * 1.6, min.y - pad, (min.z + max.z) / 2] },
  ];
  return (
    <>
      {dims.map((d, i) => (
        <group key={i}>
          <Line points={[d.from, d.to]} color="#1f5fbf" lineWidth={2} />
          <Billboard position={d.at}>
            <Text fontSize={font} font={labelFont} color="#1f3f7a" anchorX="center" anchorY="middle" outlineWidth={font * 0.08} outlineColor="#ffffff">
              {d.label}
            </Text>
          </Billboard>
        </group>
      ))}
    </>
  );
}

const WALK = 120; // cm/s
const TURN = 100; // deg/s
const PITCH = 70; // deg/s

/** The house's controls in the Workshop: arrows walk + turn, W/S walk, A/D step sideways, E/C look up / down, a two-finger
 *  swipe looks around, a pinch moves forward / back, a middle click toggles mouse-look. The orbit centre stays in front of
 *  you, so dragging with the mouse still turns the design around what you look at. */
function HouseKeys() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const zoom = useRef(0);
  useEffect(() => {
    const el = gl.domElement;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey) zoom.current -= e.deltaY * 2; // pinch: forward / back
      else {
        wsLook.yaw -= e.deltaX * 0.15;
        wsLook.pitch -= e.deltaY * 0.15;
      }
    };
    const locked = () => document.pointerLockElement === el;
    const mdown = (e: MouseEvent) => {
      if (e.button !== 1) return;
      e.preventDefault();
      if (locked()) document.exitPointerLock();
      else el.requestPointerLock();
    };
    const mmove = (e: MouseEvent) => {
      if (!locked()) return;
      const l = mouseLook(e.movementX, e.movementY);
      wsLook.yaw += l.yaw;
      wsLook.pitch += l.pitch;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('mousedown', mdown);
    window.addEventListener('mousemove', mmove);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('mousedown', mdown);
      window.removeEventListener('mousemove', mmove);
      if (locked()) document.exitPointerLock();
    };
  }, [gl]);
  useFrame((_, raw) => {
    if (!controls) return;
    const dt = Math.min(raw, 0.1);
    let dyaw = wsLook.yaw;
    let dpitch = wsLook.pitch;
    wsLook.yaw = 0;
    wsLook.pitch = 0;
    if (wsHeld.has('left')) dyaw += TURN * dt;
    if (wsHeld.has('right')) dyaw -= TURN * dt;
    if (wsHeld.has('up')) dpitch += PITCH * dt;
    if (wsHeld.has('down')) dpitch -= PITCH * dt;
    const forward = (wsHeld.has('forward') ? 1 : 0) - (wsHeld.has('back') ? 1 : 0);
    const side = (wsHeld.has('strafeRight') ? 1 : 0) - (wsHeld.has('strafeLeft') ? 1 : 0);
    const push = zoom.current;
    zoom.current = 0;
    if (!dyaw && !dpitch && !forward && !side && !push) return;
    const off = controls.target.clone().sub(camera.position);
    const dist = Math.max(30, off.length());
    let yaw = Math.atan2(-off.x, -off.z) / DEG + dyaw;
    const pitch = Math.max(-80, Math.min(80, Math.asin(Math.max(-1, Math.min(1, off.y / off.length()))) / DEG + dpitch));
    const s = Math.sin(yaw * DEG);
    const c = Math.cos(yaw * DEG);
    const dir = new Vector3(-s * Math.cos(pitch * DEG), Math.sin(pitch * DEG), -c * Math.cos(pitch * DEG));
    if (forward || side) {
      const len = Math.hypot(forward, side);
      camera.position.x += ((-s * forward + c * side) / len) * WALK * dt;
      camera.position.z += ((-c * forward - s * side) / len) * WALK * dt;
    }
    if (push) camera.position.addScaledVector(dir, push * 0.1);
    yaw %= 360;
    controls.target.copy(camera.position).addScaledVector(dir, dist);
    camera.lookAt(controls.target);
    controls.update();
  });
  return null;
}

/** Frame what's shown when the view changes (keeps the viewing direction). Sets window.__designReady for snapshots. */
function Fit({ target, fitKey, clean, alone }: { target: React.RefObject<Group>; fitKey: string; clean: boolean; alone: boolean }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const size = useThree((s) => s.size);
  const pending = useRef(2);
  const camParam = useMemo(() => new URLSearchParams(location.search).get('wcam'), []);
  useEffect(() => {
    pending.current = 3;
    window.__designReady = false;
  }, [fitKey, controls]);
  useFrame(() => {
    if (pending.current <= 0 || !target.current || !controls) return;
    if (--pending.current > 0) return;
    const box = new Box3();
    target.current.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh && o.visible) box.expandByObject(o);
    });
    if (box.isEmpty()) return;
    const centre = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2;
    // a part alone: a 3/4 view from the front right, a bit from above (its size lines read best)
    let dir = alone ? new Vector3(0.75, 0.55, 1).normalize() : camera.position.clone().sub(controls.target).normalize();
    if (camParam) {
      // wcam=yaw,pitch (degrees): yaw 0 = straight at the front (+z), positive = from the right
      const [yaw, pitch] = camParam.split(',').map(Number);
      dir = new Vector3(Math.sin(yaw * DEG) * Math.cos(pitch * DEG), Math.sin(pitch * DEG), Math.cos(yaw * DEG) * Math.cos(pitch * DEG));
    }
    const fov = (camera as { fov?: number }).fov ?? 35;
    const aspect = size.width / Math.max(1, size.height);
    const half = Math.min(fov / 2, (Math.atan(Math.tan((fov / 2) * DEG) * aspect) / DEG));
    // room for the size lines (alone) and the panels over the view
    const dist = (radius / Math.sin(half * DEG)) * (alone ? 1.45 : clean ? 0.95 : 1.12);
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(dir, dist);
    camera.lookAt(centre);
    controls.update();
    setTimeout(() => (window.__designReady = true), 400);
  });
  return null;
}
