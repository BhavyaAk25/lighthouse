import * as THREE from "three";

/**
 * "Without Lighthouse": the opening story for the sign-in harbor.
 * A liner sails out of the fog, strikes an iceberg, breaks in two and sinks; the people on board
 * end up in the water. Everything is stylized (no gore): white life jackets bobbing, then gone.
 * Times are seconds since the story started (see TIMELINE in lighthouse-scene.tsx).
 */

export const T = {
  lightOut: 1.4,
  sinkStart: 1.6,
  sinkEnd: 4.0,
  shipIn: 2.5,
  impact: 7.0,
  lightsOut: 9.0,
  breakUp: 10.2,
  sternUp: 12.2,
  gone: 13.8,
  title: 14.0,
};

type WaveFn = (x: number, z: number, t: number) => number;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- particles (splash, foam, smoke)
class Particles {
  points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private next = 0;
  constructor(
    private n: number,
    color: string,
    size: number,
    opacity: number,
    private gravity: number,
    private drag: number,
  ) {
    this.pos = new Float32Array(n * 3).fill(-999);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, sizeAttenuation: true });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = life;
  }
  update(dt: number) {
    const k = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] += this.gravity * dt;
      this.vel[j] *= k;
      this.vel[j + 1] *= k;
      this.vel[j + 2] *= k;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.life[i] <= 0) this.pos[j + 1] = -999;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() {
    this.life.fill(0);
    this.pos.fill(-999);
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}

// ---------------------------------------------------------------- the liner, built as two halves that can break apart
const HULL_HALF_W = 0.62;
function hullWidth(x: number) {
  // full width amidships, a sharp bow at +5.5, a rounded counter stern at -5.5
  const bow = Math.max(0, (x - 2.6) / 2.9);
  const stern = Math.max(0, (-x - 4.3) / 1.2);
  return HULL_HALF_W * (1 - Math.pow(bow, 1.7) * 0.97) * (1 - Math.pow(stern, 2) * 0.45);
}

function buildHalf(x0: number, x1: number, lightMat: THREE.MeshBasicMaterial) {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: "#121519", roughness: 0.55, metalness: 0.2 });
  const white = new THREE.MeshStandardMaterial({ color: "#e6e1d6", roughness: 0.7 });
  const deckMat = new THREE.MeshStandardMaterial({ color: "#8c6f4c", roughness: 0.85 });
  const buff = new THREE.MeshStandardMaterial({ color: "#c79a5a", roughness: 0.6, emissive: new THREE.Color("#6b4a22"), emissiveIntensity: 0.55 });
  const soot = new THREE.MeshStandardMaterial({ color: "#14161a", roughness: 0.6 });

  // hull: a box whose width follows hullWidth(x); the sheer rises a little toward the bow
  const len = x1 - x0;
  const geo = new THREE.BoxGeometry(len, 1.6, 2, Math.max(8, Math.round(len * 6)), 2, 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const lx = p.getX(i) + (x0 + x1) / 2;
    const y = p.getY(i);
    const z = p.getZ(i);
    const w = hullWidth(lx) * (y < 0 ? 0.82 : 1);
    const sheer = y > 0 ? Math.max(0, (lx - 3) / 2.5) * 0.25 : 0;
    p.setXYZ(i, lx, y + sheer - 0.1, (z / 2) * 2 * w);
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, black));

  // a thin white sheer line and the deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len * 0.98, 0.04, HULL_HALF_W * 1.7), deckMat);
  deck.position.set((x0 + x1) / 2, 0.72, 0);
  g.add(deck);

  // superstructure (two tiers), clipped to this half
  const tier = (a: number, b: number, y: number, h: number, w: number) => {
    const s = Math.max(a, x0 + 0.02);
    const e = Math.min(b, x1 - 0.02);
    if (e <= s) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(e - s, h, w), white);
    m.position.set((s + e) / 2, y + h / 2, 0);
    g.add(m);
  };
  tier(-3.9, 3.3, 0.74, 0.5, 1.0);
  tier(-3.1, 2.7, 1.24, 0.34, 0.86);
  tier(2.75, 3.25, 1.24, 0.42, 0.6); // bridge

  // funnels, raked aft
  for (const fx of [2.2, 0.75, -0.75, -2.2]) {
    if (fx < x0 || fx > x1) continue;
    const f = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 1.55, 20), buff);
    body.position.y = 0.78;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.34, 20), soot);
    top.position.y = 1.6;
    f.add(body, top);
    f.scale.set(1, 1, 0.78);
    f.position.set(fx, 1.55, 0);
    f.rotation.z = 0.11;
    g.add(f);
  }
  // masts
  for (const [mx, h] of [
    [4.3, 3.4],
    [-4.5, 3.1],
  ] as const) {
    if (mx < x0 || mx > x1) continue;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, h, 6), new THREE.MeshStandardMaterial({ color: "#c7bfae" }));
    m.position.set(mx, 0.7 + h / 2, 0);
    m.rotation.z = 0.06;
    g.add(m);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), lightMat);
    lamp.position.set(mx - 0.1, 0.7 + h, 0);
    g.add(lamp);
  }

  // lit portholes and windows (both sides)
  const spots: THREE.Vector3[] = [];
  for (const y of [0.18, 0.46]) for (let x = -5.0; x <= 4.9; x += 0.21) if (x > x0 + 0.05 && x < x1 - 0.05 && hullWidth(x) > 0.25) spots.push(new THREE.Vector3(x, y, hullWidth(x) + 0.006));
  for (let x = -3.75; x <= 3.15; x += 0.24) if (x > x0 + 0.05 && x < x1 - 0.05) spots.push(new THREE.Vector3(x, 1.0, 0.506));
  for (let x = -2.95; x <= 2.6; x += 0.3) if (x > x0 + 0.05 && x < x1 - 0.05) spots.push(new THREE.Vector3(x, 1.42, 0.436));
  const ports = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.06, 0.012), lightMat, spots.length * 2);
  const m4 = new THREE.Matrix4();
  spots.forEach((s, i) => {
    ports.setMatrixAt(i * 2, m4.makeTranslation(s.x, s.y, s.z));
    ports.setMatrixAt(i * 2 + 1, m4.makeTranslation(s.x, s.y, -s.z));
  });
  g.add(ports);
  return g;
}

