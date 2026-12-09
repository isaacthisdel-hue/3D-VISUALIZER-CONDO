import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { getMaterials } from './materials.js';

// Furniture & fixture library. Everything is built from simple primitives.
// Convention: origin = center of footprint on the floor, the "front" faces +Z.
// Sizes in the apartment JSON are in feet (w = width, d = depth); defaults below.
export const FT = 0.3048;

export const DEFAULTS = {
  sofa: { w: 7, d: 3 }, armchair: { w: 2.8, d: 2.8 }, coffeeTable: { w: 2.5, d: 2.5 }, sideTable: { w: 1.4, d: 1.4 },
  mediaConsole: { w: 5, d: 1.3 }, plant: { w: 1.4, d: 1.4 }, floorLamp: { w: 1.2, d: 1.2 }, diningTable: { w: 5.5, d: 3 },
  barStool: { w: 1.3, d: 1.3 }, bed: { w: 5, d: 6.8 }, nightstand: { w: 1.6, d: 1.5 }, dresser: { w: 5, d: 1.5 },
  desk: { w: 4, d: 2 }, officeChair: { w: 2, d: 2 }, loungeChair: { w: 2.2, d: 4.2 }, outdoorTable: { w: 1.9, d: 1.9 },
  rug: { w: 8, d: 5 }, island: { w: 8, d: 3 }, counter: { w: 8, d: 2.2 }, fridge: { w: 3, d: 2.6 }, pantry: { w: 2, d: 2.5 },
  vanity: { w: 3, d: 1.7 }, toilet: { w: 1.5, d: 2.3 }, shower: { w: 5, d: 3 }, tub: { w: 5, d: 2.6 }, linen: { w: 1.6, d: 1.6 },
  washerDryer: { w: 2.3, d: 2.4 }, closetRod: { w: 5, d: 1.8 }, tv: { w: 4, d: 0.5 }, bookshelf: { w: 3, d: 1.1 },
  wardrobe: { w: 4, d: 2 }, gamingChair: { w: 2.2, d: 2.2 }, pendant: { w: 1, d: 1 }, art: { w: 3, d: 0.1 },
  fruitBowl: { w: 1, d: 1 }, towelBar: { w: 2, d: 0.3 }, tileWall: { w: 5, d: 0.05 },
};
// Things you can walk over / that sit inside closets don't block the player
export const NO_COLLIDE = new Set(['rug', 'closetRod', 'pendant', 'art', 'fruitBowl', 'towelBar', 'tileWall']);

function box(w, h, d, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}
function cyl(r, h, mat, x = 0, y = 0, z = 0, seg = 28, rTop = r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, r, h, seg), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function tinted(mat, color) {
  if (!color) return mat;
  const m = mat.clone();
  m.color = new THREE.Color(color);
  return m;
}

