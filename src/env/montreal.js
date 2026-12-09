import * as THREE from 'three';
import { windowedMaterial } from '../viewer/materials.js';

// Stylised Montréal around Pointe-Nord, Île-des-Sœurs (Nuns' Island).
// Everything is placed from real latitude/longitude (approximate, a few tens of metres),
// converted to metres around the tower, so each window looks the right way.
// Low-poly massing only — not a copy of any map imagery.

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function buildMontreal(geo) {
  // geo(lat, lon) → THREE.Vector2(x, z) in scene metres relative to the tower centre
  const g = new THREE.Group();
  const R = rng(42);
  const ll = (arr) => arr.map(([la, lo]) => geo(la, lo));

  // ---------- land ----------
  const polys = [];
  const land = (pts, color, y = 0) => {
    const P = ll(pts);
    polys.push(P);
    const shape = new THREE.Shape(P.map((v) => new THREE.Vector2(v.x, -v.y)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    g.add(m);
  };
  // Nuns' Island
  land([
    [45.4768, -73.5432], [45.4752, -73.5405], [45.4740, -73.5385], [45.4728, -73.5363], [45.4712, -73.5347],
    [45.4690, -73.5332], [45.4660, -73.5318], [45.4620, -73.5300], [45.4560, -73.5310], [45.4480, -73.5380],
    [45.4420, -73.5470], [45.4450, -73.5570], [45.4530, -73.5600], [45.4620, -73.5570], [45.4690, -73.5520],
    [45.4740, -73.5475], [45.4762, -73.5452],
  ], '#6f7d5c');
  // Verdun / Pointe-Saint-Charles / downtown / Old Montréal
  land([
    [45.4400, -73.6000], [45.4520, -73.5660], [45.4650, -73.5610], [45.4745, -73.5530], [45.4830, -73.5480],
    [45.4890, -73.5455], [45.4960, -73.5500], [45.5040, -73.5510], [45.5120, -73.5480], [45.5210, -73.5450],
    [45.5320, -73.5390], [45.5600, -73.5250], [45.6200, -73.5200], [45.6200, -73.7200], [45.4400, -73.7200],
  ], '#7a7c72', 0.2);
  // Cité du Havre (Habitat 67)
  land([[45.4890, -73.5462], [45.4960, -73.5455], [45.5000, -73.5440], [45.5060, -73.5375], [45.5085, -73.5335], [45.5075, -73.5330], [45.5000, -73.5415], [45.4900, -73.5430]], '#77806a', 0.3);
  // Parc Jean-Drapeau (Île Notre-Dame + Île Sainte-Hélène)
  land([[45.4950, -73.5330], [45.5000, -73.5250], [45.5080, -73.5230], [45.5180, -73.5250], [45.5240, -73.5310], [45.5200, -73.5370], [45.5110, -73.5375], [45.5020, -73.5370]], '#5f7550', 0.3);
  // South shore (Brossard / Saint-Lambert / Longueuil)
  land([[45.4200, -73.5150], [45.4550, -73.5080], [45.4850, -73.5050], [45.5050, -73.5130], [45.5250, -73.5120], [45.5400, -73.4900], [45.5600, -73.4600], [45.5600, -73.3200], [45.4000, -73.3200], [45.4000, -73.5200]], '#7a7b70', 0.2);

  const onLand = (p) => polys.some((poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  });

  // ---------- buildings (instanced, procedural windows) ----------
  const specs = [];
  const area = (n, lat, lon, radius, h0, h1, f0, f1, tallChance = 0, tallH = 0) => {
    const c = geo(lat, lon);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, r = radius * Math.sqrt(R());
      const p = new THREE.Vector2(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
      if (!onLand(p) || p.length() < 220) continue;
      let h = h0 + (h1 - h0) * R() * R();
      if (R() < tallChance) h = tallH * (0.7 + 0.3 * R());
      const f = f0 + (f1 - f0) * R();
      specs.push({ p, w: f, d: f * (0.6 + R() * 0.8), h, rot: R() * Math.PI });
    }
  };
  area(150, 45.5005, -73.5680, 900, 40, 150, 22, 48, 0.14, 215); // downtown core
  area(60, 45.4935, -73.5600, 550, 30, 110, 18, 40);             // Griffintown
  area(60, 45.5065, -73.5560, 450, 12, 40, 16, 35);              // Old Montréal
  area(140, 45.4830, -73.5600, 700, 8, 18, 12, 28);              // Pointe-Saint-Charles
  area(260, 45.4600, -73.5760, 1500, 8, 22, 12, 30);             // Verdun
  area(130, 45.4580, -73.5460, 1300, 10, 45, 15, 40, 0.12, 80);  // Nuns' Island
  area(260, 45.4850, -73.4700, 2600, 8, 26, 14, 38, 0.04, 90);   // South shore
  area(30, 45.5260, -73.5150, 500, 30, 110, 20, 35);             // Longueuil centre
  // Pointe-Nord neighbours (positions read from the satellite view; heights approximate)
  const near = (lat, lon, w, d, h, rot = 0.35) => specs.push({ p: geo(lat, lon), w, d, h, rot, near: true });
  near(45.47235, -73.53725, 26, 26, 98);   // Evolo 2
  near(45.47382, -73.53906, 26, 26, 86);   // Evolo 1
  near(45.47341, -73.53940, 24, 30, 80);   // Evolo Nex
  near(45.47480, -73.54060, 26, 28, 92);   // Evolo X
  near(45.47190, -73.53900, 55, 18, 20);   // mid-rise blocks
  near(45.47110, -73.53980, 60, 16, 14);
  near(45.47040, -73.53740, 22, 18, 12);   // pavilion

  const geoBox = new THREE.BoxGeometry(1, 1, 1);
  geoBox.translate(0, 0.5, 0);
  const mats = [
    windowedMaterial({ wall: '#d6d2c9', glass: '#2e4757', colW: 2.2, floorH: 3.1, seed: 5, lit: 0.4 }),
    windowedMaterial({ wall: '#8f9aa1', glass: '#2a3f4c', colW: 1.8, floorH: 3.6, frac: [0.9, 0.78], seed: 9, lit: 0.45 }),
    windowedMaterial({ wall: '#b8a58a', glass: '#3a4247', colW: 2.6, floorH: 3.1, frac: [0.6, 0.55], seed: 13, lit: 0.3 }),
  ];
  const buckets = mats.map(() => []);
  specs.forEach((s, i) => buckets[s.near ? 0 : i % 3].push(s));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  buckets.forEach((list, bi) => {
    const im = new THREE.InstancedMesh(geoBox, mats[bi], list.length);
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
  const mtn = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#566b47', roughness: 1 }));
  const mp = geo(45.5060, -73.5880);
  mtn.position.set(mp.x, 0, mp.y);
  mtn.scale.set(1500, 233, 1100);
  g.add(mtn);
  const cp = geo(45.5097, -73.5874);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(2, 31, 2), new THREE.MeshStandardMaterial({ color: '#ddd', emissive: '#fff4e0', emissiveIntensity: 0 }));
  cross.position.set(cp.x, 222, cp.y);
  cross.userData.nightGlow = true;
  g.add(cross);

  const hab = new THREE.MeshStandardMaterial({ color: '#c8c2b6', roughness: 1 });
  const hp = geo(45.4997, -73.5434);
  for (let i = 0; i < 70; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 7), hab);
    b.position.set(hp.x + (R() - 0.5) * 180, 2.5 + Math.floor(R() * 7) * 5, hp.y + (R() - 0.5) * 50);
    b.rotation.y = R() > 0.5 ? 0.6 : 0.6 + Math.PI / 2;
    g.add(b);
  }
  const bio = new THREE.Mesh(new THREE.SphereGeometry(38, 18, 12), new THREE.MeshStandardMaterial({ color: '#c9d3d6', wireframe: true }));
  const bp = geo(45.5141, -73.5313);
  bio.position.set(bp.x, 30, bp.y);
  g.add(bio);

  const bridgeMat = new THREE.MeshStandardMaterial({ color: '#4f5a55', roughness: 0.8 });
  const bridge = (a, b, h, w, piers = 12, mat = bridgeMat) => {
    const A3 = new THREE.Vector3(a.x, h, a.y), B3 = new THREE.Vector3(b.x, h, b.y);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 3, A3.distanceTo(B3)), mat);
    deck.position.copy(A3).lerp(B3, 0.5);
    deck.lookAt(B3);
    g.add(deck);
    for (let i = 1; i < piers; i++) {
      const p = A3.clone().lerp(B3, i / piers);
      const pier = new THREE.Mesh(new THREE.BoxGeometry(6, h, 6), mat);
      pier.position.set(p.x, h / 2 - 3, p.z);
      g.add(pier);
    }
    return { A3, B3 };
  };
  const green = new THREE.MeshStandardMaterial({ color: '#566b5e' });
  const jc = bridge(geo(45.5196, -73.5455), geo(45.5303, -73.5190), 50, 22, 14, green); // Jacques-Cartier
  const jcMid = jc.A3.clone().lerp(jc.B3, 0.3);
  const truss = new THREE.Mesh(new THREE.BoxGeometry(22, 30, 380), new THREE.MeshStandardMaterial({ color: '#566b5e', wireframe: true }));
  truss.position.set(jcMid.x, 65, jcMid.z);
  truss.lookAt(jc.B3.x, 65, jc.B3.z);
  g.add(truss);
  const white = new THREE.MeshStandardMaterial({ color: '#d7d9d6' });
  bridge(geo(45.4650, -73.5560), geo(45.4560, -73.4940), 38, 60, 22, white); // Samuel-De Champlain
  const py = geo(45.4592, -73.5170);
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(8, 170, 8), white);
  pylon.position.set(py.x, 85, py.y);
  g.add(pylon);
  bridge(geo(45.5038, -73.5392), geo(45.5068, -73.5335), 12, 18, 8); // Pont de la Concorde

  // ---------- trees ----------
  const treeMat = new THREE.MeshStandardMaterial({ color: '#4a6b3c', roughness: 1, flatShading: true });
  const trees = [];
  const shore = geo(45.4712, -73.5352);
  for (let i = 0; i < 160; i++) trees.push([shore.x + (R() - 0.5) * 260, shore.y + (R() - 0.5) * 260, 4 + R() * 4]);
  const isl = geo(45.4600, -73.5450);
  for (let i = 0; i < 260; i++) trees.push([isl.x + (R() - 0.5) * 2200, isl.y + (R() - 0.5) * 2200, 4 + R() * 4]);
  const jd = geo(45.5100, -73.5300);
  for (let i = 0; i < 120; i++) trees.push([jd.x + (R() - 0.5) * 1100, jd.y + (R() - 0.5) * 1100, 6 + R() * 4]);
  const ok = trees.filter(([x, z]) => onLand(new THREE.Vector2(x, z)) && Math.hypot(x, z) > 30);
  const ti = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), treeMat, ok.length);
  ok.forEach(([x, z, s], i) => {
    m4.compose(new THREE.Vector3(x, s * 0.9, z), q.identity(), new THREE.Vector3(s, s * 1.2, s));
    ti.setMatrixAt(i, m4);
  });
  ti.castShadow = true;
  g.add(ti);

  return g;
}
