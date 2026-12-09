// Saved furniture setups ("configs"): numbered per apartment, stored in this browser,
// and shareable as a compact code / link that works on any device.

const key = (aptId) => `condowalk:${aptId}:configs`;

export function listConfigs(aptId) {
  try {
    return JSON.parse(localStorage.getItem(key(aptId)) ?? '[]');
  } catch {
    return [];
  }
}

function store(aptId, list) {
  try {
    localStorage.setItem(key(aptId), JSON.stringify(list));
  } catch { /* private mode etc. — codes still work */ }
}

/** Save (or update when cfg.num exists). Returns the config number. */
export function saveConfig(aptId, cfg) {
  const list = listConfigs(aptId);
  let num = cfg.num;
  const idx = num ? list.findIndex((c) => c.num === num) : -1;
  if (idx < 0) num = list.reduce((m, c) => Math.max(m, c.num), 0) + 1;
  const entry = { num, name: cfg.name || `Config #${num}`, theme: cfg.theme, furniture: cfg.furniture, updated: Date.now() };
  if (idx >= 0) list[idx] = entry; else list.push(entry);
  store(aptId, list);
  return num;
}

export function deleteConfig(aptId, num) {
  store(aptId, listConfigs(aptId).filter((c) => c.num !== num));
}

// ---------- codes ----------
const round = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
function slim(furniture) {
  return furniture.map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'note').map(([k, v]) => [k, round(v)])));
}
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** Furniture + style → short shareable code ("C1-…" compressed, "C0-…" fallback). */
export async function encodeConfig({ furniture, theme, name }) {
  const json = JSON.stringify({ n: name, t: theme, f: slim(furniture) });
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream !== 'undefined') {
    return 'C1-' + b64u(await pipe(bytes, new CompressionStream('deflate-raw')));
  }
  return 'C0-' + b64u(bytes);
}

export async function decodeConfig(code) {
  const c = code.trim();
  const body = c.slice(3);
  let bytes = unb64u(body);
  if (c.startsWith('C1-')) bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (!c.startsWith('C0-')) throw new Error('Code invalide');
  const o = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(o.f)) throw new Error('Code invalide');
  return { name: o.n, theme: o.t, furniture: o.f };
}