function buildIceberg() {
  const geo = new THREE.IcosahedronGeometry(2.3, 4);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n =
      Math.sin(v.x * 2.1 + v.z * 0.7) * 0.18 +
      Math.sin(v.y * 3.3 - v.x * 1.3) * 0.12 +
      Math.sin(v.z * 4.7 + v.y * 2.1) * 0.07;
    v.multiplyScalar(1 + n);
    v.y = v.y > 0 ? v.y * (1.05 + Math.max(0, 1 - Math.abs(v.x + 0.6) / 2.2) * 0.55) : v.y * 0.6; // a jagged peak left of center
    p.setXYZ(i, v.x * 1.25, v.y, v.z * 0.9);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: "#dfeaf3",
    emissive: new THREE.Color("#3d5a78"),
    emissiveIntensity: 0.35,
    roughness: 0.55,
    flatShading: true,
    transparent: true,
    opacity: 0,
  });
  return new THREE.Mesh(geo, mat);
}

// ---------------------------------------------------------------- people
type Person = { g: THREE.Group; state: "wait" | "fall" | "float" | "sink" | "gone"; at: number; half: "front" | "back"; local: THREE.Vector3; v: THREE.Vector3; t: number; floatFor: number; bob: number };

function buildPerson(body: THREE.Material, head: THREE.Material) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.22, 6), body);
  b.position.y = 0.11;
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), head);
  h.position.y = 0.28;
  g.add(b, h);
  g.scale.setScalar(1.25);
  g.visible = false;
  return g;
}

// ---------------------------------------------------------------- the story's objects
export class Wreck {
  group = new THREE.Group();
  private root = new THREE.Group();
  private front: THREE.Group;
  private back: THREE.Group;
  private lightMat: THREE.MeshBasicMaterial;
  private ice: THREE.Mesh;
  private chunks: { m: THREE.Mesh; v: THREE.Vector3; alive: boolean }[] = [];
  private people: Person[] = [];
  private splash = new Particles(900, "#dfe8ef", 0.13, 0.85, -7, 0.6);
  private smoke = new Particles(500, "#5d6672", 0.55, 0.32, 0.45, 0.35);
  private fired = new Set<string>();
  readonly ICE = new THREE.Vector3(4.2, -0.35, -3.7);
  readonly Z = -1.7;
  shake = 0;
  private tmp = new THREE.Vector3();

