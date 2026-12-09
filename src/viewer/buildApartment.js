import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getMaterials, windowedMaterial } from './materials.js';
import { buildItem, NO_COLLIDE, FT } from './furniture.js';
import { labelSprite } from './textures.js';

/**
 * Turns the apartment JSON (plan coordinates in feet, x → right, y → down)
 * into a Three.js scene graph (meters, X = plan x, Z = plan y, Y = up).
 */
export function buildApartment(data) {
  const M = getMaterials();
  const H = data.ceilingHeight * FT;
  const DOOR_HEAD = 7 * FT;
  const root = new THREE.Group();
  const groups = {
    structure: new THREE.Group(),
    ceilings: new THREE.Group(),
    fixtures: new THREE.Group(),
    furniture: new THREE.Group(),
    labels: new THREE.Group(),
    lights: new THREE.Group(),
    tower: new THREE.Group(),
    upper: new THREE.Group(),
  };
  Object.values(groups).forEach((g) => root.add(g));
  groups.labels.visible = false;

  const colliders = []; // static OBBs: {cx, cz, hx, hz, c, s}
  const doors = [];
  const wallGeos = [], glassGeos = [], frameGeos = [];

  const addCollider = (cx, cz, w, d, angle = 0, list = colliders) => {
    const o = { cx, cz, hx: w / 2, hz: d / 2, c: Math.cos(angle), s: Math.sin(angle) };
    list.push(o);
    return o;
  };
  const boxGeo = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y + h / 2, z);
    return g;
  };

  // ---------- walls, windows, doors ----------
  for (const w of data.walls) {
    const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6;
    const c = (horiz ? w.a[1] : w.a[0]) * FT;
    const s0 = Math.min(horiz ? w.a[0] : w.a[1], horiz ? w.b[0] : w.b[1]) * FT;
    const s1 = Math.max(horiz ? w.a[0] : w.a[1], horiz ? w.b[0] : w.b[1]) * FT;
    const t = w.t * FT;
    // piece along the wall from a→b (meters), from height y0 to y1
    const piece = (a, b, y0, y1, list = wallGeos, thick = t) => {
      if (b - a < 1e-4 || y1 - y0 < 1e-4) return;
      const L = b - a, mid = (a + b) / 2;
      list.push(horiz ? boxGeo(L, y1 - y0, thick, mid, y0, c) : boxGeo(thick, y1 - y0, L, c, y0, mid));
    };
    const coll = (a, b) => (horiz ? addCollider((a + b) / 2, c, b - a, t) : addCollider(c, (a + b) / 2, t, b - a));

    const ops = (w.openings ?? []).map((o) => ({ ...o, f: o.from * FT, t: o.to * FT })).sort((p, q) => p.f - q.f);
    let cur = s0;
    for (const o of ops) {
      if (o.f > cur) { piece(cur, o.f, 0, H); coll(cur, o.f); }
      if (o.type === 'window') {
        const sill = (o.sill ?? 2.5) * FT, head = Math.min((o.head ?? 7.5) * FT, H);
        piece(o.f, o.t, 0, sill);
        piece(o.f, o.t, head, H);
        coll(o.f, o.t); // you can't walk through glass
        piece(o.f, o.t, sill, head, glassGeos, 0.012);
        // frame + mullions every ~1.6 m
        const n = Math.max(1, Math.round((o.t - o.f) / 1.6));
        for (let i = 0; i <= n; i++) {
          const x = o.f + ((o.t - o.f) / n) * i;
          piece(x - 0.03, x + 0.03, sill, head, frameGeos, 0.08);
        }
        // sill & head trims sit just inside the opening (no coplanar faces → no flicker)
        piece(o.f + 0.002, o.t - 0.002, sill, sill + 0.03, frameGeos, t + 0.03);
        piece(o.f + 0.002, o.t - 0.002, head - 0.035, head, frameGeos, 0.08);
      } else if (o.type === 'door' || o.type === 'opening') {
        const head = Math.min((o.head ?? 7) * FT, H);
        piece(o.f, o.t, head, H);
        if (o.type === 'door') doors.push(makeDoor(o, horiz, c, t, head, M, groups.structure, addCollider));
      }
      cur = Math.max(cur, o.t);
    }
    if (cur < s1) { piece(cur, s1, 0, H); coll(cur, s1); }
  }

  for (const col of data.columns ?? []) {
    const [x0, y0, x1, y1] = col.map((v) => v * FT);
    wallGeos.push(boxGeo(x1 - x0, H, y1 - y0, (x0 + x1) / 2, 0, (y0 + y1) / 2));
    addCollider((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0);
  }

  const mesh = (geos, mat, shadow = true) => {
    if (!geos.length) return null;
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    groups.structure.add(m);
    return m;
  };
  mesh(wallGeos, M.wall);
  mesh(frameGeos, M.frame);
  const glass = mesh(glassGeos, M.glass, false);
  if (glass) glass.renderOrder = 2;

  // balcony railing (glass + top rail)
  for (const r of data.railings ?? []) {
    const horiz = Math.abs(r.a[1] - r.b[1]) < 1e-6;
    const a = Math.min(horiz ? r.a[0] : r.a[1], horiz ? r.b[0] : r.b[1]) * FT;
    const b = Math.max(horiz ? r.a[0] : r.a[1], horiz ? r.b[0] : r.b[1]) * FT;
    const c = (horiz ? r.a[1] : r.a[0]) * FT;
    const L = b - a, mid = (a + b) / 2;
    const g = new THREE.Mesh(horiz ? new THREE.BoxGeometry(L, 1.0, 0.015) : new THREE.BoxGeometry(0.015, 1.0, L), M.railGlass);
    g.position.set(horiz ? mid : c, 0.55, horiz ? c : mid);
    groups.structure.add(g);
    const rail = new THREE.Mesh(horiz ? new THREE.BoxGeometry(L, 0.05, 0.06) : new THREE.BoxGeometry(0.06, 0.05, L), M.frame);
    rail.position.set(horiz ? mid : c, 1.07, horiz ? c : mid);
    rail.castShadow = true;
    groups.structure.add(rail);
    horiz ? addCollider(mid, c, L, 0.3) : addCollider(c, mid, 0.3, L);
  }

  // ---------- floors ----------
  const outlineM = data.outline.map(([x, y]) => [x * FT, y * FT]);
  const floor = flatShape(outlineM, M.floorWood, 0, true);
  floor.userData.walkable = true;
  groups.structure.add(floor);
  for (const z of data.floorZones ?? []) {
    const mat = z.material === 'tile' ? M.floorTile : z.material === 'carpet' ? M.carpet : M.floorWood;
    const m = flatShape(rectPts(z.rect), mat, 0.003, true);
    m.userData.walkable = true;
    groups.structure.add(m);
  }
  if (data.balcony) {
    const b = flatShape(rectPts(data.balcony.rect), M.floorBalcony, -0.04, true);
    b.userData.walkable = true;
    groups.structure.add(b);
    const bc = flatShape(rectPts(data.balcony.rect), new THREE.MeshStandardMaterial({ color: '#c9c7c2', roughness: 1 }), H + 0.1, false);
    groups.ceilings.add(bc);
  }

  // ---------- ceilings ----------
  const ceil = flatShape(outlineM, M.ceiling, H - 0.002, false);
  ceil.castShadow = true;
  groups.ceilings.add(ceil);
  for (const z of data.ceilingZones ?? []) {
    const h = z.height * FT;
    const r = z.rect.map((v) => v * FT);
    const soffit = new THREE.Mesh(new THREE.BoxGeometry(r[2] - r[0], H - h, r[3] - r[1]), M.ceiling);
    soffit.position.set((r[0] + r[2]) / 2, (H + h) / 2, (r[1] + r[3]) / 2);
    groups.ceilings.add(soffit);
  }

  // ---------- fixtures & furniture ----------
  const furnColliders = { fixtures: [], furniture: [] };
  const addItems = (list, group, key) => {
    for (const spec of list ?? []) {
      const { object, W, D } = buildItem(spec);
      group.add(object);
      if (!NO_COLLIDE.has(spec.type) && spec.collide !== false) {
        addCollider(spec.x * FT, spec.y * FT, W * 0.92, D * 0.92, -THREE.MathUtils.degToRad(spec.rot ?? 0), furnColliders[key]);
      }
    }
  };
  addItems(data.fixtures, groups.fixtures, 'fixtures');
  addItems(data.furniture, groups.furniture, 'furniture');
  groups.furniture.children.forEach((o, i) => (o.userData.index = i));

  // ---------- room labels & night lights ----------
  const lampMeshes = [];
  for (const r of data.rooms ?? []) {
    if (r.label) {
      const s = labelSprite(r.name, r.dims || null);
      s.position.set(r.label[0] * FT, 1.2, r.label[1] * FT);
      groups.labels.add(s);
    }
    if (r.light) {
      const h = (data.ceilingZones ?? []).some((z) => inRect(r.light, z.rect)) ? (data.ceilingZones.find((z) => inRect(r.light, z.rect)).height * FT) : H;
      const pl = new THREE.PointLight('#ffd9a8', 3.2, 8, 2);
      pl.position.set(r.light[0] * FT, h - 0.35, r.light[1] * FT);
      groups.lights.add(pl);
      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffe2b8', emissiveIntensity: 0 }));
      fixture.position.set(r.light[0] * FT, h - 0.015, r.light[1] * FT);
      groups.ceilings.add(fixture);
      lampMeshes.push(fixture);
    }
  }
  groups.lights.visible = false;

  // ---------- the rest of the tower ----------
  const towerColliders = [];
  buildTowerSameFloor(data, groups.tower, H, towerColliders, addCollider);

  return { root, groups, colliders, furnColliders, towerColliders, doors, lampMeshes, H };
}

