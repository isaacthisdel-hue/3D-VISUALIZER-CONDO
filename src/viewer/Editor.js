import * as THREE from 'three';
import { FT, DEFAULTS, NO_COLLIDE, specDims } from './furniture.js';
import { THEMES, getMaterials } from './materials.js';
import { saveConfig, encodeConfig, decodeConfig } from './layouts.js';

// Secret SketchUp-style furniture editor.
// Open with Shift+E, a long press on the apartment title, or ?edit in the URL.

const LIB = [
  ['Salon', [
    ['sofa', 'Sofa'], ['sofa', 'Sofa 3 places', { w: 8.4, d: 3.1 }], ['armchair', 'Fauteuil'], ['coffeeTable', 'Table basse'],
    ['sideTable', "Table d'appoint"], ['mediaConsole', 'Meuble TV'], ['tv', 'Télé murale', { w: 4.5 }], ['bookshelf', 'Bibliothèque'],
    ['rug', 'Tapis'], ['floorLamp', 'Lampe sur pied'], ['plant', 'Plante'], ['art', 'Cadre', { w: 3, h: 2, z: 1.55, seed: 7 }],
  ]],
  ['Repas', [['diningTable', 'Table à manger', { seats: 6 }], ['diningTable', 'Table ronde 4', { w: 3.5, d: 3.5, seats: 4 }], ['barStool', 'Tabouret']]],
  ['Chambre', [
    ['bed', 'Lit simple', { size: 'single', w: 3.25, d: 6.6 }], ['bed', 'Lit double', { size: 'double', w: 4.5, d: 6.3 }],
    ['bed', 'Lit queen', { size: 'queen', w: 5, d: 6.9 }], ['bed', 'Lit king', { size: 'king', w: 6.5, d: 6.9 }],
    ['nightstand', 'Table de chevet'], ['dresser', 'Commode'], ['wardrobe', 'Armoire'],
  ]],
  ['Bureau', [
    ['desk', 'Bureau simple', { w: 4, d: 2, monitors: 1 }], ['desk', 'Setup 7 pi (3 écrans)', { w: 7, d: 2.5, monitors: 3, pc: true, led: true }],
    ['officeChair', 'Chaise de bureau'], ['gamingChair', 'Chaise gamer'],
  ]],
  ['Extérieur', [['loungeChair', 'Chaise longue'], ['outdoorTable', 'Table extérieure']]],
];
const NAMES = Object.fromEntries(LIB.flatMap(([, items]) => items.map(([t, l]) => [t, l])));
const BED_SIZES = { single: [3.25, 6.6], double: [4.5, 6.3], queen: [5, 6.9], king: [6.5, 6.9] };
const OPTS = {
  bed: [['size', 'Taille', 'select', Object.keys(BED_SIZES)]],
  diningTable: [['seats', 'Places', 'number', 0, 12, 1]],
  desk: [['monitors', 'Écrans', 'number', 1, 3, 1], ['pc', 'Tour PC', 'bool'], ['led', 'LED', 'bool']],
  dresser: [['low', 'Basse', 'bool']],
  coffeeTable: [['h', 'Hauteur (pi)', 'number', 0.8, 2.5, 0.1]],
  art: [['h', 'Hauteur (pi)', 'number', 0.5, 5, 0.1], ['z', 'Centre (m)', 'number', 0.6, 2.3, 0.05], ['seed', 'Motif', 'number', 1, 40, 1]],
};

export const fmtFt = (ft) => {
  const sign = ft < 0 ? '-' : '';
  let a = Math.abs(ft), f = Math.floor(a), i = Math.round((a - f) * 12);
  if (i === 12) { f += 1; i = 0; }
  return `${sign}${f}'-${i}"`;
};
const cm = (ft) => `${Math.round(ft * 30.48)} cm`;
const clone = (o) => JSON.parse(JSON.stringify(o));