const B = {
  rug(s, M, W, D) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(W, 0.012, D), tinted(M.fabric, s.color ?? '#c9bfb0'));
    m.position.y = 0.006; m.receiveShadow = true;
    return [m];
  },
  sofa(s, M, W, D) {
    const f = tinted(M.fabric, s.color);
    const out = [];
    out.push(box(W, 0.12, D, M.black, 0, 0.0, 0));
    out.push(box(W, 0.3, D, f, 0, 0.1, 0));
    const seats = Math.max(1, Math.round((W - 0.4) / 0.85));
    const cw = (W - 0.36) / seats;
    for (let i = 0; i < seats; i++) out.push(box(cw - 0.03, 0.16, D - 0.3, f, -W / 2 + 0.18 + cw * (i + 0.5), 0.4, 0.08));
    out.push(box(W, 0.48, 0.24, f, 0, 0.4, -D / 2 + 0.12));
    out.push(box(0.18, 0.28, D, f, -W / 2 + 0.09, 0.4, 0));
    out.push(box(0.18, 0.28, D, f, W / 2 - 0.09, 0.4, 0));
    const pil = tinted(M.linen, '#e7dccb');
    out.push(box(0.45, 0.4, 0.12, pil, -W / 2 + 0.5, 0.52, -D / 2 + 0.32));
    out.push(box(0.45, 0.4, 0.12, pil, W / 2 - 0.5, 0.52, -D / 2 + 0.32));
    return out;
  },
  armchair(s, M, W, D) {
    const f = tinted(M.fabric, s.color ?? '#a48f78');
    return [
      box(W * 0.9, 0.38, D * 0.9, f, 0, 0.06, 0),
      box(W * 0.9, 0.42, 0.18, f, 0, 0.44, -D * 0.45 + 0.09),
      box(0.14, 0.24, D * 0.9, f, -W * 0.45 + 0.07, 0.44, 0),
      box(0.14, 0.24, D * 0.9, f, W * 0.45 - 0.07, 0.44, 0),
      box(W * 0.8, 0.06, D * 0.8, M.black, 0, 0, 0),
    ];
  },
  coffeeTable(s, M, W) {
    const h = (s.h ?? 1.3) * FT;
    return [cyl(W / 2, 0.04, M.woodLight, 0, h - 0.04), cyl(0.06, h - 0.04, M.black, 0, 0), cyl(W / 4, 0.02, M.black, 0, 0)];
  },
  sideTable(s, M, W) {
    return [cyl(W / 2, 0.03, M.wood, 0, 0.52), cyl(0.03, 0.52, M.black), cyl(W / 3, 0.02, M.black)];
  },
  outdoorTable(s, M, W) {
    return [cyl(W / 2, 0.03, M.outdoor, 0, 0.45), cyl(0.04, 0.45, M.outdoor)];
  },
  mediaConsole(s, M, W, D) {
    const tvW = Math.min(W * 0.75, 1.45);
    return [
      box(W, 0.48, D, M.wood, 0, 0.08, 0),
      box(W - 0.1, 0.08, D - 0.1, M.black, 0, 0, 0),
      box(tvW, tvW * 0.5625, 0.04, M.screen, 0, 1.0, -D / 2 + 0.15),
      box(0.3, 0.44, 0.2, M.black, 0, 0.56, -D / 2 + 0.15),
    ];
  },
  plant(s, M) {
    const out = [cyl(0.2, 0.42, M.pot, 0, 0, 0, 20, 0.24)];
    const leaf = M.plant;
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 + (i % 3) * 0.05, 0), leaf);
      const a = i * 2.4;
      m.position.set(Math.cos(a) * 0.15, 0.7 + (i % 4) * 0.22, Math.sin(a) * 0.15);
      m.castShadow = true;
      out.push(m);
    }
    return out;
  },
  floorLamp(s, M) {
    const shade = cyl(0.22, 0.34, M.lampShade, 0, 1.3, 0, 24, 0.17);
    shade.userData.lampShade = true;
    return [cyl(0.15, 0.03, M.black), cyl(0.015, 1.35, M.black), shade];
  },
  diningTable(s, M, W, D) {
    const out = [box(W, 0.05, D, M.woodLight, 0, 0.71, 0)];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box(0.06, 0.71, 0.06, M.black, sx * (W / 2 - 0.15), 0, sz * (D / 2 - 0.15)));
    const seats = s.seats ?? 6;
    const side = Math.max(0, Math.floor((seats - 2) / 2));
    const chair = (x, z, rotY) => {
      const g = new THREE.Group();
      g.add(box(0.45, 0.05, 0.45, M.fabricDark, 0, 0.45, 0));
      g.add(box(0.45, 0.42, 0.05, M.fabricDark, 0, 0.5, -0.2));
      for (const a of [-0.19, 0.19]) for (const b of [-0.19, 0.19]) g.add(box(0.03, 0.45, 0.03, M.black, a, 0, b));
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      return g;
    };
    for (let i = 0; i < side; i++) {
      const x = -W / 2 + (W / side) * (i + 0.5);
      out.push(chair(x, -D / 2 - 0.25, 0));
      out.push(chair(x, D / 2 + 0.25, Math.PI));
    }
    if (seats >= 2) {
      out.push(chair(-W / 2 - 0.25, 0, Math.PI / 2));
      out.push(chair(W / 2 + 0.25, 0, -Math.PI / 2));
    }
    return out;
  },
  barStool(s, M) {
    return [cyl(0.19, 0.06, M.fabricDark, 0, 0.66), cyl(0.025, 0.66, M.steel), cyl(0.18, 0.02, M.steel), cyl(0.16, 0.015, M.steel, 0, 0.25)];
  },
  bed(s, M, W, D) {
    const out = [];
    out.push(box(W, 0.3, D, tinted(M.fabric, '#8e877d'), 0, 0.05, 0.02));
    out.push(box(W - 0.06, 0.24, D - 0.12, M.linen, 0, 0.35, 0.04));
    out.push(box(W + 0.02, 0.06, D * 0.62, tinted(M.fabric, s.color ?? '#9aa3a8'), 0, 0.59, D * 0.19));
    out.push(box(W + 0.1, 1.05, 0.1, tinted(M.fabric, '#8e877d'), 0, 0.05, -D / 2 - 0.02));
    const n = W > 1.3 ? 2 : 1;
    for (let i = 0; i < n; i++) out.push(box(W / n - 0.15, 0.16, 0.38, M.linen, -W / 2 + (W / n) * (i + 0.5), 0.6, -D / 2 + 0.32));
    return out;
  },
  nightstand(s, M, W, D) {
    const lamp = cyl(0.12, 0.2, M.lampShade, 0, 0.82, -0.02, 20, 0.09);
    lamp.userData.lampShade = true;
    return [box(W, 0.55, D, M.wood, 0, 0.02, 0), box(W - 0.06, 0.02, 0.01, M.black, 0, 0.35, D / 2 + 0.005), cyl(0.05, 0.25, M.pot, 0, 0.57, -0.02), lamp];
  },
  dresser(s, M, W, D) {
    const h = s.low ? 0.5 : 0.82;
    const out = [box(W, h, D, M.wood, 0, 0.04, 0)];
    const rows = s.low ? 1 : 3;
    for (let i = 1; i <= rows; i++) out.push(box(W - 0.04, 0.008, 0.01, M.black, 0, 0.04 + (h / (rows + 1)) * i, D / 2 + 0.005));
    return out;
  },
  desk(s, M, W, D) {
    const out = [
      box(W, 0.04, D, M.woodLight, 0, 0.73, 0),
      box(0.05, 0.73, D - 0.1, M.black, -W / 2 + 0.08, 0, 0),
      box(0.05, 0.73, D - 0.1, M.black, W / 2 - 0.08, 0, 0),
      box(W - 0.2, 0.05, 0.05, M.black, 0, 0.6, -D / 2 + 0.1),
    ];
    const n = s.monitors ?? 1;
    const back = -D / 2 + 0.2;
    if (n === 1) {
      out.push(box(0.6, 0.36, 0.03, M.screen, 0, 0.92, back), box(0.04, 0.18, 0.04, M.black, 0, 0.77, back));
    } else {
      // centre ultrawide-ish + angled side monitors
      out.push(box(0.8, 0.42, 0.03, M.screen, 0, 0.95, back), box(0.05, 0.2, 0.05, M.black, 0, 0.77, back - 0.03));
      out.push(box(0.35, 0.015, 0.22, M.black, 0, 0.77, back - 0.03));
      for (const side of n >= 3 ? [-1, 1] : [1]) {
        const m = box(0.62, 0.36, 0.03, M.screen, 0, 0, 0);
        const g = new THREE.Group();
        g.add(m);
        m.position.set(side * 0.31, 0.98, 0);
        g.position.set(side * 0.41, 0, back + 0.04);
        g.rotation.y = -side * 0.45;
        out.push(g);
      }
    }
    // keyboard, mouse, mat
    out.push(box(Math.min(W * 0.55, 1.0), 0.004, 0.4, M.fabricDark, 0, 0.77, 0.12));
    out.push(box(0.44, 0.02, 0.14, M.black, -0.05, 0.775, 0.12), box(0.06, 0.02, 0.1, M.black, 0.33, 0.775, 0.14));
    if (s.pc) {
      const tower = box(0.22, 0.48, 0.46, M.black, W / 2 - 0.45, 0, -0.05);
      out.push(tower);
      const glow = box(0.005, 0.4, 0.38, new THREE.MeshStandardMaterial({ color: '#223', emissive: '#6b5cff', emissiveIntensity: 0.6 }), W / 2 - 0.56, 0.04, -0.05);
      out.push(glow);
      // speakers + lamp
      out.push(box(0.12, 0.2, 0.14, M.black, -0.85, 0.77, back), box(0.12, 0.2, 0.14, M.black, 0.85, 0.77, back));
      out.push(cyl(0.08, 0.02, M.black, -W / 2 + 0.25, 0.77, back), cyl(0.01, 0.42, M.steel, -W / 2 + 0.25, 0.77, back));
    }
    if (s.led) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.01, 0.01), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#7d6bff', emissiveIntensity: 0 }));
      led.position.set(0, 0.73, -D / 2 + 0.01);
      led.userData.lampShade = true;
      led.userData.glow = '#7d6bff';
      out.push(led);
    }
    return out;
  },
  gamingChair(s, M) {
    const f = tinted(M.fabricDark, s.color ?? '#23272b');
    const back = box(0.55, 0.85, 0.09, f, 0, 0, 0);
    const bg = new THREE.Group();
    bg.add(back);
    bg.position.set(0, 0.5, -0.26);
    bg.rotation.x = -0.12;
    return [
      cyl(0.32, 0.04, M.black, 0, 0.02), cyl(0.035, 0.42, M.steel), box(0.55, 0.1, 0.52, f, 0, 0.44, 0),
      bg, box(0.06, 0.04, 0.32, M.black, -0.3, 0.64, -0.02), box(0.06, 0.04, 0.32, M.black, 0.3, 0.64, -0.02),
      box(0.3, 0.14, 0.08, tinted(M.fabric, '#b83a3a'), 0, 1.15, -0.33),
    ];
  },
  pendant(s, M) {
    const H = 2.74;
    const shade = cyl(0.16, 0.24, M.lampShade, 0, 1.62, 0, 24, 0.05);
    shade.userData.lampShade = true;
    return [cyl(0.005, H - 1.86, M.black, 0, 1.86), shade, cyl(0.05, 0.02, M.black, 0, H - 0.02)];
  },
  art(s, M) {
    const w = (s.w ?? 3) * FT, h = (s.h ?? 2) * FT, zc = s.z ?? 1.55;
    const c = document.createElement('canvas');
    c.width = 256; c.height = Math.round(256 * h / w);
    const g = c.getContext('2d');
    let r = (s.seed ?? 1) * 9301 + 49297;
    const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    const pal = [['#e8dfd0', '#c96f4a', '#2f4a57', '#d9b77a', '#8ea3a6'], ['#f1ece4', '#3b4a3f', '#a7b59a', '#d6a77a', '#1f2a30'], ['#ece6dc', '#6a7f99', '#c2b8a3', '#a04a3a', '#2b2b2b'], ['#efe9de', '#d18a5b', '#5b6e58', '#e3cf9a', '#30373d']][(s.seed ?? 1) % 4];
    g.fillStyle = pal[0]; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 7; i++) {
      g.fillStyle = pal[1 + (i % 4)];
      g.globalAlpha = 0.85;
      if (rnd() > 0.5) { g.beginPath(); g.arc(rnd() * c.width, rnd() * c.height, 20 + rnd() * 70, 0, Math.PI * 2); g.fill(); }
      else g.fillRect(rnd() * c.width * 0.8, rnd() * c.height * 0.8, 30 + rnd() * 120, 20 + rnd() * 90);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const frame = box(w + 0.05, h + 0.05, 0.03, M.black, 0, zc - h / 2 - 0.025, 0, false);
    const canvas = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    canvas.position.set(0, zc, 0.017);
    return [frame, canvas];
  },
  fruitBowl(s, M) {
    const out = [cyl(0.14, 0.07, M.porcelain, 0, 0.9, 0, 24, 0.17)];
    const cols = ['#d9a531', '#b8362b', '#7ba23f', '#e0822f'];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshStandardMaterial({ color: cols[i % 4], roughness: 0.5 }));
      m.position.set(Math.cos(i * 1.1) * 0.07, 0.99 + (i > 3 ? 0.04 : 0), Math.sin(i * 1.1) * 0.07);
      out.push(m);
    }
    return out;
  },
  towelBar(s, M, W) {
    return [box(W, 0.02, 0.02, M.steel, 0, 1.15, 0.06), box(W * 0.8, 0.55, 0.03, tinted(M.linen, s.color ?? '#e9e2d6'), 0, 0.62, 0.07)];
  },
  tileWall(s, M, W) {
    const h = s.h ?? 2.1;
    const geo = new THREE.PlaneGeometry(W, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * W, uv.getY(i) * h); // UVs in meters
    const m = new THREE.Mesh(geo, M.wallTile);
    m.position.set(0, h / 2, 0.008);
    m.receiveShadow = true;
    return [m];
  },
  officeChair(s, M) {
    return [cyl(0.25, 0.04, M.black, 0, 0.02), cyl(0.03, 0.42, M.steel), box(0.5, 0.07, 0.48, M.fabricDark, 0, 0.45, 0), box(0.48, 0.5, 0.05, M.fabricDark, 0, 0.55, -0.24)];
  },
  loungeChair(s, M, W, D) {
    const g = new THREE.Group();
    g.add(box(W, 0.06, D * 0.65, M.outdoor, 0, 0.3, D * 0.15));
    const back = box(W, 0.06, D * 0.42, M.outdoor, 0, 0, 0);
    back.position.set(0, 0.5, -D * 0.28);
    back.rotation.x = 0.9;
    g.add(back);
    for (const sx of [-1, 1]) for (const sz of [-0.3, 0.45]) g.add(box(0.04, 0.3, 0.04, M.outdoor, sx * (W / 2 - 0.05), 0, sz * D));
    return [g];
  },
  bookshelf(s, M, W, D) {
    const out = [box(W, 1.9, D, M.woodLight, 0, 0, 0)];
    for (let i = 1; i < 5; i++) out.push(box(W - 0.06, 0.25, D - 0.08, tinted(M.fabric, ['#8c6f5a', '#5c6b72', '#a89a7c', '#6e5a4b'][i - 1]), 0, i * 0.38 - 0.3, 0.02));
    return out;
  },
  wardrobe(s, M, W, D) {
    return [box(W, 2.1, D, M.cabinetLight), box(0.01, 1.9, 0.01, M.black, 0, 0.1, D / 2 + 0.005)];
  },
  tv(s, M, W) {
    return [box(W, W * 0.5625, 0.05, M.screen, 0, 1.0, 0)];
  },

  // ---------- fixtures ----------
  island(s, M, W, D) {
    const out = [box(W - 0.3, 0.86, D - 0.35, M.cabinet, 0, 0, 0.17), box(W, 0.04, D, M.quartz, 0, 0.86, 0)];
    const sx = (s.sinkOffset ?? 1) * FT;
    out.push(box(0.6, 0.012, 0.42, M.steel, sx, 0.895, 0.15));
    const tap = cyl(0.015, 0.32, M.steel, sx, 0.9, 0.42);
    out.push(tap);
    const front = 0.17 + (D - 0.35) / 2;
    out.push(box(0.6, 0.72, 0.012, M.steel, sx - 0.65, 0.1, front + 0.006)); // dishwasher
    out.push(box(0.5, 0.02, 0.025, M.steel, sx - 0.65, 0.74, front + 0.02));
    return out;
  },
  counter(s, M, W, D) {
    const out = [box(W, 0.86, D - 0.05, M.cabinet, 0, 0, 0), box(W, 0.04, D, M.quartz, 0, 0.86, 0)];
    const rx = (s.rangeOffset ?? 0) * FT;
    out.push(box(0.76, 0.012, 0.56, M.black, rx, 0.9, 0.05));
    for (const a of [-0.17, 0.17]) for (const b of [-0.12, 0.2]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.006, 6, 24), M.steel);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(rx + a, 0.915, 0.05 + b);
      out.push(ring);
    }
    out.push(box(0.76, 0.6, 0.02, M.black, rx, 0.12, D / 2));
    out.push(box(W, 0.55, 0.015, M.quartz, 0, 0.9, -D / 2 + 0.01));
    if (s.uppers) {
      out.push(box(W, 0.8, 0.36, M.cabinetLight, 0, 1.45, -D / 2 + 0.18));
      out.push(box(0.76, 0.12, 0.45, M.steel, rx, 1.33, -D / 2 + 0.23));
    }
    return out;
  },
  fridge(s, M, W, D) {
    return [box(W - 0.05, 2.1, D - 0.1, M.steel, 0, 0, 0), box(0.01, 1.2, 0.01, M.black, 0, 0.75, D / 2 - 0.04), box(0.02, 0.9, 0.03, M.black, 0.08, 0.9, D / 2 - 0.02)];
  },
  pantry(s, M, W, D) {
    return [box(W, 2.3, D, M.cabinetLight, 0, 0, 0), box(0.02, 0.4, 0.03, M.steel, W / 2 - 0.12, 1.0, D / 2 + 0.01)];
  },
  vanity(s, M, W, D) {
    const out = [box(W, 0.72, D - 0.05, M.woodLight, 0, 0.12, 0), box(W, 0.04, D, M.quartz, 0, 0.84, 0)];
    const n = s.sinks ?? 1;
    const basinMat = tinted(M.porcelain, '#e6ebed');
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + (W / n) * (i + 0.5);
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.004, 32), basinMat);
      basin.scale.set(1.25, 1, 1);
      basin.position.set(x, 0.882, 0.04);
      out.push(basin);
      out.push(cyl(0.018, 0.004, M.black, x, 0.884, 0.04, 12));
      out.push(cyl(0.014, 0.24, M.steel, x, 0.88, -D / 2 + 0.07));
      out.push(box(0.025, 0.025, 0.15, M.steel, x, 1.1, -D / 2 + 0.14));
    }
    // real reflective mirror (the viewer shows your avatar in it)
    const mw = Math.max(0.5, W - 0.1), mh = 0.95;
    const mirror = new Reflector(new THREE.PlaneGeometry(mw, mh), {
      clipBias: 0.003, textureWidth: 512, textureHeight: Math.round((512 * mh) / mw), color: 0xa3a8aa,
    });
    mirror.position.set(0, 1.55, -D / 2 + 0.02);
    mirror.userData.mirror = true;
    out.push(mirror);
    out.push(box(mw + 0.03, mh + 0.03, 0.012, M.black, 0, 1.55 - mh / 2 - 0.015, -D / 2 + 0.008, false));
    return out;
  },
  toilet(s, M) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.13, 0.38, 28), M.porcelain);
    bowl.scale.set(1, 1, 1.3);
    bowl.position.set(0, 0.19, 0.06);
    bowl.castShadow = true;
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 28), M.porcelain);
    seat.rotation.x = Math.PI / 2;
    seat.scale.set(1, 1.3, 1);
    seat.position.set(0, 0.4, 0.07);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), tinted(M.porcelain, '#cfe0e6'));
    water.rotation.x = -Math.PI / 2;
    water.scale.set(1, 1.3, 1);
    water.position.set(0, 0.36, 0.07);
    return [box(0.42, 0.4, 0.17, M.porcelain, 0, 0.38, -0.27), box(0.44, 0.03, 0.19, M.porcelain, 0, 0.78, -0.27), box(0.05, 0.015, 0.02, M.steel, 0.12, 0.7, -0.18), bowl, seat, water];
  },
  shower(s, M, W, D) {
    const out = [box(W, 0.035, D, tinted(M.porcelain, '#e9e9e6'), 0, 0, 0)];
    out.push(cyl(0.04, 0.004, M.steel, 0, 0.036, 0));
    // glass front: fixed panel + door, full height with a thin frame
    const gh = 2.0;
    const fixedW = W * 0.5, doorW = W * 0.5 - 0.02;
    const fixed = new THREE.Mesh(new THREE.BoxGeometry(fixedW, gh, 0.01), M.glass);
    fixed.position.set(W / 2 - fixedW / 2, 0.035 + gh / 2, D / 2 - 0.02);
    fixed.renderOrder = 2;
    const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, gh, 0.01), M.glass);
    door.position.set(-W / 2 + doorW / 2, 0.035 + gh / 2, D / 2 - 0.05);
    door.renderOrder = 2;
    out.push(fixed, door);
    out.push(box(W, 0.025, 0.04, M.steel, 0, 0.035 + gh, D / 2 - 0.035));
    out.push(box(0.02, 0.3, 0.03, M.steel, -W / 2 + doorW - 0.08, 0.9, D / 2 - 0.02)); // door pull
    // rain head on an arm, mixer, hand shower on a rail
    out.push(box(0.03, 0.03, 0.35, M.steel, W / 2 - 0.5, 2.05, -D / 2 + 0.17));
    out.push(cyl(0.12, 0.015, M.steel, W / 2 - 0.5, 2.02, -D / 2 + 0.33));
    out.push(cyl(0.035, 0.05, M.steel, W / 2 - 0.5, 1.05, -D / 2 + 0.03));
    out.push(box(0.02, 0.7, 0.02, M.steel, W / 2 - 0.2, 0.9, -D / 2 + 0.03));
    return out;
  },
  tub(s, M, W, D) {
    const rim = 0.08;
    return [
      box(W, 0.5, D, M.porcelain),
      box(W - rim * 2, 0.012, D - rim * 2, tinted(M.porcelain, '#e3ebee'), 0, 0.5, 0),
      box(W, 0.06, rim, M.porcelain, 0, 0.5, -D / 2 + rim / 2), box(W, 0.06, rim, M.porcelain, 0, 0.5, D / 2 - rim / 2),
      box(rim, 0.06, D, M.porcelain, -W / 2 + rim / 2, 0.5, 0), box(rim, 0.06, D, M.porcelain, W / 2 - rim / 2, 0.5, 0),
      cyl(0.02, 0.14, M.steel, -W / 2 + 0.04, 0.6, 0), cyl(0.1, 0.012, M.steel, -W / 2 + 0.1, 1.9, 0),
      box(0.02, 1.4, 0.02, M.steel, -W / 2 + 0.03, 0.56, 0),
    ];
  },
  linen(s, M, W, D) {
    return [box(W, 2.1, D, M.cabinetLight)];
  },
  washerDryer(s, M, W, D) {
    const out = [];
    for (const y of [0, 0.88]) {
      out.push(box(W - 0.05, 0.85, D - 0.1, M.porcelain, 0, y, 0));
      const door = new THREE.Mesh(new THREE.CircleGeometry(0.2, 28), M.screen);
      door.position.set(0, y + 0.42, D / 2 - 0.04);
      out.push(door);
    }
    return out;
  },
  closetRod(s, M, W, D) {
    const out = [box(W, 0.02, D, M.cabinetLight, 0, 1.75, 0), cyl(0.012, W, M.steel, 0, 1.65, 0)];
    out[1].rotation.z = Math.PI / 2;
    out[1].position.y = 1.65;
    const cols = ['#33414a', '#c9b8a0', '#f2efe9', '#6b4f3f', '#8a9aa3', '#2a2a2a', '#b75f4b', '#d8d2c4'];
    const n = Math.floor(W / 0.09);
    for (let i = 0; i < n; i++) {
      if ((i * 7) % 11 === 0) continue;
      const h = 0.7 + ((i * 37) % 10) / 20;
      out.push(box(0.03, h, D * 0.8, tinted(M.fabric, cols[i % cols.length]), -W / 2 + 0.06 + i * 0.09, 1.6 - h, 0, false));
    }
    return out;
  },
};

/** Footprint of a spec in metres. */
export function specDims(spec) {
  const def = DEFAULTS[spec.type] ?? { w: 2, d: 2 };
  return { W: (spec.w ?? def.w) * FT, D: (spec.d ?? def.d) * FT };
}

/** Build one item. Returns { object, footprint } (footprint = [w,d] meters, for collisions). */
export function buildItem(spec) {
  const M = getMaterials();
  const builder = B[spec.type];
  if (!builder) {
    console.warn(`Unknown furniture type "${spec.type}" — drawing a placeholder box`);
  }
  const def = DEFAULTS[spec.type] ?? { w: 2, d: 2 };
  const W = (spec.w ?? def.w) * FT;
  const D = (spec.d ?? def.d) * FT;
  const g = new THREE.Group();
  const parts = builder ? builder(spec, M, W, D) : [box(W, 0.8, D, M.fabric)];
  parts.forEach((p) => g.add(p));
  g.position.set(spec.x * FT, 0, spec.y * FT);
  g.rotation.y = -THREE.MathUtils.degToRad(spec.rot ?? 0);
  g.userData.spec = spec;
  return { object: g, W, D };
}
