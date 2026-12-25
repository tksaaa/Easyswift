/** The yard: today's bookings as cars on three pads. Everything is drawn here from simple shapes; the logo is the owner's file, unchanged. */
import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, ExtrudeGeometry, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster, Scene, Shape, ShapeGeometry, SRGBColorSpace, TextureLoader, TubeGeometry, Vector2, Vector3, WebGLRenderer, type Material,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { STAGES, STAGE_COLOR, type Stage } from "@easyswift/shared/stages";

export interface YardCar { key: string; id: string; stage: Stage }
export interface YardOptions { rtl: boolean; still: boolean; onPick: (id: string) => void; onHover: (id: string | null, x: number, y: number) => void; onPlace: (stage: Stage, x: number, y: number) => void }
export interface Yard { cars: (list: YardCar[]) => void; paint: () => void; dispose: () => void }
interface Pad { x: number; z: number; w: number; d: number; slots: [number, number][] }
interface Unit { group: Group; body: Mesh[]; foam: Object3D; shine: Object3D; to: Vector3; id: string; stage: Stage }

const css = (name: string) => new Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888888");
/** Same car, same foam, on every visit. */
const seeded = (n: number) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };

function plate(w: number, d: number, r: number, h: number, bevel = 0.05) {
  const s = new Shape(), x = w / 2 - bevel, y = d / 2 - bevel;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new ExtrudeGeometry(s, { depth: h - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 }); g.rotateX(-Math.PI / 2); g.translate(0, bevel, 0); return g;
}
function side(draw: (s: Shape) => void, width: number, bevel: number) {
  const s = new Shape(); draw(s); const g = new ExtrudeGeometry(s, { depth: width - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 14 }); g.translate(0, 0, -(width - bevel * 2) / 2); return g;
}

