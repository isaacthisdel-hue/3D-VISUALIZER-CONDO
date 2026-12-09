// Home page: lists every apartment in public/apartments/index.json
export async function renderPicker(root) {
  const index = await fetch('/apartments/index.json').then((r) => r.json());
  const apts = await Promise.all(
    index.map((e) => fetch(`/apartments/${e.file}`).then((r) => r.json()).catch(() => null))
  );

  const el = document.createElement('div');
  el.className = 'picker';
  el.innerHTML = `
    <header>
      <div class="eyebrow">Visite virtuelle · Virtual walkthrough</div>
      <h1>Choisis un appartement.<br/>Walk through it.</h1>
      <p class="lead">Each floor plan rebuilt to scale in 3D. Walk at eye height, open the doors, switch the furniture on or off, and check the view from the windows.</p>
    </header>
    <div class="grid"></div>`;
  const grid = el.querySelector('.grid');

  apts.filter(Boolean).forEach((a) => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="thumb">${planSVG(a)}</div>
      <div class="body">
        <h2>${a.name}</h2>
        <div class="sub">${a.building ?? ''}${a.city ? ' · ' + a.city : ''}</div>
        <div class="chips">
          ${a.bedrooms != null ? `<span class="chip">${a.bedrooms} ch.</span>` : ''}
          ${a.bathrooms != null ? `<span class="chip">${a.bathrooms} s.d.b.</span>` : ''}
          ${a.areaSqft ? `<span class="chip">${a.areaSqft} pi²</span>` : ''}
          ${a.balconySqft ? `<span class="chip">Balcon ${a.balconySqft} pi²</span>` : ''}
          ${a.site?.floor ? `<span class="chip">Étage ${a.site.floor}</span>` : ''}
        </div>
        <button class="btn">Entrer · Walk in →</button>
      </div>`;
    card.querySelector('.btn').onclick = () => (location.hash = `#/apt/${a.id}`);
    card.querySelector('.thumb').onclick = () => (location.hash = `#/apt/${a.id}`);
    grid.appendChild(card);
  });

  const add = document.createElement('div');
  add.className = 'card add';
  add.innerHTML = `<div><strong style="color:#e9d8b4">+ Ajouter un appartement</strong><br/>Drop a new JSON file in <code>public/apartments/</code> and list it in <code>index.json</code>.</div>`;
  grid.appendChild(add);

  root.appendChild(el);
}

// Tiny top-down SVG of the plan, drawn straight from the data
function planSVG(a) {
  const xs = a.outline.map((p) => p[0]);
  const ys = a.outline.map((p) => p[1]);
  const minX = Math.min(...xs, 0), minY = Math.min(...ys, 0);
  const maxX = Math.max(...xs, a.balcony ? a.balcony.rect[2] : 0);
  const maxY = Math.max(...ys);
  const pad = 1.5;
  const vb = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
  const rects = [];
  for (const w of a.walls) {
    const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6;
    const segs = solidSegments(w, horiz);
    for (const [s0, s1] of segs) {
      if (horiz) rects.push(`<rect x="${s0}" y="${w.a[1] - w.t / 2}" width="${s1 - s0}" height="${w.t}"/>`);
      else rects.push(`<rect x="${w.a[0] - w.t / 2}" y="${s0}" width="${w.t}" height="${s1 - s0}"/>`);
    }
  }
  for (const c of a.columns ?? []) rects.push(`<rect x="${c[0]}" y="${c[1]}" width="${c[2] - c[0]}" height="${c[3] - c[1]}"/>`);
  const poly = a.outline.map((p) => p.join(',')).join(' ');
  const bal = a.balcony ? `<rect x="${a.balcony.rect[0]}" y="${a.balcony.rect[1]}" width="${a.balcony.rect[2] - a.balcony.rect[0]}" height="${a.balcony.rect[3] - a.balcony.rect[1]}" fill="#e3dccd"/>` : '';
  return `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">
    <polygon points="${poly}" fill="#ffffff"/>${bal}
    <g fill="#1b2328">${rects.join('')}</g></svg>`;
}

function solidSegments(w, horiz) {
  const s0 = horiz ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]);
  const s1 = horiz ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
  const ops = (w.openings ?? []).slice().sort((p, q) => p.from - q.from);
  const out = [];
  let cur = s0;
  for (const o of ops) {
    if (o.from > cur) out.push([cur, o.from]);
    cur = Math.max(cur, o.to);
  }
  if (cur < s1) out.push([cur, s1]);
  return out;
}
