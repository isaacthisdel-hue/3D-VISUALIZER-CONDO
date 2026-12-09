import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { waterNormals } from '../viewer/textures.js';
import { windowedMaterial, nightUniform } from '../viewer/materials.js';
import { FT } from '../viewer/furniture.js';
import { buildMontreal } from './montreal.js';
import { sunPosition, sunDay, directSunRanges, isEasternDST } from './solar.js';

const PRESETS = { 'montreal-nuns-island': buildMontreal };

/**
 * Sky, sun, water, city and the tower itself. The apartment floor sits at y = 0;
 * the whole world is moved down by the floor's elevation.
 */
export class Environment {
  constructor(scene, renderer, data, { quality = 'high' } = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.data = data;
    this.site = data.site ?? {};
    this.up = this.site.planUpBearing ?? 0;
    this.lat = this.site.lat ?? 45.5;
    this.lon = this.site.lon ?? -73.57;
    this.quality = quality;

    const fp = (data.tower?.footprint ?? [0, 0, 40, 40]).map((v) => v * FT);
    this.center = new THREE.Vector2((fp[0] + fp[2]) / 2, (fp[1] + fp[3]) / 2);
    this.fp = fp;
    // centre of the unit itself (sun paths are drawn around it)
    const xs = data.outline.map((p) => p[0] * FT), zs = data.outline.map((p) => p[1] * FT);
    this.unitCenter = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 1.5, (Math.min(...zs) + Math.max(...zs)) / 2);

    this.world = new THREE.Group();
    this.world.position.set(this.center.x, 0, this.center.y);
    scene.add(this.world);

    // sky
    this.sky = new Sky();
    this.sky.scale.setScalar(30000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.85;
    scene.add(this.sky);

    // lights
    this.sun = new THREE.DirectionalLight('#fff3e0', 3);
    this.sun.castShadow = true;
    const sm = quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sunTarget = new THREE.Object3D();
    this.sunTarget.position.set(this.unitCenter.x, 0, this.unitCenter.z);
    scene.add(this.sunTarget);
    this.sun.target = this.sunTarget;
    scene.add(this.sun);
    this.hemi = new THREE.HemisphereLight('#f4f1ea', '#b3a78f', 1.5);
    scene.add(this.hemi);

    // water
    const wGeo = new THREE.PlaneGeometry(40000, 40000);
    if (quality === 'high') {
      this.water = new Water(wGeo, {
        textureWidth: 512, textureHeight: 512,
        waterNormals: waterNormals(),
        sunDirection: new THREE.Vector3(0, 1, 0),
        sunColor: 0xffffff,
        waterColor: 0x1b4250,
        distortionScale: 2.2,
        fog: true,
      });
      this.water.material.uniforms.size.value = 6;
    } else {
      this.water = new THREE.Mesh(wGeo, new THREE.MeshStandardMaterial({ color: '#2a5563', roughness: 0.12, metalness: 0.6 }));
    }
    this.water.rotation.x = -Math.PI / 2;
    this.world.add(this.water);

    // city
    const build = PRESETS[this.site.environment] ?? null;
    if (build) this.world.add(build((la, lo) => this.geo(la, lo)));
    else {
      const ground = new THREE.Mesh(new THREE.CircleGeometry(8000, 48), new THREE.MeshStandardMaterial({ color: '#7a7c72' }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = 0.1;
      this.world.add(ground);
    }

    this.tower = new THREE.Group();
    scene.add(this.tower);
    this.upper = new THREE.Group();
    scene.add(this.upper);

    // sun paths (summer + winter arcs with hour marks)
    this.paths = new THREE.Group();
    this.paths.visible = false;
    scene.add(this.paths);
    this.sunBall = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 12), new THREE.MeshBasicMaterial({ color: '#ffd27a', fog: false }));
    this.sunBall.visible = false;
    scene.add(this.sunBall);

    scene.fog = new THREE.FogExp2('#c4d3dd', 0.00011);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this._lastEnv = 0;

    this.setFloor(this.site.floor ?? 10);
    this.buildSunPaths();
  }

