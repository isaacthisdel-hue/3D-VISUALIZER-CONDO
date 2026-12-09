import * as THREE from 'three';
import { windowedMaterial } from '../viewer/materials.js';

// Stylised Montréal seen from Pointe-Nord, Île-des-Sœurs (Nuns' Island).
// Every feature is placed by real compass bearing (° clockwise from north) and
// distance (m) from the tower, so the view out each window points the right way.
// Not a copy of any map imagery: low-poly massing only.

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function buildMontreal(dirOf) {
  // dirOf(bearing) → THREE.Vector2(x, z) unit vector in scene space
  const P = (b, d) => dirOf(b).multiplyScalar(d);
  const g = new THREE.Group();
  const R = rng(42);

  // ---------- land ----------
  const landMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 });
  const polys = [];
  const land = (pts, color, y = 0) => {
    polys.push(pts.map(([b, d]) => P(b, d)));
    const shape = new THREE.Shape(pts.map(([b, d]) => { const v = P(b, d); return new THREE.Vector2(v.x, -v.y); }));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), landMat(color));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    g.add(m);
  };
  // Nuns' Island (we're on the northern tip, river right in front)
  land([[300, 190], [325, 140], [350, 100], [15, 80], [45, 70], [75, 75], [100, 105], [122, 220], [140, 700], [160, 2500], [185, 4800], [205, 5200], [225, 3000], [245, 1200], [268, 430], [285, 260]], '#6f7d5c');
  // Verdun / Pointe-Saint-Charles / downtown
  land([[205, 2400], [230, 1400], [255, 650], [280, 500], [300, 580], [318, 760], [335, 1100], [352, 1500], [2, 2300], [8, 3400], [12, 4600], [16, 9000], [300, 9000], [240, 7000], [210, 5000]], '#7a7c72', 0.2);
  // Cité du Havre (Habitat 67)
  land([[352, 1450], [6, 2000], [16, 2850], [21, 3050], [19, 2900], [9, 2000], [357, 1420]], '#77806a', 0.3);
  // Parc Jean-Drapeau (Île Sainte-Hélène & Notre-Dame)
  land([[18, 3300], [28, 3400], [42, 4200], [40, 5400], [30, 5600], [22, 5000], [17, 4000]], '#5f7550', 0.3);
  // South shore (Saint-Lambert / Longueuil / Brossard)
  land([[45, 6000], [55, 4300], [75, 3300], [100, 3000], [125, 3300], [150, 4500], [165, 7000], [150, 13000], [60, 13000]], '#7a7b70', 0.2);

  // ---------- buildings (instanced, procedural windows) ----------
  const onLand = (p) => polys.some((poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  });
  const specs = [];
  const scatter = (n, b0, b1, d0, d1, h0, h1, f0, f1, tallChance = 0, tallH = 0) => {
    for (let i = 0; i < n; i++) {
      const b = b0 + (b1 - b0) * R();
      const d = d0 + (d1 - d0) * Math.sqrt(R());
      let h = h0 + (h1 - h0) * R() * R();
      if (R() < tallChance) h = tallH * (0.7 + 0.3 * R());
      const f = f0 + (f1 - f0) * R();
      if (!onLand(P(b, d))) continue;
      specs.push({ p: P(b, d), w: f, d: f * (0.6 + R() * 0.8), h, rot: R() * Math.PI });
    }
  };
  scatter(110, 319, 338, 2800, 3900, 40, 150, 22, 48, 0.12, 215);  // downtown
  scatter(45, 338, 352, 1700, 2500, 30, 110, 18, 40);               // Griffintown
  scatter(260, 248, 322, 650, 2600, 8, 22, 12, 30);                  // Verdun / PSC
  scatter(150, 140, 265, 300, 3200, 10, 50, 15, 40, 0.15, 90);       // Nuns' Island
  scatter(220, 58, 150, 3400, 7000, 8, 26, 14, 38, 0.06, 90);        // South shore
  scatter(20, 50, 62, 4400, 5200, 30, 100, 20, 35);                  // Longueuil centre
  // Pointe-Nord neighbours (approximate: Evolo 2, Evolo X, the blue towers)
  const tower = (b, d, w, dd, h, rot = 0) => specs.push({ p: P(b, d), w, d: dd, h, rot, near: true });
  tower(258, 95, 26, 24, 96);   // Evolo 2
  tower(284, 250, 26, 28, 92);  // Evolo X
  tower(293, 345, 24, 30, 98);
  tower(225, 120, 40, 22, 20);
  tower(250, 150, 60, 14, 12);
  tower(200, 170, 50, 18, 24);

  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mats = [
    windowedMaterial({ wall: '#cfcac0', glass: '#2e4757', colW: 2.2, floorH: 3.4, seed: 5, lit: 0.4 }),
    windowedMaterial({ wall: '#8f9aa1', glass: '#2a3f4c', colW: 1.8, floorH: 3.6, frac: [0.9, 0.78], seed: 9, lit: 0.45 }),
    windowedMaterial({ wall: '#b8a58a', glass: '#3a4247', colW: 2.6, floorH: 3.1, frac: [0.6, 0.55], seed: 13, lit: 0.3 }),
  ];
  const buckets = mats.map(() => []);
  specs.forEach((s, i) => buckets[s.near ? 0 : i % 3].push(s));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  buckets.forEach((list, bi) => {
    const im = new THREE.InstancedMesh(geo, mats[bi], list.length);
    list.forEach((s, i) => {
      q.setFromEuler(e.set(0, s.rot, 0));
      m4.compose(new THREE.Vector3(s.p.x, 0, s.p.y), q, new THREE.Vector3(s.w, s.h, s.d));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    g.add(im);
  });

  // ---------- landmarks ----------
  // Mount Royal behind downtown
  const mtn = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), landMat('#566b47'));
  const mp = P(317, 4700);
  mtn.position.set(mp.x, 0, mp.y);
  mtn.scale.set(1500, 235, 1100);
  g.add(mtn);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(2, 31, 2), new THREE.MeshStandardMaterial({ color: '#ddd', emissive: '#fff4e0', emissiveIntensity: 0 }));
  cross.position.set(mp.x + 120, 235, mp.y + 60);
  cross.userData.nightGlow = true;
  g.add(cross);

  // Habitat 67-ish stacked boxes
  const hab = new THREE.MeshStandardMaterial({ color: '#c8c2b6', roughness: 1 });
  const hp = P(12, 2750);
  for (let i = 0; i < 70; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 7), hab);
    b.position.set(hp.x + (R() - 0.5) * 200, 2.5 + Math.floor(R() * 7) * 5, hp.y + (R() - 0.5) * 50);
    b.rotation.y = R() > 0.5 ? 0 : Math.PI / 2;
    g.add(b);
  }
  // Biosphère
  const bio = new THREE.Mesh(new THREE.SphereGeometry(38, 18, 12), new THREE.MeshStandardMaterial({ color: '#c9d3d6', wireframe: true }));
  const bp = P(26, 4300);
  bio.position.set(bp.x, 30, bp.y);
  g.add(bio);

  // Bridges
  const bridgeMat = new THREE.MeshStandardMaterial({ color: '#4f5a55', roughness: 0.8 });
  const bridge = (a, b, h, w, piers = 12, mat = bridgeMat) => {
    const A = new THREE.Vector3(a.x, h, a.y), Bv = new THREE.Vector3(b.x, h, b.y);
    const len = A.distanceTo(Bv);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 3, len), mat);
    deck.position.copy(A).lerp(Bv, 0.5);
    deck.lookAt(Bv);
    g.add(deck);
    for (let i = 1; i < piers; i++) {
      const p = A.clone().lerp(Bv, i / piers);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(6, h, 6), mat);
      pier.position.set(p.x, h / 2 - 3, p.z);
      g.add(pier);
    }
    return { A, B: Bv };
  };
  // Jacques-Cartier (green steel)
  const jc = bridge(P(4, 5600), P(40, 6600), 50, 22, 14, new THREE.MeshStandardMaterial({ color: '#566b5e' }));
  const jcMid = jc.A.clone().lerp(jc.B, 0.35);
  const truss = new THREE.Mesh(new THREE.BoxGeometry(22, 30, 380), new THREE.MeshStandardMaterial({ color: '#566b5e', wireframe: true }));
  truss.position.set(jcMid.x, 65, jcMid.z);
  truss.lookAt(jc.B.x, 65, jc.B.z);
  g.add(truss);
  // Samuel-De Champlain (white, cable-stayed pylon)
  const ch = bridge(P(245, 1100), P(118, 3700), 38, 60, 20, new THREE.MeshStandardMaterial({ color: '#d7d9d6' }));
  const pyl = ch.A.clone().lerp(ch.B, 0.72);
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(8, 170, 8), new THREE.MeshStandardMaterial({ color: '#eceeed' }));
  pylon.position.set(pyl.x, 85, pyl.z);
  g.add(pylon);
  // Pont de la Concorde (low, toward the islands)
  bridge(P(15, 2700), P(22, 3350), 12, 18, 8);

  // ---------- trees ----------
  const treeGeo = new THREE.IcosahedronGeometry(1, 0);
  const treeMat = new THREE.MeshStandardMaterial({ color: '#4a6b3c', roughness: 1, flatShading: true });
  const trees = [];
  for (let i = 0; i < 120; i++) trees.push([-60 + R() * 190, 30 + R() * 70, 5 + R() * 4]);   // shoreline park
  for (let i = 0; i < 160; i++) trees.push([140 + R() * 150, 120 + R() * 1500, 4 + R() * 4]); // island
  for (let i = 0; i < 80; i++) trees.push([16 + R() * 26, 3500 + R() * 1800, 6 + R() * 4]);  // Jean-Drapeau
  const okTrees = trees.filter(([b, d]) => onLand(P(b, d)));
  const ti = new THREE.InstancedMesh(treeGeo, treeMat, okTrees.length);
  okTrees.forEach(([b, d, s], i) => {
    const p = P(b, d);
    m4.compose(new THREE.Vector3(p.x, s * 0.9, p.y), q.identity(), new THREE.Vector3(s, s * 1.2, s));
    ti.setMatrixAt(i, m4);
  });
  ti.castShadow = true;
  g.add(ti);

  return g;
}
