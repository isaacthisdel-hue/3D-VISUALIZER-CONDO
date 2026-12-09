import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildApartment, itemCollider } from './buildApartment.js';
import { Environment } from '../env/Environment.js';
import { Player } from './Player.js';
import { FT, buildItem, specDims } from './furniture.js';
import { THEMES, applyTheme } from './materials.js';
import { listConfigs, deleteConfig, decodeConfig } from './layouts.js';
import { fmtH, cardinal } from '../env/solar.js';
import { createAvatar, updateAvatar } from './Avatar.js';

const SEASONS = [
  { id: 'today', label: "Aujourd'hui" },
  { id: 'summer', label: 'Été' },
  { id: 'winter', label: 'Hiver' },
];
const LAPSE_SECONDS = 60; // a full 24 h in one minute

export class Viewer {
  constructor(container, data) {
    this.data = data;
    this.el = document.createElement('div');
    this.el.className = 'viewer';
    container.appendChild(this.el);

    const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.touch = touch;
    if (touch) this.el.classList.add('touch');
    this.quality = new URLSearchParams(location.search).get('q') ?? (touch ? 'low' : 'high');

    // ---------- renderer / scene ----------
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
    r.shadowMap.enabled = true;
    r.localClippingEnabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.5;
    r.domElement.className = 'three';
    this.el.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 45000);

    this.env = new Environment(this.scene, r, data, { quality: this.quality });
    this.apt = buildApartment(data);
    this.scene.add(this.apt.root);
    this.doors = this.apt.doors;
    this.doorMeshes = this.doors.flatMap((d) => d.leafMeshes);

    // you, visible only in mirrors
    this.avatar = createAvatar();
    this.scene.add(this.avatar);
    this.apt.root.traverse((o) => {
      if (!o.userData.mirror) return;
      const orig = o.onBeforeRender;
      o.onBeforeRender = (...args) => {
        this.avatar.visible = this.mode === 'walk';
        orig.apply(o, args);
        this.avatar.visible = false;
      };
    });

    this.furnished = true;
    this.original = JSON.parse(JSON.stringify(data.furniture ?? []));
    this.furniture = JSON.parse(JSON.stringify(this.original));
    this.layout = { source: 'original', theme: 'scandi', name: '' };
    this.mode = 'walk';
    this.hour = 14;
    this.seasonIdx = 0;
    this.floor = data.site?.floor ?? 10;

    // ---------- player ----------
    this.player = new Player(this.camera, r.domElement, { eye: (data.eyeHeight ?? 5.4) * FT });
    this.player.getColliders = () => this.colliders();
    const sp = data.spawn ?? { x: 10, y: 10 };
    this.player.setPose(sp.x * FT, sp.y * FT, sp.lookAt ? sp.lookAt[0] * FT : undefined, sp.lookAt ? sp.lookAt[1] * FT : undefined);
    this.player.update(0);

    // ---------- dollhouse ----------
    this.orbit = new OrbitControls(this.camera, r.domElement);
    this.orbit.enabled = false;
    this.orbit.enableDamping = true;
    this.orbit.maxPolarAngle = Math.PI * 0.47;
    this.orbit.minDistance = 4;
    this.orbit.maxDistance = 60;

    this.buildHUD();
    this.raycaster = new THREE.Raycaster();
    this.setFurniture(this.furniture);
    this.applyTime();
    this.handleUrl();

    this._resize = () => this.resize();
    addEventListener('resize', this._resize);
    this.resize();

