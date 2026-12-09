import * as THREE from 'three';

// All textures are drawn procedurally on canvases: no image assets to host.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function finish(canvas, repeatMeters) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  // geometry UVs are in meters → one tile covers `repeatMeters`
  t.repeat.set(1 / repeatMeters, 1 / repeatMeters);
  return t;
}

/** Light oak plank floor. One tile = 2.4 m. */
export function woodTexture() {
  const S = 1024, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = rng(7);
  const rows = 13; // ~18.5 cm planks
  const rowH = S / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * 400;
    while (x < S) {
      const len = 300 + r() * 380;
      const base = 196 + r() * 22;
      g.fillStyle = `rgb(${base},${base * 0.83 | 0},${base * 0.64 | 0})`;
      g.fillRect(x, i * rowH, len, rowH);
      // grain
      for (let k = 0; k < 26; k++) {
        const y = i * rowH + r() * rowH;
        g.strokeStyle = `rgba(120,85,50,${0.04 + r() * 0.07})`;
        g.lineWidth = 0.6 + r() * 1.4;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.3, y + (r() - 0.5) * 6, x + len * 0.7, y + (r() - 0.5) * 6, x + len, y + (r() - 0.5) * 4);
        g.stroke();
      }
      g.fillStyle = 'rgba(70,50,30,0.35)';
      g.fillRect(x, i * rowH, 1.5, rowH);
      x += len;
    }
    g.fillStyle = 'rgba(70,50,30,0.3)';
    g.fillRect(0, i * rowH, S, 1.2);
  }
  return finish(c, 2.4);
}

/** 60x60 cm porcelain tile. One tile canvas = 1.2 m (2x2 tiles). */
export function tileTexture(color = '#d9d6d0') {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = rng(3);
  g.fillStyle = color;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},0.025)`;
    g.fillRect(r() * S, r() * S, 2 + r() * 6, 2 + r() * 6);
  }
  g.fillStyle = 'rgba(120,118,112,0.9)';
  for (let k = 0; k <= 2; k++) {
    g.fillRect(k * S / 2 - 1.5, 0, 3, S);
    g.fillRect(0, k * S / 2 - 1.5, S, 3);
  }
  return finish(c, 1.2);
}

export function concreteTexture() {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = rng(11);
  g.fillStyle = '#a9a8a3';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 6000; i++) {
    const v = 140 + r() * 60 | 0;
    g.fillStyle = `rgba(${v},${v},${v - 4},0.08)`;
    g.fillRect(r() * S, r() * S, 1 + r() * 4, 1 + r() * 4);
  }
  return finish(c, 2);
}

export function carpetTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = rng(5);
  g.fillStyle = '#3c3f45';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const v = 50 + r() * 40 | 0;
    g.fillStyle = `rgba(${v},${v + 2},${v + 8},0.25)`;
    g.fillRect(r() * S, r() * S, 1, 1);
  }
  return finish(c, 1);
}

/** Water normal map (tileable value-noise based), used by three's Water shader. */
export function waterNormals() {
  const S = 256;
  const h = new Float32Array(S * S);
  const r = rng(21);
  // sum of sines with random phases → tileable
  const waves = Array.from({ length: 24 }, () => ({
    kx: Math.round((r() - 0.5) * 16), ky: Math.round((r() - 0.5) * 16), p: r() * 6.28, a: 0.3 + r(),
  }));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin((w.kx * x + w.ky * y) * (2 * Math.PI / S) + w.p) / (1 + Math.hypot(w.kx, w.ky) * 0.15);
    h[y * S + x] = v;
  }
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x - 1 + S) % S)];
    const dy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x];
    const n = new THREE.Vector3(-dx * 0.6, -dy * 0.6, 1).normalize();
    const i = (y * S + x) * 4;
    data[i] = (n.x * 0.5 + 0.5) * 255;
    data[i + 1] = (n.y * 0.5 + 0.5) * 255;
    data[i + 2] = (n.z * 0.5 + 0.5) * 255;
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** Big text label sprite (room names in dollhouse view). */
export function labelSprite(title, sub) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.fillStyle = 'rgba(15,20,24,0.78)';
  const w = 460, h = sub ? 120 : 84;
  roundRect(g, (512 - w) / 2, (160 - h) / 2, w, h, 24);
  g.fill();
  g.fillStyle = '#f4efe6';
  g.font = '600 44px Inter, sans-serif';
  g.fillText(title, 256, sub ? 74 : 94);
  if (sub) {
    g.fillStyle = '#d9b77a';
    g.font = '500 30px Inter, sans-serif';
    g.fillText(sub, 256, 116);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
  const s = new THREE.Sprite(m);
  s.scale.set(2.4, 0.75, 1);
  s.renderOrder = 10;
  return s;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