  constructor(private wave: WaveFn) {
    this.lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc983").multiplyScalar(2.4) });
    this.front = buildHalf(0, 5.5, this.lightMat);
    this.back = buildHalf(-5.5, 0, this.lightMat);
    this.root.add(this.front, this.back);
    this.ice = buildIceberg();
    this.ice.position.copy(this.ICE);
    const iceMat = this.ice.material as THREE.MeshStandardMaterial;
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(rnd(0.08, 0.2), 0), iceMat.clone());
      (m.material as THREE.MeshStandardMaterial).opacity = 1;
      (m.material as THREE.MeshStandardMaterial).transparent = false;
      m.visible = false;
      this.chunks.push({ m, v: new THREE.Vector3(), alive: false });
      this.group.add(m);
    }
    const body = new THREE.MeshStandardMaterial({ color: "#d9d3c4", roughness: 0.9, emissive: new THREE.Color("#2a3240"), emissiveIntensity: 0.4 });
    const head = new THREE.MeshStandardMaterial({ color: "#a88f78", roughness: 0.9 });
    for (let i = 0; i < 46; i++) {
      const g = buildPerson(body, head);
      this.group.add(g);
      this.people.push({ g, state: "wait", at: 0, half: "front", local: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, floatFor: 0, bob: Math.random() * 6 });
    }
    this.group.add(this.root, this.ice, this.splash.points, this.smoke.points);
    this.reset();
  }

  /** Called at the start of every telling. */
  reset() {
    this.fired.clear();
    this.root.visible = false;
    this.root.position.set(-34, 0, this.Z);
    this.root.rotation.set(0, 0, 0);
    this.front.position.set(0, 0, 0);
    this.front.rotation.set(0, 0, 0);
    this.back.position.set(0, 0, 0);
    this.back.rotation.set(0, 0, 0);
    this.front.visible = this.back.visible = true;
    this.lightMat.color.set("#ffc983").multiplyScalar(2.4);
    this.ice.visible = false;
    this.ice.position.copy(this.ICE);
    (this.ice.material as THREE.MeshStandardMaterial).opacity = 0;
    this.chunks.forEach((c) => ((c.alive = false), (c.m.visible = false)));
    this.people.forEach((p, i) => {
      p.state = "wait";
      p.g.visible = false;
      // most jump while the ship lists, the rest from the rising stern after it breaks
      p.at = i < 30 ? T.impact + 1.0 + i * 0.09 + rnd(0, 0.12) : T.breakUp + 0.3 + (i - 30) * 0.12 + rnd(0, 0.1);
      p.half = i < 30 ? (Math.random() < 0.55 ? "front" : "back") : "back";
      p.local.set(p.half === "front" ? rnd(0.4, 3.0) : rnd(-3.8, -0.4), 0.78, rnd(0.3, 0.55));
    });
    this.splash.clear();
    this.smoke.clear();
    this.shake = 0;
  }

  /** One-shot events the scene turns into sound. */
  private once(key: string, cond: boolean) {
    if (!cond || this.fired.has(key)) return false;
    this.fired.add(key);
    return true;
  }

  /**
   * Advance the wreck to story time s. `time` drives the swell; `out` is true while the light is being restored
   * (the iceberg melts back into the fog). Returns the events that started this frame.
   */
  update(s: number, dt: number, time: number, restoring: number | null) {
    const ev: string[] = [];
    const W = this.wave;

    // ---- iceberg: emerges from the fog, melts away on restore
    const iceMat = this.ice.material as THREE.MeshStandardMaterial;
    if (restoring === null) {
      iceMat.opacity = smooth(T.shipIn - 0.5, T.shipIn + 3, s);
      this.ice.position.y = this.ICE.y + W(this.ICE.x, this.ICE.z, time) * 0.25;
    } else {
      // Stays solid and sinks below the surface (fading it showed through the water).
      this.ice.position.y -= dt * (1.5 + restoring * 2.5);
    }
    this.ice.visible = iceMat.opacity > 0.01 && this.ice.position.y > this.ICE.y - 9;
    iceMat.transparent = iceMat.opacity < 0.999;
    iceMat.depthWrite = !iceMat.transparent;

    // ---- the liner
    const v = 4.0;
    const impactX = this.ICE.x - 6.9;
    let x: number;
    if (s < T.shipIn) x = -34;
    else if (s < T.impact) x = impactX - v * (T.impact - s);
    else {
      const d = Math.min(s - T.impact, 0.8);
      x = impactX + v * (d - (d * d) / 1.6); // scrapes along the ice and stops
    }
    this.root.visible = restoring === null && s >= T.shipIn && s < T.gone + 1;
    const pitch = 0.2 * smooth(T.impact + 0.5, T.breakUp, s);
    const settle = -0.95 * smooth(T.impact + 0.5, T.breakUp, s);
    const y0 = W(x, this.Z, time) * 0.35;
    const dx = (W(x + 2, this.Z, time) - W(x - 2, this.Z, time)) / 4;
    const jolt = s > T.impact ? Math.exp(-(s - T.impact) * 2.2) * Math.sin((s - T.impact) * 14) * 0.07 : 0;
    this.root.position.set(x, y0 + settle, this.Z);
    this.root.rotation.set(jolt + 0.05 * smooth(T.impact + 1.5, T.breakUp - 1, s), 0, Math.atan(dx) * 0.3 - pitch);

    // breaking in two: the bow dives, the stern rises nearly vertical and then slides under
    const b = smooth(T.breakUp, T.breakUp + 3.5, s);
    this.front.rotation.z = -0.55 * b;
    this.front.position.y = -11 * b * b;
    this.front.visible = b < 0.999;
    const up = smooth(T.breakUp, T.sternUp, s);
    this.back.rotation.z = -1.05 * up;
    const slide = smooth(T.sternUp, T.gone, s);
    this.back.position.y = -15 * slide * slide;
    this.back.position.x = 0.6 * up;
    this.back.visible = slide < 0.999;

    // lights flicker, then die
    const k = s < T.lightsOut ? 1 : s < T.lightsOut + 1.6 ? (Math.random() < 0.45 ? 0.15 : 1) * (1 - (s - T.lightsOut) / 1.8) : 0;
    this.lightMat.color.set("#ffc983").multiplyScalar(2.4 * k + 0.02);

    // smoke from the funnels while she is under way
    this.root.updateMatrixWorld(true);
    if (this.root.visible && s < T.lightsOut + 1 && Math.random() < 0.9) {
      for (const fx of [2.2, 0.75, -0.75, -2.2]) {
        const half = fx > 0 ? this.front : this.back;
        half.localToWorld(this.tmp.set(fx - 0.15, 3.25, 0));
        if (Math.random() < 0.35) this.smoke.emit(this.tmp.x, this.tmp.y, this.tmp.z, rnd(-1.6, -0.9), rnd(0.25, 0.55), rnd(-0.15, 0.15), rnd(2.2, 3.4));
      }
    }

    // impact
    if (this.once("impact", s >= T.impact)) {
      ev.push("impact");
      this.shake = 0.42;
      for (const c of this.chunks) {
        c.alive = true;
        c.m.visible = true;
        c.m.position.set(this.ICE.x + rnd(-1.6, -0.6), rnd(1.6, 3.2), this.ICE.z + rnd(0.4, 1.4));
        c.v.set(rnd(-1.2, 0.4), rnd(0.5, 2.2), rnd(0.2, 1.6));
      }
      for (let i = 0; i < 90; i++) this.splash.emit(impactX + 5.3 + rnd(-0.6, 0.6), 0.1, this.Z - 0.4 + rnd(-0.4, 0.4), rnd(-1, 1.5), rnd(1.5, 4.5), rnd(-0.5, 1.5), rnd(0.6, 1.3));
    }
    for (const c of this.chunks) {
      if (!c.alive) continue;
      c.v.y -= 9.8 * dt * 0.7;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += dt * 3;
      if (c.m.position.y < W(c.m.position.x, c.m.position.z, time) - 0.1) {
        for (let i = 0; i < 6; i++) this.splash.emit(c.m.position.x, 0.05, c.m.position.z, rnd(-0.6, 0.6), rnd(1, 2.4), rnd(-0.6, 0.6), 0.6);
        c.alive = false;
        c.m.visible = false;
      }
    }
    if (this.once("lightsOut", s >= T.lightsOut)) ev.push("lightsOut");
    if (this.once("break", s >= T.breakUp)) {
      ev.push("break");
      this.shake = Math.max(this.shake, 0.25);
      for (let i = 0; i < 120; i++) this.splash.emit(x + rnd(-0.8, 0.8), 0.05, this.Z + rnd(-0.6, 0.8), rnd(-1.5, 1.5), rnd(1.2, 4), rnd(-0.8, 1.2), rnd(0.7, 1.5));
    }
    if (this.once("stern", s >= T.sternUp)) ev.push("stern");
    // foam where the hull meets the water while she goes down
    if (s > T.impact + 0.5 && s < T.gone + 0.5 && restoring === null) {
      const n = s > T.sternUp ? 7 : 4;
      for (let i = 0; i < n; i++) {
        const fx = s < T.breakUp ? x + rnd(-4.5, 5) : x + rnd(-1.4, 1.4);
        this.splash.emit(fx, W(fx, this.Z, time) + 0.02, this.Z + rnd(-0.8, 0.8), rnd(-0.4, 0.4), rnd(0.4, 1.4), rnd(-0.3, 0.5), rnd(0.4, 0.9));
      }
    }

    // ---- people
    let splashes = 0;
    for (const p of this.people) {
      if (p.state === "wait") {
        if (restoring === null && s >= p.at && this.root.visible) {
          const half = p.half === "front" ? this.front : this.back;
          if (!half.visible) {
            p.state = "gone";
            continue;
          }
          half.localToWorld(this.tmp.copy(p.local));
          p.g.position.copy(this.tmp);
          p.v.set(rnd(-0.6, 0.6), rnd(0.6, 1.6), rnd(0.7, 1.7));
          p.state = "fall";
          p.g.visible = true;
          p.t = 0;
        }
        continue;
      }
      if (p.state === "gone") continue;
      p.t += dt;
      const wy = W(p.g.position.x, p.g.position.z, time);
      if (p.state === "fall") {
        p.v.y -= 9.8 * dt * 0.75;
        p.g.position.addScaledVector(p.v, dt);
        p.g.rotation.x += dt * 2.2;
        p.g.rotation.z += dt * 1.3;
        if (p.g.position.y <= wy) {
          p.state = "float";
          p.t = 0;
          p.floatFor = rnd(2.5, 4.5);
          splashes++;
          for (let i = 0; i < 10; i++) this.splash.emit(p.g.position.x, wy, p.g.position.z, rnd(-0.6, 0.6), rnd(0.8, 2), rnd(-0.6, 0.6), rnd(0.4, 0.7));
        }
      } else if (p.state === "float") {
        p.g.position.x += Math.sin(p.bob + time * 0.3) * dt * 0.08;
        p.g.position.z += dt * 0.09;
        p.g.position.y = wy - 0.16 + Math.sin(time * 2.3 + p.bob) * 0.025;
        p.g.rotation.set(Math.sin(time * 1.7 + p.bob) * 0.25, p.bob, Math.cos(time * 1.3 + p.bob) * 0.2);
        if (p.t > p.floatFor || restoring !== null) {
          p.state = "sink";
          p.t = 0;
        }
      } else if (p.state === "sink") {
        p.g.position.y = wy - 0.16 - p.t * 0.22;
        if (p.t > 1.8) {
          p.state = "gone";
          p.g.visible = false;
        }
      }
    }
    if (splashes) ev.push("splash");

    this.splash.update(dt);
    this.smoke.update(dt);
    this.shake *= Math.exp(-dt * 2.6);
    return ev;
  }

  /** Splash at the lighthouse's base while it sinks or rises. */
  churn(at: THREE.Vector3, strength: number) {
    for (let i = 0; i < Math.round(10 * strength); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rnd(1.5, 5);
      this.splash.emit(at.x + Math.cos(a) * r, 0.05, at.z + Math.sin(a) * r, Math.cos(a) * rnd(0.5, 1.5), rnd(1.2, 3.4), Math.sin(a) * rnd(0.5, 1.5), rnd(0.6, 1.2));
    }
  }

  /** Hide everything immediately (skip, or the light is back). */
  clear() {
    this.root.visible = false;
    this.ice.visible = false;
    this.people.forEach((p) => ((p.state = "gone"), (p.g.visible = false)));
    this.chunks.forEach((c) => ((c.alive = false), (c.m.visible = false)));
  }
}
