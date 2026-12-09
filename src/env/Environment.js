import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { waterNormals } from '../viewer/textures.js';
import { windowedMaterial, nightUniform } from '../viewer/materials.js';
import { FT } from '../viewer/furniture.js';
import { buildMontreal } from './montreal.js';

const PRESETS = { 'montreal-nuns-island': buildMontreal };
const LAT = 45.47, LON = -73.54;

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
    this.quality = quality;

    const fp = (data.tower?.footprint ?? [0, 0, 40, 40]).map((v) => v * FT);
    this.center = new THREE.Vector2((fp[0] + fp[2]) / 2, (fp[1] + fp[3]) / 2);
    this.fp = fp;

    // world group (everything below/around), offset by tower center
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
    this.sun.shadow.mapSize.set(quality === 'high' ? 2048 : 1024, quality === 'high' ? 2048 : 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sunTarget = new THREE.Object3D();
    this.sunTarget.position.set(5, 0, 7);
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
    if (build) this.world.add(build((b) => this.dirOf(b)));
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

    scene.fog = new THREE.FogExp2('#c4d3dd', 0.00011);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);

    this.setFloor(this.site.floor ?? 10);
  }

  /** Unit vector (x, z) in scene space for a compass bearing. */
  dirOf(bearing) {
    const a = THREE.MathUtils.degToRad(bearing - this.up);
    return new THREE.Vector2(Math.sin(a), -Math.cos(a));
  }

  setFloor(floor) {
    this.floor = floor;
    const s = this.site;
    const f2f = s.floorToFloorM ?? 3.05;
    this.elev = (floor - 1) * f2f + (s.lobbyExtraM ?? 1.5);
    const ground = -this.elev;
    this.world.position.y = ground;
    this.water.position.y = -(s.groundAboveWaterM ?? 3);

    // rebuild tower masses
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
    // podium / ground plaza
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 30, 0.5, z1 - z0 + 30), new THREE.MeshStandardMaterial({ color: '#9b998f' }));
    plaza.position.set((x0 + x1) / 2, ground + 0.25, (z0 + z1) / 2);
    this.tower.add(plaza);
  }

  /** hours: 0–24 local clock. season: 'today' | 'summer' | 'winter' */
  setTime(hours, season = 'today') {
    const now = new Date();
    let doy;
    if (season === 'summer') doy = 172;
    else if (season === 'winter') doy = 355;
    else doy = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
    const dst = doy > 70 && doy < 308 ? 1 : 0;
    const decl = THREE.MathUtils.degToRad(23.44 * Math.sin(THREE.MathUtils.degToRad((360 / 365) * (284 + doy))));
    const solar = hours - dst + (LON + 75) / 15;
    const Hh = THREE.MathUtils.degToRad(15 * (solar - 12));
    const phi = THREE.MathUtils.degToRad(LAT);
    const alt = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(Hh));
    const az = Math.atan2(Math.sin(Hh), Math.cos(Hh) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI;
    this.altDeg = THREE.MathUtils.radToDeg(alt);
    const d2 = this.dirOf(THREE.MathUtils.radToDeg(az));
    const dir = new THREE.Vector3(d2.x * Math.cos(alt), Math.sin(alt), d2.y * Math.cos(alt)).normalize();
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

    const fogDay = new THREE.Color('#c4d3dd'), fogDusk = new THREE.Color('#d9b9a0'), fogNight = new THREE.Color('#0d1520');
    const fc = fogDay.clone().lerp(fogDusk, 1 - lowSun).lerp(fogNight, night);
    this.scene.fog.color.copy(fc);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.62, 0.5, 1 - lowSun) * (night > 0.8 ? 1.4 : 1);

    if (this.water.material.uniforms) {
      this.water.material.uniforms.sunDirection.value.copy(dir);
      this.water.material.uniforms.waterColor.value.set(night > 0.5 ? '#08151c' : '#1b4250');
    }
    this.world.traverse((o) => { if (o.userData.nightGlow) o.material.emissiveIntensity = night * 3; });

    // environment map for reflections
    clearTimeout(this._envT);
    this._envT = setTimeout(() => {
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = THREE.MathUtils.lerp(0.45, 0.05, night);
    }, 60);
  }

  update(dt) {
    if (this.water.material.uniforms) this.water.material.uniforms.time.value += dt * 0.35;
  }

  dispose() {
    this.pmrem.dispose();
    this.envRT?.dispose();
  }
}