    this.clock = new THREE.Clock();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.frame(Math.min(this.clock.getDelta(), 0.05));
    };
    loop();
  }

  colliders() {
    const a = this.apt;
    const out = a.colliders.concat(a.furnColliders.fixtures, a.towerColliders);
    if (this.furnished) {
      if (!this._furnCol) this._furnCol = this.furniture.map((f) => this.colliderFor(f)).filter(Boolean);
      out.push(...this._furnCol);
    }
    for (const d of this.doors) {
      if (d.blocking) out.push(d.collider);
      else if (d.fixedCollider) out.push(d.fixedCollider);
    }
    return out;
  }

  // ---------------------------------------------------------------- HUD
  buildHUD() {
    const d = this.data;
    const floors = d.tower?.floors ?? 30;
    const [fmin, fmax] = d.site?.floorChoices ?? [2, floors];
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="topbar">
        <div class="panel titlebox">
          <button class="back" title="Appartements">←</button>
          <div><div class="t">${d.name}</div><div class="s">${d.building ?? ''}</div></div>
        </div>
        <div class="panel controls">
          <button data-act="furn" class="on" title="F">Meublé ▾</button>
          <button data-act="doll" title="M">Vue maquette</button>
          <button data-act="sunpanel" title="T">☀ Time-lapse soleil</button>
          <label>Étage <input data-act="floor" type="range" min="${fmin}" max="${fmax}" step="1" value="${this.floor}"><span class="val" data-v="floor"></span></label>
        </div>
      </div>
      <div class="panel sunpanel">
        <div class="seg">${SEASONS.map((x, i) => `<button data-season="${i}" class="${i === 0 ? 'on' : ''}">${x.label}</button>`).join('')}</div>
        <div class="row">
          <button data-act="play" class="play on">❚❚ Pause</button>
          <button data-act="paths" class="on">Trajectoires</button>
          <button data-act="close" title="T">✕</button>
        </div>
        <label class="time"><input data-act="time" type="range" min="0" max="24" step="0.05" value="${this.hour}"><span class="val" data-v="time"></span></label>
        <div class="suninfo"></div>
      </div>
      <div class="panel furnmenu"></div>
      <div class="toast"></div>
      <div class="crosshair"></div>
      <div class="hint"></div>
      <div class="roomtag"></div>
      <div class="panel minimap"><canvas></canvas></div>
      <div class="joy"><div class="knob"></div></div>
      <div class="resume">Clique sur la vue pour marcher · <kbd>Échap</kbd> libère la souris pour les menus</div>
      <div class="overlay">
        <div class="box">
          <h2>${d.name}</h2>
          <p>${d.bedrooms ?? '?'} chambres · ${d.bathrooms ?? '?'} s.d.b. · ${d.areaSqft ?? '?'} pi² · étage ${this.floor}</p>
          <div class="keys desktop">
            <kbd>W A S D</kbd><span>Marcher (Shift = plus vite)</span>
            <kbd>Souris</kbd><span>Regarder</span>
            <kbd>Clic / E</kbd><span>Ouvrir / fermer une porte</span>
            <kbd>F</kbd><span>Meubles on/off</span>
            <kbd>M</kbd><span>Vue maquette (clique pour t'y téléporter)</span>
            <kbd>T</kbd><span>Time-lapse du soleil (24 h en 1 min)</span>
            <kbd>Échap</kbd><span>Pause</span>
          </div>
          <div class="keys mobile">
            <kbd>Joystick</kbd><span>Marcher</span>
            <kbd>Glisser</kbd><span>Regarder</span>
            <kbd>Toucher</kbd><span>Ouvrir / fermer une porte</span>
          </div>
          <button class="btn enter">Entrer</button>
        </div>
      </div>`;
    this.el.appendChild(hud);
    this.hud = hud;
    const $ = (s) => hud.querySelector(s);
    this.ui = {
      hint: $('.hint'), room: $('.roomtag'), overlay: $('.overlay'), cross: $('.crosshair'),
      furn: $('[data-act=furn]'), doll: $('[data-act=doll]'), sunBtn: $('[data-act=sunpanel]'), sunPanel: $('.sunpanel'),
      play: $('[data-act=play]'), paths: $('[data-act=paths]'), sunInfo: $('.suninfo'), resume: $('.resume'),
      time: $('[data-act=time]'), timeV: $('[data-v=time]'), floor: $('[data-act=floor]'), floorV: $('[data-v=floor]'),
      mini: $('.minimap canvas'), joy: $('.joy'), knob: $('.knob'),
    };

    $('.back').onclick = () => (location.hash = '');
    this.ui.furnMenu = hud.querySelector('.furnmenu');
    this.ui.toast = hud.querySelector('.toast');
    this.ui.furn.onclick = () => {
      const open = this.ui.furnMenu.style.display !== 'block';
      this.ui.furnMenu.style.display = open ? 'block' : 'none';
      if (open) this.renderFurnMenu();
    };
    // secret: long-press the title to open the editor (works on phones too)
    const tb = hud.querySelector('.titlebox .t');
    let lp;
    tb.addEventListener('pointerdown', () => { lp = setTimeout(() => this.openEditor(), 1100); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) tb.addEventListener(ev, () => clearTimeout(lp));
    this.ui.doll.onclick = () => this.setMode(this.mode === 'doll' ? 'walk' : 'doll');
    this.ui.sunBtn.onclick = () => this.toggleTimelapse();
    $('[data-act=close]').onclick = () => this.toggleTimelapse(false);
    hud.querySelectorAll('[data-season]').forEach((b) => (b.onclick = () => {
      this.seasonIdx = +b.dataset.season;
      hud.querySelectorAll('[data-season]').forEach((x) => x.classList.toggle('on', x === b));
      this.updateSunFacts();
      this.applyTime();
    }));
    this.ui.play.onclick = () => this.setPlaying(!this.playing);
    this.ui.paths.onclick = () => {
      this.showPaths = !this.showPaths;
      this.ui.paths.classList.toggle('on', this.showPaths);
      this.env.paths.visible = this.showPaths && this.sunOpen;
      this.applyTime();
    };
    this.ui.time.oninput = () => { this.setPlaying(false); this.hour = +this.ui.time.value; this.applyTime(); };
    this.showPaths = true;
    this.sunOpen = false;
    this.playing = false;
    this.updateSunFacts();
    this.ui.floor.oninput = () => {
      this.floor = +this.ui.floor.value;
      this.ui.floorV.textContent = this.floor;
      this.env.setFloor(this.floor);
    };
    this.ui.floorV.textContent = this.floor;
    for (const inp of [this.ui.time, this.ui.floor]) inp.addEventListener('keydown', (e) => e.stopPropagation());

    $('.enter').onclick = () => this.start();
    const canvas = this.renderer.domElement;

    // desktop pointer lock
    this._plc = () => {
      const locked = document.pointerLockElement === canvas;
      this.player.enabled = locked || this.touch;
      // after the intro, leaving pointer lock just frees the mouse for the menus (no blocking overlay)
      if (!this.touch) this.ui.resume.style.display = !locked && this.started && this.mode === 'walk' ? 'block' : 'none';
    };
    document.addEventListener('pointerlockchange', this._plc);

    // clicks & taps
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      if (this.editor?.active) { down = null; return; }
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 350;
      down = null;
      if (moved > 8 || !quick) return;
      if (this.mode === 'doll') return this.dollClick(e);
      if (this.touch) return this.interact(this.ndc(e));
      if (document.pointerLockElement === canvas) this.interact(new THREE.Vector2(0, 0));
      else if (this.started) canvas.requestPointerLock();
    });

    // touch look (anywhere except joystick)
    if (this.touch) {
      const looks = new Map();
      canvas.addEventListener('pointerdown', (e) => { if (this.mode === 'walk') looks.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
      canvas.addEventListener('pointermove', (e) => {
        const p = looks.get(e.pointerId);
        if (!p || this.mode !== 'walk') return;
        this.player.look(e.clientX - p.x, e.clientY - p.y, 0.0055);
        p.x = e.clientX; p.y = e.clientY;
      });
      const end = (e) => looks.delete(e.pointerId);
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      this.setupJoystick();
    }

    // keys
    this._keys = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.code === 'KeyE' && e.shiftKey) { this.openEditor(); return; }
      if (this.editor?.active) return;
      if (e.code === 'KeyE' && this.mode === 'walk') this.interact(new THREE.Vector2(0, 0));
      if (e.code === 'KeyF') this.toggleFurniture();
      if (e.code === 'KeyM') this.setMode(this.mode === 'doll' ? 'walk' : 'doll');
      if (e.code === 'KeyT') this.toggleTimelapse();
    };
    addEventListener('keydown', this._keys);

    // minimap
    this.setupMinimap();
  }

  start() {
    this.started = true;
    this.ui.overlay.style.display = 'none';
    if (this.mode !== 'walk') this.setMode('walk');
    if (this.touch) this.player.enabled = true;
    else this.renderer.domElement.requestPointerLock();
  }

  setupJoystick() {
    const j = this.ui.joy, k = this.ui.knob;
    let id = null, cx = 0, cy = 0;
    const R = 46;
    j.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      j.setPointerCapture(id);
      const b = j.getBoundingClientRect();
      cx = b.left + b.width / 2; cy = b.top + b.height / 2;
      move(e);
      e.stopPropagation();
    });
    const move = (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - cx, dy = e.clientY - cy;
      const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      k.style.transform = `translate(${dx}px, ${dy}px)`;
      this.player.joy.set(dx / R, dy / R);
    };
    j.addEventListener('pointermove', move);
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      k.style.transform = '';
      this.player.joy.set(0, 0);
    };
    j.addEventListener('pointerup', up);
    j.addEventListener('pointercancel', up);
  }

  ndc(e) {
    const b = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
  }

  pickDoor(ndc) {
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    this.raycaster.far = 2.8;
    // walls & furniture must not be skipped: check the closest hit overall
    const targets = [...this.doorMeshes, ...this.apt.groups.structure.children.filter((m) => m.isMesh)];
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    return hit?.object.userData.door ?? null;
  }

  interact(ndc) {
    const d = this.pickDoor(ndc);
    if (d) d.toggle();
  }

  toggleFurniture() {
    if (this.layout.source === 'empty') this.chooseLayout(this._lastLayout ?? { source: 'original' });
    else { this._lastLayout = { ...this.layout }; this.chooseLayout({ source: 'empty' }); }
  }

  // ---------------------------------------------------------------- furniture / layouts
  /** Replace all furniture with `list` (array of specs, plan feet). */
  setFurniture(list) {
    this.furniture = list;
    const g = this.apt.groups.furniture;
    g.clear();
    list.forEach((spec, i) => {
      const { object } = buildItem(spec);
      object.userData.index = i;
      g.add(object);
    });
    this.invalidateColliders();
    if (this.env) this.applyTime();
  }
  rebuildItem(i) {
    const g = this.apt.groups.furniture;
    const old = this.itemObject(i);
    if (old) g.remove(old);
    const { object } = buildItem(this.furniture[i]);
    object.userData.index = i;
    g.add(object);
    this.invalidateColliders();
    this.applyTime();
  }
  itemObject(i) { return this.apt.groups.furniture.children.find((o) => o.userData.index === i); }
  invalidateColliders() { this._furnCol = null; }
  colliderFor(spec) { const { W, D } = specDims(spec); return itemCollider(spec, W, D); }

  setTheme(name) {
    this.layout.theme = THEMES[name] ? name : 'scandi';
    applyTheme(this.layout.theme);
    this.renderFurnMenu();
  }

  /** source: 'empty' | 'original' | 'config' (num) | 'shared' (furniture given) */
  chooseLayout(l) {
    const clone = (o) => JSON.parse(JSON.stringify(o));
    if (l.source === 'empty') {
      this.furnished = false;
      this.apt.groups.furniture.visible = false;
      this.layout = { ...this.layout, source: 'empty' };
    } else {
      let list, theme = l.theme ?? this.layout.theme, name = l.name ?? '';
      if (l.source === 'original') list = clone(this.original);
      else if (l.source === 'config') {
        const c = listConfigs(this.data.id).find((x) => x.num === l.num);
        if (!c) return this.toast('Config introuvable');
        list = clone(c.furniture); theme = c.theme ?? theme; name = c.name;
      } else list = clone(l.furniture);
      this.furnished = true;
      this.apt.groups.furniture.visible = true;
      this.layout = { source: l.source, num: l.num, theme, name };
      this.setFurniture(list);
      applyTheme(theme);
    }
    this.ui.furn.classList.toggle('on', this.furnished);
    this.ui.furn.textContent = this.furnished ? (this.layout.source === 'config' ? `Config #${this.layout.num} ▾` : 'Meublé ▾') : 'Vide ▾';
    this.invalidateColliders();
    this.renderFurnMenu();
    if (this.editor?.active) this.editor.renderProps();
  }

  renderFurnMenu() {
    const m = this.ui.furnMenu;
    if (!m || m.style.display !== 'block') return;
    const L = this.layout;
    const cfgs = listConfigs(this.data.id);
    const item = (key, label, on, extra = '') => `<div class="fm-item ${on ? 'on' : ''}" data-l="${key}"><span>${label}</span>${extra}</div>`;
    m.innerHTML = `
      <div class="fm-h">Mise en place</div>
      ${item('empty', 'Vide', L.source === 'empty')}
      ${item('original', "Plan d'origine (suggéré)", L.source === 'original')}
      ${L.source === 'shared' ? item('shared', `Config partagée${L.name ? ' · ' + L.name : ''}`, true) : ''}
      ${cfgs.map((c) => item('config:' + c.num, `<b>#${c.num}</b> ${c.name && c.name !== 'Config #' + c.num ? c.name : ''}`, L.source === 'config' && L.num === c.num, `<button class="fm-del" data-del="${c.num}" title="Supprimer">✕</button>`)).join('')}
      <div class="fm-h">Style</div>
      <div class="fm-themes">${Object.entries(THEMES).map(([k, t]) => `<button data-t="${k}" class="${L.theme === k ? 'on' : ''}"><i style="background:${t.wood}"></i><i style="background:${t.fabric}"></i>${t.label}</button>`).join('')}</div>
      <div class="fm-h">Code de config</div>
      <div class="fm-import"><input placeholder="Colle un code C1-… ou un lien"><button>OK</button></div>`;
    m.querySelectorAll('[data-l]').forEach((el) => (el.onclick = (e) => {
      if (e.target.dataset.del) return;
      const k = el.dataset.l;
      if (k.startsWith('config:')) this.chooseLayout({ source: 'config', num: +k.slice(7) });
      else if (k !== 'shared') this.chooseLayout({ source: k });
    }));
    m.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => {
      deleteConfig(this.data.id, +b.dataset.del);
      if (this.layout.source === 'config' && this.layout.num === +b.dataset.del) this.layout.source = 'original';
      this.renderFurnMenu();
    }));
    m.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => this.setTheme(b.dataset.t)));
    const inp = m.querySelector('.fm-import input');
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') m.querySelector('.fm-import button').click(); });
    m.querySelector('.fm-import button').onclick = async () => {
      const raw = inp.value.trim();
      const code = raw.includes('config=') ? raw.split('config=')[1].split('&')[0] : raw;
      try {
        const c = await decodeConfig(code);
        this.chooseLayout({ source: 'shared', furniture: c.furniture, theme: c.theme, name: c.name });
        this.toast('Config chargée');
      } catch { this.toast('Code invalide'); }
    };
  }

  toast(msg) {
    const t = this.ui.toast;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('show'), 2600);
  }

  async openEditor() {
    if (!this.editor) {
      const { Editor } = await import('./Editor.js');
      this.editor = new Editor(this);
    }
    if (document.pointerLockElement) document.exitPointerLock();
    this.started = true;
    this.ui.overlay.style.display = 'none';
    this.ui.furnMenu.style.display = 'none';
    this.editor.toggle();
  }

  /** #/apt/<id>?config=<code>&edit */
  async handleUrl() {
    const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
    const code = q.get('config');
    if (code) {
      try {
        const c = await decodeConfig(code);
        this.chooseLayout({ source: 'shared', furniture: c.furniture, theme: c.theme, name: c.name });
        this.toast(`Config partagée chargée${c.name ? ' : ' + c.name : ''}`);
      } catch { this.toast('Lien de config invalide'); }
    }
    if (q.has('edit')) this.openEditor();
  }

  applyTime() {
    const h = Math.floor(this.hour), m = Math.round((this.hour - h) * 60);
    this.ui.timeV.textContent = fmtH(this.hour);
    this.env.setTime(this.hour, SEASONS[this.seasonIdx].id);
    this.ui.time.value = this.hour;
    const si = this.env.sunInfo;
    if (this.ui.sunNow) this.ui.sunNow.innerHTML = si.alt > -0.83
      ? `<b>${this.ui.timeV.textContent}</b> · soleil au <b>${cardinal(si.az)}</b> (${si.az.toFixed(0)}°), ${si.alt.toFixed(1)}° au-dessus de l'horizon`
      : `<b>${this.ui.timeV.textContent}</b> · soleil couché (${si.alt.toFixed(0)}°)`;
    const night = this.env.night;
    this.apt.groups.lights.visible = night > 0.35;
    for (const l of this.apt.groups.lights.children) l.intensity = 4.5 * night;
    for (const f of this.apt.lampMeshes) f.material.emissiveIntensity = 2.2 * night;
    this.apt.groups.furniture.traverse((o) => {
      if (o.userData.lampShade) { o.material.emissive.set(o.userData.glow ?? '#ffcf8a'); o.material.emissiveIntensity = 1.4 * night; }
    });
  }

  /** T / ☀: start the 24 h time-lapse (panel + sun paths); again: stop and go back to normal daylight. */
  toggleTimelapse(force) {
    const on = force ?? !this.sunOpen;
    this.sunOpen = on;
    this.ui.sunPanel.style.display = on ? 'block' : 'none';
    this.ui.sunBtn.classList.toggle('on', on);
    this.env.paths.visible = on && this.showPaths;
    if (on) {
      this.setPlaying(true);
    } else {
      this.setPlaying(false);
      this.hour = 14; // back to normal daylight, today
      this.seasonIdx = 0;
      this.hud.querySelectorAll('[data-season]').forEach((x) => x.classList.toggle('on', x.dataset.season === '0'));
      this.updateSunFacts();
    }
    this.applyTime();
  }

  setPlaying(on) {
    this.playing = on;
    this.ui.play.classList.toggle('on', on);
    this.ui.play.textContent = on ? '❚❚ Pause' : '▶ Lecture';
  }

  updateSunFacts() {
    const season = SEASONS[this.seasonIdx].id;
    const f = this.env.sunFacts(season);
    const d = f.day;
    const ranges = (r) => (r.length ? r.map((x) => `${fmtH(x.from)} → ${fmtH(x.to)}`).join(', ') : 'aucun soleil direct');
    const months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const open = this._details ? ' open' : '';
    this.ui.sunInfo.innerHTML = `
      <div class="now"></div>
      <details${open}><summary>Lever, coucher et heures de soleil par côté</summary>
      <div class="facts">
        <div><span>Date</span>${f.date.d} ${months[f.date.m]} ${f.date.y}</div>
        <div><span>Lever</span>${d.rise ? `${fmtH(d.rise.h)} · ${cardinal(d.rise.az)} (${d.rise.az.toFixed(0)}°)` : '—'}</div>
        <div><span>Midi solaire</span>${fmtH(d.noon.h)} · ${d.noon.alt.toFixed(0)}° de haut, plein ${cardinal(d.noon.az)}</div>
        <div><span>Coucher</span>${d.set ? `${fmtH(d.set.h)} · ${cardinal(d.set.az)} (${d.set.az.toFixed(0)}°)` : '—'}</div>
      </div>
      <div class="facades">${f.facades.map((x) => `<div><b>${x.name}</b> — fenêtres face au ${cardinal(x.bearing)} (${x.bearing.toFixed(0)}°)<br>Soleil direct : ${ranges(x.ranges)}</div>`).join('')}</div>
      </details>
      <div class="legend"><i style="background:#ffb347"></i>21 juin <i style="background:#7fc8ff"></i>21 déc. dans le ciel · <kbd>T</kbd> pour revenir en plein jour</div>`;
    this.ui.sunNow = this.ui.sunInfo.querySelector('.now');
    this.ui.sunInfo.querySelector('details').addEventListener('toggle', (e) => { this._details = e.target.open; });
  }

  setMode(mode) {
    this.mode = mode;
    const doll = mode === 'doll';
    this.ui.doll.classList.toggle('on', doll);
    this.apt.groups.ceilings.visible = !doll;
    this.env.upper.visible = !doll;
    this.apt.groups.labels.visible = doll;
    this.ui.cross.style.display = doll ? 'none' : '';
    this.ui.hint.classList.remove('show');
    if (doll) {
      if (document.pointerLockElement) document.exitPointerLock();
      this.ui.overlay.style.display = 'none';
      this.ui.resume.style.display = 'none';
      this.started = true;
      this.player.enabled = false;
      this.camera.fov = 50;
      const c = new THREE.Vector3(16 * FT, 0, 25 * FT);
      this.orbit.target.copy(c);
      this.camera.position.set(c.x - 9, 17, c.z + 14);
      this.orbit.enabled = true;
    } else {
      this.orbit.enabled = false;
      this.camera.fov = 72;
      this.player.enabled = this.touch || document.pointerLockElement === this.renderer.domElement;
      if (!this.touch && !this.player.enabled) {
        if (this.started) this.ui.resume.style.display = 'block';
        else this.ui.overlay.style.display = 'grid';
      }
    }
    this.camera.updateProjectionMatrix();
  }

  dollClick(e) {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    this.raycaster.far = 500;
    const floors = [];
    this.apt.root.traverse((o) => { if (o.userData.walkable) floors.push(o); });
    const hit = this.raycaster.intersectObjects(floors, false)[0];
    if (!hit) return;
    this.teleport(hit.point.x, hit.point.z);
    this.setMode('walk');
    if (this.touch) this.player.enabled = true;
  }

  teleport(x, z) {
    this.player.pos.set(x, z);
    this.player.vel.set(0, 0);
    this.player.resolve();
  }

  // ---------------------------------------------------------------- minimap
  setupMinimap() {
    const d = this.data;
    const pts = d.outline.concat(d.balcony ? [[d.balcony.rect[0], d.balcony.rect[1]], [d.balcony.rect[2], d.balcony.rect[3]]] : []);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const b = { x0: Math.min(...xs) - 1, y0: Math.min(...ys) - 1, x1: Math.max(...xs) + 1, y1: Math.max(...ys) + 1 };
    const W = this.touch ? 110 : 160;
    const s = W / (b.x1 - b.x0);
    const H = (b.y1 - b.y0) * s;
    const c = this.ui.mini;
    const dpr = Math.min(devicePixelRatio, 2);
    c.width = W * dpr; c.height = H * dpr;
    c.style.width = W + 'px'; c.style.height = H + 'px';
    this.mini = { b, s, W, H, ctx: c.getContext('2d'), dpr };
    c.addEventListener('click', (e) => {
      const r = c.getBoundingClientRect();
      const fx = (e.clientX - r.left) / s + b.x0, fy = (e.clientY - r.top) / s + b.y0;
      this.teleport(fx * FT, fy * FT);
      if (this.mode === 'doll') this.setMode('walk');
    });
  }

  drawMinimap() {
    const { b, s, ctx, dpr, W, H } = this.mini;
    const d = this.data;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const X = (x) => (x - b.x0) * s, Y = (y) => (y - b.y0) * s;
    ctx.fillStyle = 'rgba(244,239,230,0.92)';
    ctx.beginPath();
    d.outline.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
    ctx.closePath();
    ctx.fill();
    if (d.balcony) {
      const r = d.balcony.rect;
      ctx.fillStyle = 'rgba(200,195,185,0.9)';
      ctx.fillRect(X(r[0]), Y(r[1]), (r[2] - r[0]) * s, (r[3] - r[1]) * s);
    }
    ctx.fillStyle = '#1b2328';
    for (const w of d.walls) {
      const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6;
      const a0 = Math.min(horiz ? w.a[0] : w.a[1], horiz ? w.b[0] : w.b[1]);
      const a1 = Math.max(horiz ? w.a[0] : w.a[1], horiz ? w.b[0] : w.b[1]);
      const ops = (w.openings ?? []).slice().sort((p, q) => p.from - q.from);
      let cur = a0;
      const seg = (p, q, color) => {
        ctx.fillStyle = color;
        if (horiz) ctx.fillRect(X(p), Y(w.a[1] - w.t / 2), (q - p) * s, Math.max(1, w.t * s));
        else ctx.fillRect(X(w.a[0] - w.t / 2), Y(p), Math.max(1, w.t * s), (q - p) * s);
      };
      for (const o of ops) {
        if (o.from > cur) seg(cur, o.from, '#1b2328');
        if (o.type === 'window') seg(o.from, o.to, '#7fb2c6');
        cur = Math.max(cur, o.to);
      }
      if (cur < a1) seg(cur, a1, '#1b2328');
    }
    for (const c of d.columns ?? []) { ctx.fillStyle = '#1b2328'; ctx.fillRect(X(c[0]), Y(c[1]), (c[2] - c[0]) * s, (c[3] - c[1]) * s); }
    // north arrow
    const n = this.env.dirOf(0);
    const cx = W - 14, cy = 14;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(n.x, -n.y));
    ctx.fillStyle = '#c94a3a';
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(5, 4); ctx.lineTo(0, 1); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#c94a3a';
    ctx.font = '600 9px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx + n.x * 17, cy + n.y * 17 + 3);
    // player
    const px = X(this.player.pos.x / FT), py = Y(this.player.pos.y / FT);
    const yaw = this.player.yaw;
    const fx = -Math.sin(yaw), fy = -Math.cos(yaw);
    ctx.fillStyle = 'rgba(217,183,122,0.35)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    const a = Math.atan2(fy, fx);
    ctx.arc(px, py, 26, a - 0.55, a + 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d9772b';
    ctx.beginPath();
    ctx.arc(px, py, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  roomAt(xft, yft) {
    for (const r of this.data.rooms ?? []) {
      for (const q of r.rects ?? []) if (xft >= q[0] && xft <= q[2] && yft >= q[1] && yft <= q[3]) return r;
    }
    return null;
  }

  // ---------------------------------------------------------------- loop
  frame(dt) {
    if (this.playing) {
      this.hour = (this.hour + (dt * 24) / LAPSE_SECONDS) % 24;
      this.applyTime();
    }
    for (const d of this.doors) d.update(dt);
    if (this.mode === 'walk') {
      this.player.update(dt);
      updateAvatar(this.avatar, this.player, this.player.eye);
      // hover hint
      if (!this.touch && this.player.enabled) {
        const door = this.pickDoor(new THREE.Vector2(0, 0));
        if (door) {
          this.ui.hint.textContent = `${door.t > 0.5 ? 'Fermer' : 'Ouvrir'} · ${door.label}  (clic / E)`;
          this.ui.hint.classList.add('show');
        } else this.ui.hint.classList.remove('show');
      }
      const room = this.roomAt(this.player.pos.x / FT, this.player.pos.y / FT);
      const html = room ? `${room.name}${room.dims ? `<small>${room.dims}</small>` : ''}` : '';
      if (html !== this._roomHTML) { this.ui.room.innerHTML = html; this._roomHTML = html; }
    } else {
      this.orbit.update();
      if (this._roomHTML) { this.ui.room.innerHTML = ''; this._roomHTML = ''; }
    }
    this.env.update(dt);
    this.drawMinimap();
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.editor?.dispose();
    removeEventListener('resize', this._resize);
    removeEventListener('keydown', this._keys);
    document.removeEventListener('pointerlockchange', this._plc);
    if (document.pointerLockElement) document.exitPointerLock();
    this.player.dispose();
    this.orbit.dispose();
    this.env.dispose();
    this.renderer.dispose();
    this.el.remove();
  }
}