export class Editor {
  constructor(viewer) {
    this.v = viewer;
    this.active = false;
    this.sel = -1;
    this.snap = true;
    this.tool = 'select';
    this.undoStack = [];
    this.redoStack = [];
    this.group = new THREE.Group();
    viewer.scene.add(this.group);
    this.measurePts = [];
    this.cut = false;
    this.buildUI();
  }

  // ------------------------------------------------------------ lifecycle
  toggle(on = !this.active) {
    const v = this.v;
    if (on === this.active) return;
    this.active = on;
    v.el.classList.toggle('editing', on);
    this.ui.root.style.display = on ? '' : 'none';
    if (on) {
      if (!v.furnished || v.layout.source === 'empty') v.chooseLayout({ source: 'original' });
      if (v.sunOpen) v.toggleTimelapse(false);
      v.setMode('doll');
      v.apt.groups.labels.visible = false;
      this.grid = this.makeGrid();
      this.group.add(this.grid);
      this.bind();
      this.renderLib();
      this.renderProps();
      v.toast('Éditeur ouvert · Shift+E pour fermer');
    } else {
      this.select(-1);
      this.clearMeasure();
      this.setCut(false);
      this.group.clear();
      this.unbind();
      v.setMode('doll');
    }
  }

  makeGrid() {
    const xs = this.v.data.outline.map((p) => p[0]), ys = this.v.data.outline.map((p) => p[1]);
    const size = Math.ceil(Math.max(Math.max(...xs), Math.max(...ys)) + 4);
    const g = new THREE.GridHelper(size * FT, size, '#c9a46a', '#c9a46a');
    g.material.transparent = true;
    g.material.opacity = 0.18;
    g.material.depthWrite = false;
    g.position.set((size / 2 - 2) * FT, 0.012, (size / 2 - 2) * FT);
    g.renderOrder = 1;
    return g;
  }

  // ------------------------------------------------------------ UI
  buildUI() {
    const root = document.createElement('div');
    root.className = 'editor';
    root.style.display = 'none';
    root.innerHTML = `
      <div class="ed-bar panel">
        <span class="ed-title">✏️ Éditeur</span>
        <button data-e="undo" title="Ctrl+Z">↶</button><button data-e="redo" title="Ctrl+Shift+Z">↷</button>
        <button data-e="snap" class="on" title="Grille 3 po (G)">Grille</button>
        <button data-e="top" title="Vue du dessus (V)">Dessus</button>
        <button data-e="cut" title="Couper les murs (C)">Murs bas</button>
        <button data-e="measure" title="Ruban à mesurer (Q)">📏 Mesurer</button>
        <button data-e="walk" title="Tester en marchant">🚶 Tester</button>
        <button data-e="close" title="Fermer (Shift+E)">✕</button>
      </div>
      <div class="ed-lib panel"></div>
      <div class="ed-props panel"></div>
      <div class="ed-help">Clic = choisir · glisser = déplacer · <kbd>R</kbd> pivoter 15° (<kbd>Shift</kbd> 90°) · <kbd>Ctrl+D</kbd> dupliquer · <kbd>Suppr</kbd> effacer · flèches = 1" (<kbd>Shift</kbd> 1 pi) · clic droit + glisser = déplacer la vue</div>`;
    this.v.el.appendChild(root);
    const q = (s) => root.querySelector(s);
    this.ui = { root, lib: q('.ed-lib'), props: q('.ed-props'), snap: q('[data-e=snap]'), cutBtn: q('[data-e=cut]'), measure: q('[data-e=measure]') };
    q('[data-e=undo]').onclick = () => this.undo();
    q('[data-e=redo]').onclick = () => this.redo();
    q('[data-e=snap]').onclick = () => this.toggleSnap();
    q('[data-e=top]').onclick = () => this.topView();
    q('[data-e=cut]').onclick = () => this.setCut(!this.cut);
    q('[data-e=measure]').onclick = () => this.setTool(this.tool === 'measure' ? 'select' : 'measure');
    q('[data-e=walk]').onclick = () => this.testWalk();
    q('[data-e=close]').onclick = () => this.toggle(false);
    root.addEventListener('keydown', (e) => e.stopPropagation());
  }