  /** Unit vector (x, z) in scene space for a compass bearing. */
  dirOf(bearing) {
    const a = THREE.MathUtils.degToRad(bearing - this.up);
    return new THREE.Vector2(Math.sin(a), -Math.cos(a));
  }

  /** lat/lon → scene offset (x, z) in metres from the tower centre */
  geo(lat, lon) {
    const north = (lat - this.lat) * 111132;
    const east = (lon - this.lon) * 111320 * Math.cos(THREE.MathUtils.degToRad(this.lat));
    const n = this.dirOf(0), e = this.dirOf(90);
    return new THREE.Vector2(n.x * north + e.x * east, n.y * north + e.y * east);
  }

  setFloor(floor) {
    this.floor = floor;
    const s = this.site;
    const f2f = s.floorToFloorM ?? 3.05;
    this.elev = (floor - 1) * f2f + (s.lobbyExtraM ?? 1.5);
    const ground = -this.elev;
    this.world.position.y = ground;
    this.water.position.y = -(s.groundAboveWaterM ?? 3);

    for (const grp of [this.tower, this.upper]) grp.clear();
    const [x0, z0, x1, z1] = this.fp;
    const H = this.data.ceilingHeight * FT;
    const floors = this.data.tower?.floors ?? floor + 5;
    const mat = windowedMaterial({ wall: '#e9e7e2', glass: '#3b5566', colW: 1.6, floorH: f2f, seed: 3, lit: 0.45 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, this.elev - 0.03, z1 - z0), mat);
    lower.position.set((x0 + x1) / 2, ground + (this.elev - 0.03) / 2, (z0 + z1) / 2);
    lower.receiveShadow = true;
    this.tower.add(lower);
    const upH = Math.max(0.5, (floors - floor) * f2f - (H - f2f) + 1.2);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, upH, z1 - z0), mat);
    upper.position.set((x0 + x1) / 2, H + upH / 2, (z0 + z1) / 2);
    upper.castShadow = true;
    this.upper.add(upper);
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 30, 0.5, z1 - z0 + 30), new THREE.MeshStandardMaterial({ color: '#9b998f' }));
    plaza.position.set((x0 + x1) / 2, ground + 0.25, (z0 + z1) / 2);
    this.tower.add(plaza);
  }

  /** Calendar date + UTC offset for a season id */
  dateFor(season) {
    const now = new Date();
    const y = now.getFullYear();
    let date;
    if (season === 'summer') date = { y, m: 5, d: 21 };
    else if (season === 'winter') date = { y, m: 11, d: 21 };
    else date = { y, m: now.getMonth(), d: now.getDate() };
    const offset = isEasternDST(date.y, date.m, date.d) ? -4 : -5;
    return { date, offset };
  }

  /** Facts for the HUD: sunrise/sunset/noon + hours of direct sun per façade */
  sunFacts(season) {
    const { date, offset } = this.dateFor(season);
    const day = sunDay(date, this.lat, this.lon, offset);
    const facades = (this.data.site?.facades ?? []).map((f) => ({
      ...f,
      bearing: (this.up + f.planAngle + 360) % 360,
      ranges: directSunRanges(date, this.lat, this.lon, offset, (this.up + f.planAngle + 360) % 360),
    }));
    return { date, offset, day, facades };
  }

  /** Draws the sun's path across the sky for the summer and winter solstices. */
  buildSunPaths() {
    this.paths.clear();
    const Rr = 320;
    const c = this.unitCenter;
    const mk = (season, color) => {
      const { date, offset } = this.dateFor(season);
      const pts = [];
      for (let m = 0; m <= 1440; m += 6) {
        const p = sunPosition(date, m / 60, this.lat, this.lon, offset);
        if (p.alt < -1) continue;
        pts.push(this.dirVec(p.az, p.alt).multiplyScalar(Rr).add(c));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, fog: false, transparent: true, opacity: 0.9 }));
      this.paths.add(line);
      for (let h = 0; h < 24; h++) {
        const p = sunPosition(date, h, this.lat, this.lon, offset);
        if (p.alt < 0) continue;
        const v = this.dirVec(p.az, p.alt).multiplyScalar(Rr).add(c);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), new THREE.MeshBasicMaterial({ color, fog: false }));
        dot.position.copy(v);
        this.paths.add(dot);
        const label = textSprite(`${h}h`, color);
        label.position.copy(v).add(new THREE.Vector3(0, 9, 0));
        this.paths.add(label);
      }
    };
    mk('summer', '#ffb347');
    mk('winter', '#7fc8ff');
    // compass letters on the horizon
    for (const [b, t] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'O']]) {
      const s = textSprite(t, '#ffffff', 64);
      s.position.copy(this.dirVec(b, 1.5).multiplyScalar(Rr).add(c));
      this.paths.add(s);
    }
  }

  dirVec(az, alt) {
    const d = this.dirOf(az);
    const a = THREE.MathUtils.degToRad(alt);
    return new THREE.Vector3(d.x * Math.cos(a), Math.sin(a), d.y * Math.cos(a));
  }

  /** hours: 0–24 local clock. season: 'today' | 'summer' | 'winter' */
  setTime(hours, season = 'today') {
    const { date, offset } = this.dateFor(season);
    const p = sunPosition(date, hours, this.lat, this.lon, offset);
    this.sunInfo = p;
    this.altDeg = p.alt;
    const dir = this.dirVec(p.az, p.alt).normalize();
    this.sunDir = dir;

    const night = THREE.MathUtils.clamp((2 - this.altDeg) / 8, 0, 1);
    this.night = night;
    nightUniform.value = night;

    this.sky.material.uniforms.sunPosition.value.copy(dir);
    this.envSky.material.uniforms.sunPosition.value.copy(dir);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) this.envSky.material.uniforms[k].value = this.sky.material.uniforms[k].value;

    const lowSun = THREE.MathUtils.clamp(this.altDeg / 25, 0, 1);
    this.sun.color.setHSL(0.08, 0.7 - 0.5 * lowSun, 0.6 + 0.3 * lowSun);
    this.sun.intensity = night >= 1 ? 0 : THREE.MathUtils.lerp(0.6, 3.2, lowSun) * (1 - night);
    this.sun.position.copy(this.sunTarget.position).addScaledVector(dir, 150);
    this.sun.visible = this.altDeg > -1;
    this.hemi.intensity = THREE.MathUtils.lerp(1.5, 0.15, night);
    this.hemi.color.set(night > 0.5 ? '#6f86b5' : '#f4f1ea');

    this.sunBall.position.copy(this.unitCenter).addScaledVector(dir, 320);
    this.sunBall.visible = this.paths.visible && this.altDeg > -1;

    const fogDay = new THREE.Color('#c4d3dd'), fogDusk = new THREE.Color('#d9b9a0'), fogNight = new THREE.Color('#0d1520');
    this.scene.fog.color.copy(fogDay.clone().lerp(fogDusk, 1 - lowSun).lerp(fogNight, night));
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.62, 0.5, 1 - lowSun) * (night > 0.8 ? 1.4 : 1);

    if (this.water.material.uniforms) {
      this.water.material.uniforms.sunDirection.value.copy(dir);
      this.water.material.uniforms.waterColor.value.set(night > 0.5 ? '#08151c' : '#1b4250');
    }
    this.world.traverse((o) => { if (o.userData.nightGlow) o.material.emissiveIntensity = night * 3; });

    // reflections: regenerate the environment map at most ~once a second (time-lapse friendly)
    const regen = () => {
      this._lastEnv = performance.now();
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = THREE.MathUtils.lerp(0.45, 0.05, this.night);
    };
    clearTimeout(this._envT);
    if (performance.now() - this._lastEnv > 900) regen();
    else this._envT = setTimeout(regen, 300);
  }

  update(dt) {
    if (this.water.material.uniforms) this.water.material.uniforms.time.value += dt * 0.35;
  }

  dispose() {
    clearTimeout(this._envT);
    this.pmrem.dispose();
    this.envRT?.dispose();
  }
}

function textSprite(text, color, size = 48) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = `600 ${size * 0.8}px Inter, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.strokeText(text, 64, 32);
  g.fillStyle = color;
  g.fillText(text, 64, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false, depthWrite: false, transparent: true }));
  s.scale.set(22, 11, 1);
  return s;
}