export function createYard(canvas: HTMLCanvasElement, box: HTMLElement, o: YardOptions): Yard {
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  gl.toneMapping = NeutralToneMapping; gl.toneMappingExposure = 0.92; gl.shadowMap.enabled = true; gl.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), cam = new PerspectiveCamera(24, 1, 1, 120), trash: { dispose: () => void }[] = [], keep = <T extends { dispose: () => void }>(x: T) => { trash.push(x); return x; };
  const pm = new PMREMGenerator(gl), room = new RoomEnvironment(), env = keep(pm.fromScene(room, 0.04)); scene.environment = env.texture; scene.environmentIntensity = 0.42; room.dispose(); pm.dispose();
  scene.add(new HemisphereLight("#ffffff", "#6f86bd", 0.55));
  const sun = new DirectionalLight("#fff1dc", 2.1); sun.position.set(-7, 13, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.normalBias = 0.03; Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 34 }); scene.add(sun);

  const flow = o.rtl ? -1 : 1, std = (color: string, roughness = 0.6, metalness = 0) => keep(new MeshStandardMaterial({ color, roughness, metalness }));
  const ground = std("#ffffff", 0.85), edge = std("#ffffff", 0.7), bay = std("#ffffff", 0.75), line = std("#ffffff", 0.7);
  const paint: Record<Stage, Material> = {
    open: std("#b9a88a", 0.92), // dust
    washing: std("#3f64b4", 0.35, 0.1),
    completed: keep(new MeshPhysicalMaterial({ color: "#2f56ad", roughness: 0.2, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 })),
  };
  const glass = std("#142036", 0.12, 0.5), tyre = std("#1a1d24", 0.9), rim = std("#cfd6e3", 0.3, 0.8), lamp = keep(new MeshBasicMaterial({ color: "#fff3cf" })), tail = std("#c6322f", 0.4), white = std("#f7f9fd", 0.35), blue = std("#35559e", 0.4), gold = std("#edbf69", 0.4), suds = std("#ffffff", 0.25), star = keep(new MeshBasicMaterial({ color: "#ffd98a", side: DoubleSide, toneMapped: false })), trunk = std("#9a7a55", 0.95), leaf = keep(new MeshStandardMaterial({ color: "#3f8a5a", roughness: 0.8, side: DoubleSide }));
  const mesh = (g: BufferGeometry, m: Material, cast = true) => { const x = new Mesh(g, m); x.castShadow = cast; x.receiveShadow = true; return x; };

  /* Shared car parts, nose towards +x before the group is turned to face the viewer. */
  const G = {
    body: keep(side((s) => { s.moveTo(-1.1, 0.3); s.quadraticCurveTo(-1.16, 0.62, -1.02, 0.7); s.lineTo(-0.6, 0.74); s.lineTo(0.5, 0.72); s.quadraticCurveTo(1.02, 0.66, 1.12, 0.48); s.lineTo(1.12, 0.26); s.lineTo(0.98, 0.24); s.absarc(0.7, 0.24, 0.27, 0, Math.PI, false); s.lineTo(-0.42, 0.24); s.absarc(-0.69, 0.24, 0.27, 0, Math.PI, false); s.lineTo(-1.1, 0.24); }, 1.08, 0.05)),
    cabin: keep(side((s) => { s.moveTo(-0.86, 0.72); s.quadraticCurveTo(-0.62, 1.08, -0.36, 1.1); s.lineTo(0.08, 1.1); s.quadraticCurveTo(0.3, 1.06, 0.58, 0.72); }, 0.92, 0.05)),
    roof: keep(side((s) => { s.moveTo(-0.58, 1.06); s.quadraticCurveTo(-0.44, 1.15, -0.3, 1.16); s.lineTo(0.04, 1.16); s.quadraticCurveTo(0.16, 1.14, 0.24, 1.07); }, 0.9, 0.035)),
    wheel: keep(new CylinderGeometry(0.22, 0.22, 0.17, 22).rotateX(Math.PI / 2)), rim: keep(new CylinderGeometry(0.13, 0.13, 0.18, 10).rotateX(Math.PI / 2)),
    lamp: keep(new RoundedBoxGeometry(0.08, 0.13, 0.27, 2, 0.03)), grille: keep(new RoundedBoxGeometry(0.05, 0.12, 0.42, 2, 0.02)), bubble: keep(new IcosahedronGeometry(1, 2)),
    star: keep(new ShapeGeometry((() => { const s = new Shape(); s.moveTo(0, 1); s.quadraticCurveTo(0.12, 0.12, 1, 0); s.quadraticCurveTo(0.12, -0.12, 0, -1); s.quadraticCurveTo(-0.12, -0.12, -1, 0); s.quadraticCurveTo(-0.12, 0.12, 0, 1); return s; })())),
  };
  const at = (m: Object3D, x: number, y: number, z: number) => { m.position.set(x, y, z); return m; };
  const foams: InstancedMesh[] = [];
  function build(c: YardCar, n: number): Unit {
    const g = new Group(), shell = new Group(), body = [mesh(G.body, paint[c.stage]), mesh(G.roof, paint[c.stage])]; shell.add(...body, mesh(G.cabin, glass)); shell.rotation.y = -Math.PI / 2 - 0.3 * flow; g.add(shell);
    for (const x of [0.7, -0.69]) for (const z of [0.5, -0.5]) shell.add(at(mesh(G.wheel, tyre), x, 0.22, z), at(mesh(G.rim, rim, false), x, 0.22, z * 1.02));
    for (const z of [0.36, -0.36]) shell.add(at(mesh(G.lamp, lamp, false), 1.13, 0.5, z), at(mesh(G.lamp, tail, false), -1.12, 0.56, z)); shell.add(at(mesh(G.grille, glass, false), 1.14, 0.38, 0));
    const r = seeded(n * 97 + 11), foam = new InstancedMesh(G.bubble, suds, 54), m = new Matrix4(); foam.castShadow = true;
    for (let k = 0; k < 54; k++) { const x = r() * 2 - 1, top = Math.abs(x + 0.15) < 0.55, z = r() - 0.5, s = 0.07 + r() * 0.13, wall = k % 3 === 0; foam.setMatrixAt(k, m.makeScale(s, s * 0.85, s).setPosition(x * 1.02, wall ? 0.35 + r() * 0.35 : top ? 1.12 : 0.74, wall ? Math.sign(z) * 0.55 : z * (top ? 0.85 : 1))); }
    shell.add(foam); foams.push(foam);
    const shine = new Group(); for (const [x, y, z, s] of [[0.5, 1.25, 0.6, 0.17], [-0.45, 1.5, 0.1, 0.11], [0.3, 1.65, -0.5, 0.08]] as const) { const q = new Mesh(G.star, star); q.scale.setScalar(s); shine.add(at(q, x, y, z)); } g.add(shine);
    g.userData.id = c.id; const u: Unit = { group: g, body, foam, shine, to: new Vector3(), id: c.id, stage: c.stage }; dress(u, c.stage); return u;
  }
  function dress(u: Unit, s: Stage) { u.stage = s; for (const b of u.body) b.material = paint[s]; u.foam.visible = s === "washing"; u.shine.visible = s === "completed"; }

  /* The service van. It is always there: it is the business, not a booking. */
  const van = new Group();
  { const flat = (w: number, h: number, d: number, r: number, m: Material, x: number, y: number, z: number) => at(mesh(keep(new RoundedBoxGeometry(w, h, d, 4, r)), m), x, y, z);
    van.add(flat(2.35, 1.42, 1.3, 0.12, white, -0.45, 1.02, 0), flat(1.1, 0.72, 1.24, 0.14, white, 1.1, 0.67, 0));
    van.add(mesh(keep(side((s) => { s.moveTo(0.62, 0.95); s.lineTo(0.62, 1.62); s.quadraticCurveTo(1, 1.62, 1.42, 1.0); }, 1.14, 0.05)), glass), flat(3.1, 0.2, 1.34, 0.06, blue, 0.02, 0.42, 0), flat(2.36, 0.06, 1.33, 0.02, gold, -0.45, 0.6, 0), flat(0.9, 0.16, 0.8, 0.07, blue, -0.6, 1.8, 0));
    for (const x of [1.0, -1.05]) for (const z of [0.6, -0.6]) { const w = mesh(G.wheel, tyre), q = mesh(G.rim, rim, false); w.scale.setScalar(1.3); q.scale.setScalar(1.35); van.add(at(w, x, 0.28, z), at(q, x, 0.28, z)); }
    for (const z of [0.42, -0.42]) van.add(at(mesh(G.lamp, lamp, false), 1.65, 0.68, z));
    const logo = keep(new MeshBasicMaterial({ transparent: true, toneMapped: false })), face = keep(new PlaneGeometry(1.12, 1.12)); keep(new TextureLoader().load("/brand/logo-512.png", (t) => { t.colorSpace = SRGBColorSpace; t.anisotropy = 8; logo.map = t; logo.needsUpdate = true; keep(t); wake(); }));
    for (const z of [0.672, -0.672]) { const q = new Mesh(face, logo); if (z < 0) q.rotation.y = Math.PI; van.add(at(q, -0.5, 1.13, z)); } }
  scene.add(van);
  /* Date palms, for the garden city. */
  const palms = Array.from({ length: 3 }, (_, n) => { const p = new Group(), h = 1.35 + n * 0.2, bend = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.06, h * 0.5, 0), new Vector3(0.2, h, 0)]); p.add(mesh(keep(new TubeGeometry(bend, 10, 0.075, 7)), trunk));
    const frond = keep(new ConeGeometry(0.15, 1.15, 4, 5)), pos = frond.attributes.position!; for (let k = 0; k < pos.count; k++) { const y = pos.getY(k) + 0.575; pos.setXYZ(k, pos.getX(k), y, pos.getZ(k) * 0.25 - y * y * 0.42); } frond.computeVertexNormals();
    for (let k = 0; k < 9; k++) { const arm = new Group(), f = mesh(frond, leaf); f.rotation.x = Math.PI / 2 - 0.45; f.rotation.order = "YXZ"; arm.rotation.y = (k / 9) * Math.PI * 2 + n; arm.add(f); p.add(at(arm, 0.2, h, 0)); } scene.add(p); return p; });
  const drops = new InstancedMesh(G.bubble, keep(new MeshPhysicalMaterial({ color: "#dcebff", roughness: 0.05, transparent: true, opacity: 0.55, clearcoat: 1 })), 16); drops.frustumCulled = false; scene.add(drops);

  let pads!: Record<Stage, Pad>, land: Group | null = null, own: BufferGeometry[] = [], size: [number, number] = [0, 0], narrow: boolean | null = null, units = new Map<string, Unit>(), list: YardCar[] = [], dist = 30, bend = 0, lean = 0;
  const look = new Vector3(), pointer = new Vector2(), ray = new Raycaster(), tilt = () => (narrow ? 0.72 : 0.6);
  function layout(small: boolean) {
    if (narrow === small) return; narrow = small; if (land) { scene.remove(land); own.forEach((g) => g.dispose()); own = []; } land = new Group(); scene.add(land);
    // three cars abreast on a wide screen, two on a phone
    const step = small ? 1.32 : 1.36, across = small ? [-step / 2, step / 2] : [-step, 0, step], w = small ? 2.95 : 4.4; size = [w * 3 + (small ? 1.1 : 1.8), 6.5];
    const pad = (n: number, rows: number[]): Pad => { const x = n * (w + (small ? 0.2 : 0.35)) * flow; return { x, z: 0, w, d: 5.6, slots: rows.flatMap((r) => across.map((k): [number, number] => [x + k * flow, r])) }; };
    pads = { open: pad(-1, [1.2, -1.45]), washing: pad(0, [1.2]), completed: pad(1, [1.2, -1.45]) }; van.scale.setScalar(small ? 0.84 : 1); van.position.set(0, 0.2, -1.55); van.rotation.y = flow < 0 ? Math.PI : 0;
    const add = (g: BufferGeometry, m: Material, x: number, y: number, z: number) => { own.push(g); const q = mesh(g, m); land!.add(at(q, x, y, z)); };
    add(plate(size[0], size[1], 0.7, 0.12, 0.04), ground, 0, -0.02, 0); add(plate(size[0], size[1], 0.7, 0.55, 0.08), edge, 0, -0.57, 0);
    for (const s of STAGES) { const p = pads[s], m = keep(new MeshStandardMaterial({ color: STAGE_COLOR[s], roughness: 0.45, emissive: STAGE_COLOR[s], emissiveIntensity: 0.25 }));
      add(plate(p.w, p.d, 0.4, 0.1, 0.03), bay, p.x, 0.1, p.z); add(plate(p.w - 0.7, 0.16, 0.05, 0.07, 0.02), m, p.x, 0.18, p.z + p.d / 2 - 0.2);
      if (s !== "washing") for (const x of small ? [0] : [-step / 2, step / 2]) add(new BoxGeometry(0.05, 0.012, p.d - 0.9), line, p.x + x, 0.206, p.z - 0.1); }
    const far = size[0] / 2 - 0.35, spots = [-far, (w / 2 + 0.17) * flow, far]; palms.forEach((p, n) => { p.position.set(spots[n]!, 0.08, -2.95); p.visible = !small || n !== 1; });
    for (const u of units.values()) u.group.position.setX(NaN); place();
  }
  function place() {
    const used: Record<Stage, number> = { open: 0, washing: 0, completed: 0 }, live = new Set<string>();
    for (const c of list) { const slot = pads[c.stage].slots[used[c.stage]++]; if (!slot) continue; live.add(c.key); let u = units.get(c.key); const fresh = !u; if (!u) { u = build(c, units.size + 1); units.set(c.key, u); scene.add(u.group); }
      u.to.set(slot[0], 0.2, slot[1]); if (u.stage !== c.stage) dress(u, c.stage); if (o.still || Number.isNaN(u.group.position.x)) u.group.position.copy(u.to); else if (fresh) { u.group.position.copy(u.to); u.group.position.y += 2.2; } }
    for (const [k, u] of units) if (!live.has(k)) { scene.remove(u.group); (u.foam as InstancedMesh).dispose(); units.delete(k); }
    wake();
  }
  const v = new Vector3(), corner = (n: number) => v.set((n & 1 ? 1 : -1) * size[0] / 2, n & 4 ? 2 : -0.6, (n & 2 ? 1 : -1) * size[1] / 2);
  function aim() { const a = tilt() + lean, y = bend; cam.position.set(Math.sin(y) * Math.cos(a), Math.sin(a), Math.cos(y) * Math.cos(a)).multiplyScalar(dist).add(look); cam.lookAt(look); cam.updateMatrixWorld(); }
  function fit() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; layout(w < 620); gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    // step the camera until the whole yard just fits, centred on what is seen rather than on the ground
    dist = 30; look.set(0, 0, 0); const [b, l] = [bend, lean]; bend = lean = 0;
    for (let k = 0; k < 8; k++) { aim(); let top = -9, low = 9, wide = 0; for (let n = 0; n < 8; n++) { corner(n).project(cam); top = Math.max(top, v.y); low = Math.min(low, v.y); wide = Math.max(wide, Math.abs(v.x)); } const view = 2 * dist * Math.tan(MathUtils.degToRad(cam.fov / 2)); look.y += ((top + low) / 2) * view / 2 / Math.cos(tilt()) * 0.9; dist *= MathUtils.clamp(Math.max(wide, (top - low) / 2) / 0.94, 0.6, 1.6); }
    bend = b; lean = l; wake();
  }
  function tags() { const w = box.clientWidth, h = box.clientHeight; for (const s of STAGES) { const p = pads[s]; v.set(p.x, 0.1, p.z + p.d / 2 + 0.45).project(cam); o.onPlace(s, ((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h); } }

  let frame = 0, last = 0, seen = true, dead = false, hover: string | null = null; const m4 = new Matrix4();
  function draw(now: number) {
    frame = 0; if (dead || !narrowSet()) return; const dt = Math.min((now - last) / 1000, 0.05) || 0.016; last = now; let moving = false; const t = now / 1000, ease = 1 - Math.exp(-dt * 4.5);
    for (const u of units.values()) { const p = u.group.position; if (p.distanceToSquared(u.to) > 1e-4) { if (o.still) p.copy(u.to); else { p.lerp(u.to, ease); moving = true; } } if (u.shine.visible) u.shine.children.forEach((q, n) => { q.quaternion.copy(cam.quaternion); const k = o.still ? 1 : 0.55 + 0.45 * Math.sin(t * 1.7 + n * 2.1 + u.to.x); q.scale.setScalar([0.17, 0.11, 0.08][n]! * k); }); const up = u.id === hover ? 1.06 : 1; if (Math.abs(u.group.scale.x - up) > 0.002) { u.group.scale.setScalar(o.still ? up : MathUtils.lerp(u.group.scale.x, up, 0.25)); moving = true; } }
    const wet = [...units.values()].filter((u) => u.stage === "washing"); drops.visible = wet.length > 0;
    if (wet.length) for (let n = 0; n < 16; n++) { const u = wet[n % wet.length]!, k = (t * 0.22 + n * 0.37) % 1, s = 0.045 + (n % 4) * 0.02; drops.setMatrixAt(n, m4.makeScale(s, s, s).setPosition(u.group.position.x + Math.sin(n * 4.1 + t * 0.6) * 0.6, 0.9 + k * 1.5, u.group.position.z + Math.cos(n * 2.3) * 0.9)); } drops.instanceMatrix.needsUpdate = true;
    const by = o.still ? 0 : pointer.x * 0.1, ly = o.still ? 0 : pointer.y * 0.04; if (Math.abs(by - bend) + Math.abs(ly - lean) > 5e-4) { bend += (by - bend) * ease; lean += (ly - lean) * ease; moving = true; }
    aim(); gl.render(scene, cam); tags();
    if (moving) wake(); else if (!o.still && [...units.values()].some((u) => u.stage !== "open")) idle();
  }
  const narrowSet = () => narrow !== null;
  let rest: ReturnType<typeof setTimeout> | undefined;
  /** Nothing is travelling: bubbles and sparkles need only a low frame rate. */
  function idle() { clearTimeout(rest); rest = setTimeout(wake, 32); }
  function wake() { if (!frame && seen && !dead && !document.hidden) frame = requestAnimationFrame(draw); }

  const pick = (e: PointerEvent | MouseEvent) => { const r = canvas.getBoundingClientRect(), p = new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); pointer.copy(p); ray.setFromCamera(p, cam); let x: Object3D | null = ray.intersectObjects([...units.values()].map((u) => u.group), true)[0]?.object ?? null; while (x && !x.userData.id) x = x.parent; return { id: (x?.userData.id as string | undefined) ?? null, x: e.clientX - r.left, y: e.clientY - r.top }; };
  const move = (e: PointerEvent) => { if (e.pointerType === "touch") return; const h = pick(e); hover = h.id; canvas.style.cursor = h.id ? "pointer" : ""; o.onHover(h.id, h.x, h.y); wake(); }, leave = () => { hover = null; pointer.set(0, 0); o.onHover(null, 0, 0); wake(); }, click = (e: MouseEvent) => { const { id } = pick(e); if (id) o.onPick(id); else pointer.set(0, 0); };
  canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerleave", leave); canvas.addEventListener("click", click); document.addEventListener("visibilitychange", wake);
  const watch = new ResizeObserver(fit), view = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; wake(); }); watch.observe(box); view.observe(box);
  function repaint() { ground.color.copy(css("--yard-ground")); edge.color.copy(css("--yard-edge")); bay.color.copy(css("--yard-bay")); line.color.copy(css("--yard-line")); wake(); }
  repaint(); fit();
  return {
    cars: (next) => { list = next; if (narrow !== null) place(); }, paint: repaint,
    dispose: () => { dead = true; cancelAnimationFrame(frame); clearTimeout(rest); watch.disconnect(); view.disconnect(); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerleave", leave); canvas.removeEventListener("click", click); document.removeEventListener("visibilitychange", wake); foams.forEach((f) => f.dispose()); drops.dispose(); own.forEach((g) => g.dispose()); trash.forEach((x) => x.dispose()); units = new Map(); gl.dispose(); },
  };
}