  renderLib() {
    this.ui.lib.innerHTML = `<div class="ed-h">Ajouter</div>` + LIB.map(([cat, items], ci) => `
      <div class="ed-cat">${cat}</div>
      <div class="ed-items">${items.map((it, ii) => `<button data-add="${ci}:${ii}">${it[1]}</button>`).join('')}</div>`).join('');
    this.ui.lib.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => {
      const [ci, ii] = b.dataset.add.split(':').map(Number);
      const [type, , preset] = LIB[ci][1][ii];
      this.addItem(type, preset);
    }));
  }

  renderProps() {
    const v = this.v;
    const s = v.furniture[this.sel];
    const lay = v.layout;
    let html = '';
    if (s) {
      const { W, D } = specDims(s);
      const wf = W / FT, df = D / FT;
      html += `
        <div class="ed-h">${NAMES[s.type] ?? s.type} <span class="ed-idx">#${this.sel + 1}</span></div>
        <div class="ed-dims">${fmtFt(wf)} × ${fmtFt(df)} · ${cm(wf)} × ${cm(df)}</div>
        <div class="ed-warn" hidden>⚠ Touche un mur ou un autre meuble</div>
        <div class="ed-grid">
          ${this.num('x', 'X (pi)', s.x, 0.25)}${this.num('y', 'Y (pi)', s.y, 0.25)}
          ${this.num('w', 'Largeur (pi)', +(wf.toFixed(2)), 0.25, 0.3)}${this.num('d', 'Profondeur (pi)', +(df.toFixed(2)), 0.25, 0.1)}
          ${this.num('rot', 'Rotation (°)', s.rot ?? 0, 15)}
          <label>Couleur<span class="ed-color"><input type="color" data-k="color" value="${s.color ?? '#b9b2a6'}"><button data-e="nocolor" title="Couleur du style">↺</button></span></label>
          ${(OPTS[s.type] ?? []).map(([k, label, kind, a, b, st]) => {
            if (kind === 'bool') return `<label class="ed-bool"><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}> ${label}</label>`;
            if (kind === 'select') return `<label>${label}<select data-k="${k}">${a.map((o) => `<option ${s[k] === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
            return this.num(k, label, s[k] ?? '', st, a, b);
          }).join('')}
        </div>
        <div class="ed-row">
          <button data-e="rot90">⟳ 90°</button><button data-e="dup">Dupliquer</button><button data-e="del" class="danger">Supprimer</button>
        </div>
        <details class="ed-json"><summary>&lt;/&gt; Programmer ce meuble (JSON)</summary>
          <textarea spellcheck="false" data-e="itemjson">${JSON.stringify(s, null, 1)}</textarea>
          <button data-e="applyitem">Appliquer</button>
        </details>`;
    } else {
      html += `<div class="ed-h">Rien de choisi</div><p class="ed-muted">Clique un meuble pour le modifier, ou ajoute-en un à gauche. Les meubles de cuisine et de salle de bain sont fixes.</p>`;
    }
    const themeOpts = Object.entries(THEMES).map(([k, t]) => `<option value="${k}" ${lay.theme === k ? 'selected' : ''}>${t.label}</option>`).join('');
    html += `
      <div class="ed-sep"></div>
      <div class="ed-h">Configuration ${lay.source === 'config' ? `<span class="ed-idx">#${lay.num}</span>` : ''}</div>
      <label class="ed-full">Nom<input data-e="cfgname" value="${(lay.name ?? '').replace(/"/g, '&quot;')}" placeholder="ex. Setup gaming"></label>
      <label class="ed-full">Style<select data-e="theme">${themeOpts}</select></label>
      <div class="ed-row">
        <button data-e="save" class="primary">💾 ${lay.source === 'config' ? `Enregistrer #${lay.num}` : 'Enregistrer'}</button>
        <button data-e="saveas">+ Nouvelle config</button>
      </div>
      <div class="ed-row"><button data-e="link">🔗 Copier le lien</button><button data-e="reset">Plan d'origine</button></div>
      <div class="ed-code" hidden><textarea readonly data-e="code"></textarea></div>
      <details class="ed-json"><summary>&lt;/&gt; Programmer toute la config (JSON)</summary>
        <textarea spellcheck="false" data-e="alljson"></textarea>
        <button data-e="applyall">Appliquer</button>
      </details>
      <div class="ed-muted ed-small">${v.furniture.length} meubles · ${this.dirty ? 'modifications non enregistrées' : 'à jour'}</div>`;
    this.ui.props.innerHTML = html;
    this.wireProps();
    this.checkOverlap();
  }

  num(k, label, val, step, min = '', max = '') {
    return `<label>${label}<input type="number" data-k="${k}" value="${val}" step="${step}" ${min !== '' ? `min="${min}"` : ''} ${max !== '' ? `max="${max}"` : ''}></label>`;
  }

  wireProps() {
    const P = this.ui.props;
    const q = (s) => P.querySelector(s);
    P.querySelectorAll('[data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      const live = ['x', 'y', 'rot'].includes(k);
      inp.addEventListener(live ? 'input' : 'change', () => {
        const s = this.v.furniture[this.sel];
        if (!s) return;
        if (!live || !this._liveSnap) { this.snapshot(); this._liveSnap = live; }
        let val = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? parseFloat(inp.value) : inp.value;
        if (inp.type === 'number' && Number.isNaN(val)) return;
        s[k] = val;
        if (k === 'size' && BED_SIZES[val]) [s.w, s.d] = BED_SIZES[val];
        if (live) this.placeSelected();
        else { this.v.rebuildItem(this.sel); this.select(this.sel, true); this.renderProps(); }
        this.markDirty();
      });
      if (live) inp.addEventListener('change', () => { this._liveSnap = false; this.renderProps(); });
    });
    q('[data-e=nocolor]')?.addEventListener('click', () => { const s = this.v.furniture[this.sel]; this.snapshot(); delete s.color; this.v.rebuildItem(this.sel); this.select(this.sel, true); this.renderProps(); this.markDirty(); });
    q('[data-e=rot90]')?.addEventListener('click', () => this.rotate(90));
    q('[data-e=dup]')?.addEventListener('click', () => this.duplicate());
    q('[data-e=del]')?.addEventListener('click', () => this.remove());
    q('[data-e=applyitem]')?.addEventListener('click', () => {
      try {
        const o = JSON.parse(q('[data-e=itemjson]').value);
        if (!o.type) throw new Error('il manque "type"');
        this.snapshot();
        this.v.furniture[this.sel] = o;
        this.v.rebuildItem(this.sel);
        this.select(this.sel, true);
        this.renderProps();
        this.markDirty();
      } catch (e) { this.v.toast('JSON invalide : ' + e.message); }
    });
    const all = q('[data-e=alljson]');
    P.querySelector('details.ed-json:last-of-type')?.addEventListener('toggle', (e) => { if (e.target.open) all.value = JSON.stringify(this.v.furniture, null, 1); });
    q('[data-e=applyall]').onclick = () => {
      try {
        const arr = JSON.parse(all.value);
        if (!Array.isArray(arr)) throw new Error('il faut une liste [ … ]');
        this.snapshot();
        this.v.setFurniture(arr);
        this.select(-1);
        this.markDirty();
      } catch (e) { this.v.toast('JSON invalide : ' + e.message); }
    };
    q('[data-e=cfgname]').oninput = (e) => { this.v.layout.name = e.target.value; this.markDirty(false); };
    q('[data-e=theme]').onchange = (e) => { this.v.setTheme(e.target.value); this.markDirty(); };
    q('[data-e=save]').onclick = () => this.save(false);
    q('[data-e=saveas]').onclick = () => this.save(true);
    q('[data-e=link]').onclick = () => this.copyLink();
    q('[data-e=reset]').onclick = () => { this.snapshot(); this.v.chooseLayout({ source: 'original' }); this.select(-1); this.markDirty(); };
  }

  markDirty(render = true) {
    this.dirty = true;
    if (render) this.renderProps();
  }

  // ------------------------------------------------------------ configs
  save(asNew) {
    const v = this.v, lay = v.layout;
    const num = saveConfig(v.data.id, {
      num: asNew || lay.source !== 'config' ? undefined : lay.num,
      name: lay.name, theme: lay.theme, furniture: clone(v.furniture),
    });
    v.layout = { ...lay, source: 'config', num, name: lay.name || `Config #${num}` };
    this.dirty = false;
    v.renderFurnMenu();
    this.renderProps();
    v.toast(`Config #${num} enregistrée`);
  }

  async copyLink() {
    const v = this.v;
    const code = await encodeConfig({ furniture: v.furniture, theme: v.layout.theme, name: v.layout.name });
    const url = `${location.origin}${location.pathname}#/apt/${v.data.id}?config=${code}`;
    const box = this.ui.props.querySelector('.ed-code');
    box.hidden = false;
    box.querySelector('textarea').value = url;
    try { await navigator.clipboard.writeText(url); v.toast('Lien copié : il ouvre exactement cette config'); }
    catch { box.querySelector('textarea').select(); v.toast('Copie le lien dans la boîte'); }
  }

  // ------------------------------------------------------------ editing ops
  snapshot() {
    this.undoStack.push(JSON.stringify(this.v.furniture));
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack.length = 0;
  }
  restore(json) {
    this.v.setFurniture(JSON.parse(json));
    this.select(Math.min(this.sel, this.v.furniture.length - 1));
    this.markDirty();
  }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(JSON.stringify(this.v.furniture)); this.restore(this.undoStack.pop()); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(JSON.stringify(this.v.furniture)); this.restore(this.redoStack.pop()); }

  addItem(type, preset = {}) {
    const v = this.v;
    const p = this.floorAt(new THREE.Vector2(0, 0)) ?? new THREE.Vector3(10 * FT, 0, 15 * FT);
    const def = DEFAULTS[type] ?? { w: 2, d: 2 };
    const spec = { type, x: this.snapV(p.x / FT), y: this.snapV(p.z / FT), w: def.w, d: def.d, rot: 0, ...preset };
    this.snapshot();
    v.furniture.push(spec);
    v.setFurniture(v.furniture);
    this.select(v.furniture.length - 1);
    this.markDirty();
  }
  duplicate() {
    const s = this.v.furniture[this.sel];
    if (!s) return;
    this.snapshot();
    const c = { ...clone(s), x: s.x + 1, y: s.y + 1 };
    this.v.furniture.push(c);
    this.v.setFurniture(this.v.furniture);
    this.select(this.v.furniture.length - 1);
    this.markDirty();
  }
  remove() {
    if (this.sel < 0) return;
    this.snapshot();
    this.v.furniture.splice(this.sel, 1);
    this.v.setFurniture(this.v.furniture);
    this.select(-1);
    this.markDirty();
  }
  rotate(deg) {
    const s = this.v.furniture[this.sel];
    if (!s) return;
    this.snapshot();
    s.rot = (((s.rot ?? 0) + deg) % 360 + 360) % 360;
    this.placeSelected();
    this.markDirty();
  }
  nudge(dx, dy) {
    const s = this.v.furniture[this.sel];
    if (!s) return;
    if (!this._nudging) { this.snapshot(); this._nudging = true; clearTimeout(this._nt); }
    this._nt = setTimeout(() => (this._nudging = false), 600);
    s.x = +(s.x + dx).toFixed(3);
    s.y = +(s.y + dy).toFixed(3);
    this.placeSelected();
    this.markDirty();
  }

  /** Move/rotate the selected object from its spec (no rebuild). */
  placeSelected() {
    const s = this.v.furniture[this.sel];
    const o = this.v.itemObject(this.sel);
    if (!s || !o) return;
    o.position.set(s.x * FT, 0, s.y * FT);
    o.rotation.y = -THREE.MathUtils.degToRad(s.rot ?? 0);
    this.v.invalidateColliders();
    this.updateOutline();
    this.checkOverlap();
    const P = this.ui.props;
    for (const k of ['x', 'y', 'rot']) {
      const inp = P.querySelector(`[data-k=${k}]`);
      if (inp && document.activeElement !== inp) inp.value = +(s[k] ?? 0).toFixed(2);
    }
  }

  select(i, keepProps = false) {
    this.sel = i;
    if (this.outline) { this.group.remove(this.outline); this.outline = null; }
    if (this.dimLabel) { this.group.remove(this.dimLabel); this.dimLabel = null; }
    const o = this.v.itemObject(i);
    if (o) {
      // local bounding box (ignoring the item's own rotation)
      const saved = [o.position.clone(), o.rotation.y];
      o.position.set(0, 0, 0); o.rotation.y = 0; o.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(o);
      o.position.copy(saved[0]); o.rotation.y = saved[1]; o.updateMatrixWorld(true);
      const size = b.getSize(new THREE.Vector3());
      const ctr = b.getCenter(new THREE.Vector3());
      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x + 0.04, size.y + 0.02, size.z + 0.04));
      geo.translate(ctr.x, ctr.y, ctr.z);
      this.outline = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#f2b84b', depthTest: false, transparent: true }));
      this.outline.renderOrder = 20;
      this.outlineH = size.y;
      this.group.add(this.outline);
      this.dimLabel = textSprite('');
      this.group.add(this.dimLabel);
      this.updateOutline();
    }
    if (!keepProps) this.renderProps();
  }

  updateOutline() {
    const s = this.v.furniture[this.sel];
    if (!s || !this.outline) return;
    this.outline.position.set(s.x * FT, 0, s.y * FT);
    this.outline.rotation.y = -THREE.MathUtils.degToRad(s.rot ?? 0);
    const { W, D } = specDims(s);
    drawText(this.dimLabel, `${fmtFt(W / FT)} × ${fmtFt(D / FT)}`);
    this.dimLabel.position.set(s.x * FT, (this.outlineH ?? 1) + 0.45, s.y * FT);
  }

  /** Overlap check against walls, fixtures and other furniture (2-D, oriented boxes). */
  checkOverlap() {
    const s = this.v.furniture[this.sel];
    const warn = this.ui.props.querySelector('.ed-warn');
    if (!s || NO_COLLIDE.has(s.type)) { if (warn) warn.hidden = true; this.outline?.material.color.set('#f2b84b'); return; }
    const { W, D } = specDims(s);
    const a = -THREE.MathUtils.degToRad(s.rot ?? 0);
    const me = { cx: s.x * FT, cz: s.y * FT, hx: W * 0.47, hz: D * 0.47, c: Math.cos(a), s: Math.sin(a) };
    const v = this.v, apt = v.apt;
    const others = [...apt.colliders, ...apt.furnColliders.fixtures, ...apt.towerColliders,
      ...v.furniture.map((f, i) => (i === this.sel || NO_COLLIDE.has(f.type) ? null : v.colliderFor(f))).filter(Boolean)];
    const hit = others.some((o) => obbOverlap(me, o));
    if (warn) warn.hidden = !hit;
    this.outline?.material.color.set(hit ? '#e0533d' : '#f2b84b');
  }

  // ------------------------------------------------------------ view tools
  toggleSnap() { this.snap = !this.snap; this.ui.snap.classList.toggle('on', this.snap); }
  snapV(v) { return this.snap ? Math.round(v * 4) / 4 : +v.toFixed(3); }

  topView() {
    const v = this.v;
    const t = v.orbit.target;
    v.camera.position.set(t.x, 22, t.z + 0.01);
    v.orbit.update();
  }

  setCut(on) {
    this.cut = on;
    this.ui.cutBtn.classList.toggle('on', on);
    const plane = on ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.15)] : null;
    const M = getMaterials();
    const mats = new Set([M.wall, M.frame, M.glass, M.door, M.doorEntry, M.handle, M.railGlass]);
    mats.forEach((m) => { m.clippingPlanes = plane; m.needsUpdate = true; });
  }

  setTool(t) {
    this.tool = t;
    this.ui.measure.classList.toggle('on', t === 'measure');
    if (t !== 'measure') this.clearMeasure();
    this.v.toast(t === 'measure' ? 'Mesurer : clique deux points au sol' : 'Mode sélection');
  }
  clearMeasure() {
    this.measurePts = [];
    if (this.mGroup) { this.group.remove(this.mGroup); this.mGroup = null; }
  }
  addMeasurePoint(p) {
    if (this.measurePts.length >= 2) this.clearMeasure();
    this.measurePts.push(p.clone().setY(0.04));
    if (!this.mGroup) { this.mGroup = new THREE.Group(); this.group.add(this.mGroup); }
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: '#e0533d', depthTest: false }));
    dot.position.copy(this.measurePts.at(-1));
    dot.renderOrder = 21;
    this.mGroup.add(dot);
    if (this.measurePts.length === 2) {
      const [a, b] = this.measurePts;
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: '#e0533d', depthTest: false }));
      line.renderOrder = 21;
      this.mGroup.add(line);
      const dFt = a.distanceTo(b) / FT;
      const lab = textSprite(`${fmtFt(dFt)} · ${(dFt * 0.3048).toFixed(2)} m`);
      lab.position.copy(a).lerp(b, 0.5).setY(0.5);
      this.mGroup.add(lab);
    }
  }

  testWalk() {
    const v = this.v;
    const t = v.orbit.target;
    this.toggle(false);
    v.teleport(t.x, t.z);
    v.setMode('walk');
    if (v.touch) v.player.enabled = true;
    v.toast('Shift+E pour revenir à l\'éditeur');
  }

  // ------------------------------------------------------------ input
  floorAt(ndc) {
    const v = this.v;
    v.camera.updateMatrixWorld();
    const r = new THREE.Raycaster();
    r.setFromCamera(ndc, v.camera);
    const p = new THREE.Vector3();
    return r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null;
  }

  pickItem(ndc) {
    const v = this.v;
    v.camera.updateMatrixWorld();
    const r = new THREE.Raycaster();
    r.setFromCamera(ndc, v.camera);
    const hits = r.intersectObjects(v.apt.groups.furniture.children, true).filter((h) => h.object.isMesh && !h.object.userData.mirror);
    for (const h of hits) {
      let o = h.object;
      while (o && o.parent !== v.apt.groups.furniture) o = o.parent;
      if (o && this.cut && h.point.y > 1.2) continue;
      if (o) return o.userData.index;
    }
    return -1;
  }

  bind() {
    const c = this.v.renderer.domElement;
    this._down = (e) => {
      if (e.button !== 0) return;
      const ndc = this.v.ndc(e);
      if (this.tool === 'measure') { const p = this.floorAt(ndc); if (p) this.addMeasurePoint(p); e.stopPropagation(); return; }
      const i = this.pickItem(ndc);
      if (i < 0) { this._maybeDeselect = { x: e.clientX, y: e.clientY }; return; }
      e.stopPropagation();
      this.v.orbit.enabled = false;
      if (i !== this.sel) this.select(i);
      const s = this.v.furniture[i];
      const p = this.floorAt(ndc);
      this.drag = { off: p ? new THREE.Vector2(s.x - p.x / FT, s.y - p.z / FT) : new THREE.Vector2(), moved: false, id: e.pointerId };
      c.setPointerCapture(e.pointerId);
    };
    this._move = (e) => {
      if (!this.drag) return;
      const p = this.floorAt(this.v.ndc(e));
      if (!p) return;
      const s = this.v.furniture[this.sel];
      const nx = this.snapV(p.x / FT + this.drag.off.x), ny = this.snapV(p.z / FT + this.drag.off.y);
      if (nx === s.x && ny === s.y) return;
      if (!this.drag.moved) { this.snapshot(); this.drag.moved = true; }
      s.x = nx; s.y = ny;
      this.placeSelected();
    };
    this._up = (e) => {
      if (this.drag) {
        if (this.drag.moved) this.markDirty();
        this.drag = null;
        this.v.orbit.enabled = true;
        try { c.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      } else if (this._maybeDeselect && Math.hypot(e.clientX - this._maybeDeselect.x, e.clientY - this._maybeDeselect.y) < 5) {
        this.select(-1);
      }
      this._maybeDeselect = null;
    };
    this._key = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const step = e.shiftKey ? 1 : 1 / 12;
      let used = true;
      if (ctrl && e.code === 'KeyZ') e.shiftKey ? this.redo() : this.undo();
      else if (ctrl && e.code === 'KeyY') this.redo();
      else if (ctrl && e.code === 'KeyD') this.duplicate();
      else if (e.code === 'Delete' || e.code === 'Backspace') this.remove();
      else if (e.code === 'KeyR') this.rotate(e.shiftKey ? 90 : 15);
      else if (e.code === 'ArrowLeft') this.nudge(-step, 0);
      else if (e.code === 'ArrowRight') this.nudge(step, 0);
      else if (e.code === 'ArrowUp') this.nudge(0, -step);
      else if (e.code === 'ArrowDown') this.nudge(0, step);
      else if (e.code === 'KeyG') this.toggleSnap();
      else if (e.code === 'KeyV') this.topView();
      else if (e.code === 'KeyC' && !ctrl) this.setCut(!this.cut);
      else if (e.code === 'KeyQ') this.setTool(this.tool === 'measure' ? 'select' : 'measure');
      else if (e.code === 'Escape') { this.tool !== 'select' ? this.setTool('select') : this.select(-1); }
      else used = false;
      if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    c.addEventListener('pointerdown', this._down, { capture: true });
    c.addEventListener('pointermove', this._move);
    c.addEventListener('pointerup', this._up);
    addEventListener('keydown', this._key, { capture: true });
  }

  unbind() {
    const c = this.v.renderer.domElement;
    c.removeEventListener('pointerdown', this._down, { capture: true });
    c.removeEventListener('pointermove', this._move);
    c.removeEventListener('pointerup', this._up);
    removeEventListener('keydown', this._key, { capture: true });
  }

  dispose() {
    if (this.active) this.toggle(false);
    this.ui.root.remove();
  }
}

