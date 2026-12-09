import * as THREE from 'three';

/**
 * First-person walker: mouse-look (pointer lock) + WASD on desktop,
 * virtual joystick + drag-to-look on touch screens. 2D circle collisions.
 */
export class Player {
  constructor(camera, dom, { eye = 1.65, radius = 0.22 } = {}) {
    this.camera = camera;
    this.dom = dom;
    this.eye = eye;
    this.radius = radius;
    this.pos = new THREE.Vector2();
    this.yaw = 0;
    this.pitch = 0;
    this.vel = new THREE.Vector2();
    this.keys = new Set();
    this.joy = new THREE.Vector2();
    this.enabled = false;
    this.bob = 0;
    this.getColliders = () => [];
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

    this._onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.code;
      if (e.type === 'keydown') this.keys.add(k); else this.keys.delete(k);
    };
    this._onMouse = (e) => {
      if (document.pointerLockElement !== this.dom) return;
      this.look(e.movementX, e.movementY, 0.0022);
    };
    addEventListener('keydown', this._onKey);
    addEventListener('keyup', this._onKey);
    addEventListener('mousemove', this._onMouse);
    this._blur = () => this.keys.clear();
    addEventListener('blur', this._blur);
  }

  look(dx, dy, sens) {
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.35, 1.35);
  }

  setPose(x, z, lookX, lookZ) {
    this.pos.set(x, z);
    if (lookX !== undefined) this.yaw = Math.atan2(-(lookX - x), -(lookZ - z));
    this.pitch = -0.05;
  }

  update(dt) {
    const k = this.keys;
    let f = 0, s = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) s += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
    if (this.joy.lengthSq() > 0.0004) { f = -this.joy.y; s = this.joy.x; }
    if (!this.enabled) { f = 0; s = 0; }
    const run = k.has('ShiftLeft') || k.has('ShiftRight') ? 2.1 : 1;
    const speed = 1.45 * run;
    const fwd = new THREE.Vector2(-Math.sin(this.yaw), -Math.cos(this.yaw));
    const right = new THREE.Vector2(-fwd.y, fwd.x);
    const want = fwd.multiplyScalar(f).add(right.multiplyScalar(s));
    if (want.lengthSq() > 1) want.normalize();
    want.multiplyScalar(speed);
    const a = 1 - Math.exp(-dt * 10);
    this.vel.lerp(want, a);

    // move in substeps, resolve collisions
    const steps = Math.ceil((this.vel.length() * dt) / 0.05) || 1;
    for (let i = 0; i < steps; i++) {
      this.pos.addScaledVector(this.vel, dt / steps);
      this.resolve();
    }

    const moving = this.vel.length();
    this.bob += dt * moving * 5.2;
    const bobY = Math.sin(this.bob) * 0.018 * Math.min(1, moving / 1.4);
    this.camera.position.set(this.pos.x, this.eye + bobY, this.pos.y);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  resolve() {
    const r = this.radius;
    for (let iter = 0; iter < 3; iter++) {
      let hit = false;
      for (const b of this.getColliders()) {
        // to box-local space
        const dx = this.pos.x - b.cx, dz = this.pos.y - b.cz;
        // three.js rotation.y = angle: local→world X = x·c + z·s, Z = −x·s + z·c
        const lx = dx * b.c - dz * b.s;
        const lz = dx * b.s + dz * b.c;
        if (Math.abs(lx) > b.hx + r || Math.abs(lz) > b.hz + r) continue;
        const qx = THREE.MathUtils.clamp(lx, -b.hx, b.hx);
        const qz = THREE.MathUtils.clamp(lz, -b.hz, b.hz);
        let nx = lx - qx, nz = lz - qz;
        let d = Math.hypot(nx, nz);
        if (d >= r) continue;
        let push;
        if (d < 1e-6) {
          // center inside box → exit along the shallowest axis
          const ox = b.hx - Math.abs(lx), oz = b.hz - Math.abs(lz);
          if (ox < oz) { nx = Math.sign(lx) || 1; nz = 0; push = ox + r; } else { nx = 0; nz = Math.sign(lz) || 1; push = oz + r; }
        } else { nx /= d; nz /= d; push = r - d; }
        // back to world
        const wx = nx * b.c + nz * b.s;
        const wz = -nx * b.s + nz * b.c;
        this.pos.x += wx * push;
        this.pos.y += wz * push;
        hit = true;
      }
      if (!hit) break;
    }
  }

  dispose() {
    removeEventListener('keydown', this._onKey);
    removeEventListener('keyup', this._onKey);
    removeEventListener('mousemove', this._onMouse);
    removeEventListener('blur', this._blur);
  }
}