/** OBB collider for one furniture spec (same rule as the initial build). */
export function itemCollider(spec, W, D) {
  if (NO_COLLIDE.has(spec.type) || spec.collide === false) return null;
  const a = -THREE.MathUtils.degToRad(spec.rot ?? 0);
  return { cx: spec.x * FT, cz: spec.y * FT, hx: (W * 0.92) / 2, hz: (D * 0.92) / 2, c: Math.cos(a), s: Math.sin(a) };
}

/** Rest of the building on our floor + corridor (so the entry door opens onto something). */
function buildTowerSameFloor(data, group, H, list, addCollider) {
  const t = data.tower;
  if (!t) return;
  const M = getMaterials();
  const fp = t.footprint.map((v) => v * FT);
  const facade = windowedMaterial({ wall: '#e6e4df', glass: '#3b5566', seed: 3 });
  const corridorWall = new THREE.MeshStandardMaterial({ color: '#d9d3c8', roughness: 0.9 });
  const eps = 0.01;
  for (const r of t.sameFloorMasses ?? []) {
    const [x0, z0, x1, z1] = r.map((v) => v * FT);
    // per-face materials: facade on faces that lie on the building's outer skin
    const mats = [
      Math.abs(x1 - fp[2]) < eps ? facade : corridorWall,
      Math.abs(x0 - fp[0]) < eps ? facade : corridorWall,
      corridorWall, corridorWall,
      Math.abs(z1 - fp[3]) < eps ? facade : corridorWall,
      Math.abs(z0 - fp[1]) < eps ? facade : corridorWall,
    ];
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, H, z1 - z0), mats);
    m.position.set((x0 + x1) / 2, H / 2, (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    addCollider((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, list);
  }
  if (t.corridor) {
    const c = t.corridor.map((v) => v * FT);
    const f = flatShape(rectPts(t.corridor), M.carpet, 0.002, true);
    f.userData.walkable = true;
    group.add(f);
    const ce = flatShape(rectPts(t.corridor), M.ceiling, H - 0.002, false);
    group.add(ce);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(c[2] - c[0] - 1, 0.02, 0.15), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff2dc', emissiveIntensity: 1.2 }));
    strip.position.set((c[0] + c[2]) / 2, H - 0.02, (c[1] + c[3]) / 2);
    group.add(strip);
    const pl = new THREE.PointLight('#fff0d8', 2, 6, 1.5);
    pl.position.set((c[0] + c[2]) / 2, H - 0.3, (c[1] + c[3]) / 2);
    group.add(pl);
  }
}

// ---------- doors ----------
function makeDoor(o, horiz, c, t, head, M, parent, addCollider) {
  const style = o.style ?? 'solid';
  const W = o.t - o.f;
  const thick = 0.045;
  const leafH = head - 0.01;
  const leafMat = style === 'entry' ? M.doorEntry : M.door;
  const pos = (along, perp = 0) => (horiz ? new THREE.Vector3(along, 0, c + perp) : new THREE.Vector3(c + perp, 0, along));
  const swing = o.swing ?? 1;

  const makeLeaf = (len, dirSign) => {
    // leaf geometry in pivot space: extends from 0 → len along +local axis (dirSign = ±1)
    const g = new THREE.Group();
    if (style === 'glass' || style === 'slider') {
      const frameW = 0.06;
      const parts = [
        [len, frameW, 0, leafH - frameW], [len, frameW, 0, 0], [frameW, leafH, 0, 0], [frameW, leafH, len - frameW, 0],
      ];
      for (const [lw, lh, ox, oy] of parts) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, thick), M.frame);
        b.position.set(ox + lw / 2, oy + lh / 2, 0);
        b.castShadow = true;
        g.add(b);
      }
      const gl = new THREE.Mesh(new THREE.BoxGeometry(len - frameW * 2, leafH - frameW * 2, 0.012), M.glass);
      gl.position.set(len / 2, leafH / 2, 0);
      gl.renderOrder = 2;
      g.add(gl);
    } else {
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, leafH, thick), leafMat);
      b.position.set(len / 2, leafH / 2, 0);
      b.castShadow = true;
      b.receiveShadow = true;
      g.add(b);
    }
    if (style === 'slider') {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.35, 0.03), M.handle);
      h.position.set(0.08, 1.0, 0);
      g.add(h);
    } else if (style !== 'bifold') {
      for (const side of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.025, 0.025), M.handle);
        h.position.set(len - 0.1, 1.0, side * (thick / 2 + 0.03));
        g.add(h);
      }
    } else {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.02), M.handle);
      h.position.set(len - 0.05, 1.0, swing * (thick / 2 + 0.015));
      g.add(h);
    }
    // orient: for vertical walls the leaf runs along Z
    const holder = new THREE.Group();
    holder.add(g);
    if (!horiz) g.rotation.y = -Math.PI / 2; // +X → +Z
    if (dirSign < 0) holder.rotation.y = Math.PI; // run the other way
    return holder;
  };

  const pivots = [];
  const leafMeshes = [];
  const register = (holder) => holder.traverse((m) => { if (m.isMesh) leafMeshes.push(m); });

  // open angle (radians) for a leaf hinged at the start / end of the opening
  const openAngle = (hingeAtStart) => {
    const sgn = horiz ? (hingeAtStart ? -swing : swing) : (hingeAtStart ? swing : -swing);
    return sgn * (style === 'bifold' ? 1.35 : Math.PI / 2 * 0.98);
  };

  const axis = horiz ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  let fixedCollider = null;
  if (style === 'slider') {
    // two glass panels: the one at the `slideDir` start slides over the fixed one
    const dir = o.slideDir ?? 1;
    const hw = W / 2;
    const mid = (o.f + o.t) / 2;
    const movStart = dir > 0 ? o.f : mid;
    const fixStart = dir > 0 ? mid : o.f;
    const mov = new THREE.Group();
    mov.position.copy(pos(movStart + 0.005, 0.035));
    const ml = makeLeaf(hw + 0.02, 1);
    mov.add(ml);
    register(ml);
    parent.add(mov);
    const fix = new THREE.Group();
    fix.position.copy(pos(fixStart - 0.005, -0.035));
    const fl = makeLeaf(hw + 0.01, 1);
    fix.add(fl);
    parent.add(fix);
    register(fl);
    pivots.push({ obj: mov, base: mov.position.clone(), slide: dir * (hw - 0.06) });
    const fm = dir > 0 ? (mid + o.t) / 2 : (o.f + mid) / 2;
    fixedCollider = horiz ? addCollider(fm, c, hw, Math.max(t, 0.12), 0, []) : addCollider(c, fm, Math.max(t, 0.12), hw, 0, []);
  } else if (style === 'bifold') {
    for (const atStart of [true, false]) {
      const p = new THREE.Group();
      p.position.copy(pos(atStart ? o.f + 0.01 : o.t - 0.01));
      const leaf = makeLeaf(W / 2 - 0.015, atStart ? 1 : -1);
      p.add(leaf);
      register(leaf);
      parent.add(p);
      pivots.push({ obj: p, open: openAngle(atStart) });
    }
  } else {
    const atStart = (o.hinge ?? 'start') === 'start';
    const p = new THREE.Group();
    p.position.copy(pos(atStart ? o.f + 0.01 : o.t - 0.01));
    const leaf = makeLeaf(W - 0.02, atStart ? 1 : -1);
    p.add(leaf);
    register(leaf);
    parent.add(p);
    pivots.push({ obj: p, open: openAngle(atStart) });
  }

  const mid = (o.f + o.t) / 2;
  const collider = horiz ? addCollider(mid, c, W, Math.max(t, 0.12), 0, []) : addCollider(c, mid, Math.max(t, 0.12), W, 0, []);
  const door = {
    label: o.label ?? 'Porte',
    style,
    pivots,
    leafMeshes,
    t: 0, // 0 closed → 1 open
    target: 0,
    collider,
    center: pos(mid),
    toggle() { this.target = this.target > 0.5 ? 0 : 1; },
    update(dt) {
      if (this.t === this.target) return;
      const k = Math.min(1, dt * 3.2);
      this.t += (this.target - this.t) * k;
      if (Math.abs(this.t - this.target) < 0.002) this.t = this.target;
      const e = this.t;
      for (const pv of this.pivots) {
        if (pv.slide !== undefined) pv.obj.position.copy(pv.base).addScaledVector(axis, pv.slide * e);
        else pv.obj.rotation.y = pv.open * e;
      }
    },
    fixedCollider,
    get blocking() { return this.t < (this.style === 'slider' ? 0.75 : 0.3); },
  };
  leafMeshes.forEach((m) => (m.userData.door = door));
  return door;
}

// ---------- helpers ----------
function rectPts(r) {
  const [x0, y0, x1, y1] = r.map((v) => v * FT);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}
function inRect(p, r) { return p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]; }

/** Horizontal polygon (meters). up=true → faces up (floor), else faces down (ceiling). */
function flatShape(pts, mat, y, up) {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, up ? -z : z)));
  const geo = new THREE.ShapeGeometry(shape);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  // UVs = shape coords (meters) → textures tile at real size. Flip v for floors so it reads naturally.
  return m;
}