// ---------- helpers ----------
function corners(b) {
  const out = [];
  for (const [x, z] of [[-b.hx, -b.hz], [b.hx, -b.hz], [b.hx, b.hz], [-b.hx, b.hz]]) out.push([b.cx + x * b.c + z * b.s, b.cz - x * b.s + z * b.c]);
  return out;
}
/** Separating-axis test for two oriented rectangles (three.js rotation.y convention). */
export function obbOverlap(a, b) {
  const ca = corners(a), cb = corners(b);
  const axes = [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]];
  for (const [ax, az] of axes) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of ca) { const p = x * ax + z * az; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
    for (const [x, z] of cb) { const p = x * ax + z * az; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
    if (a1 <= b0 + 1e-4 || b1 <= a0 + 1e-4) return false;
  }
  return true;
}

function textSprite(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.renderOrder = 22;
  s.scale.set(2.2, 0.41, 1);
  drawText(s, text);
  return s;
}
function drawText(sprite, text) {
  const tex = sprite.material.map;
  const c = tex.image;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  if (text) {
    g.font = '600 40px Inter, sans-serif';
    const w = Math.min(c.width - 8, g.measureText(text).width + 40);
    g.fillStyle = 'rgba(15,20,24,0.85)';
    g.beginPath();
    g.roundRect((c.width - w) / 2, 14, w, 68, 34);
    g.fill();
    g.fillStyle = '#f4efe6';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, 49);
  }
  tex.needsUpdate = true;
}
