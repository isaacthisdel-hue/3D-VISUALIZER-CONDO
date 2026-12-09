import * as THREE from 'three';
import { woodTexture, tileTexture, concreteTexture, carpetTexture } from './textures.js';

// Shared uniform so every facade/building lights its windows at night together.
export const nightUniform = { value: 0 };

/**
 * Facade material: draws a grid of windows procedurally from world position,
 * so boxes of any size get correctly-scaled windows (and lit ones at night).
 */
export function windowedMaterial({ wall = '#d9d8d3', glass = '#36505f', colW = 1.6, floorH = 3.05, frac = [0.82, 0.7], lit = 0.35, seed = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: wall, roughness: 0.85, metalness: 0.0 });
  const uniforms = {
    uNight: nightUniform,
    uCell: { value: new THREE.Vector2(colW, floorH) },
    uFrac: { value: new THREE.Vector2(frac[0], frac[1]) },
    uGlass: { value: new THREE.Color(glass) },
    uLit: { value: lit },
    uSeed: { value: seed },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 _wp = vec4(transformed, 1.0);
        vec3 _n = objectNormal;
        #ifdef USE_INSTANCING
          _wp = instanceMatrix * _wp;
          _n = mat3(instanceMatrix) * _n;
        #endif
        _wp = modelMatrix * _wp;
        vWPos = _wp.xyz;
        vWN = normalize(mat3(modelMatrix) * _n);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWN;
        uniform float uNight; uniform vec2 uCell; uniform vec2 uFrac; uniform vec3 uGlass; uniform float uLit; uniform float uSeed;
        float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21) + uSeed); p += dot(p, p+45.32); return fract(p.x*p.y); }
        float winMask; float litMask;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        winMask = 0.0; litMask = 0.0;
        if (abs(vWN.y) < 0.5) {
          float hc = abs(vWN.x) > 0.5 ? vWPos.z : vWPos.x;
          vec2 g = vec2(hc / uCell.x, vWPos.y / uCell.y);
          vec2 f = fract(g);
          vec2 id = floor(g);
          float inX = step(0.5 - uFrac.x*0.5, f.x) * step(f.x, 0.5 + uFrac.x*0.5);
          float inY = step(0.5 - uFrac.y*0.5, f.y) * step(f.y, 0.5 + uFrac.y*0.5);
          winMask = inX * inY;
          float r = h21(id + floor(vWN.xz*3.0));
          litMask = winMask * step(1.0 - uLit, r);
          vec3 glassCol = uGlass * (0.75 + 0.5 * h21(id.yx));
          diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, winMask);
        } else {
          diffuseColor.rgb *= 0.55;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.15, winMask);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += litMask * uNight * vec3(1.0, 0.78, 0.48) * 1.6;`);
  };
  m.customProgramCacheKey = () => 'windowed';
  return m;
}

let cache = null;
export function getMaterials() {
  if (cache) return cache;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  cache = {
    wall: std({ color: '#f1eee8', roughness: 0.92 }),
    ceiling: std({ color: '#f7f6f2', roughness: 0.95 }),
    floorWood: std({ map: woodTexture(), roughness: 0.55, color: '#ffffff' }),
    floorTile: std({ map: tileTexture('#d8d5cf'), roughness: 0.35 }),
    wallTile: std({ map: (() => { const t = tileTexture('#e9e6df'); t.repeat.set(1 / 1.2, 1 / 1.2); return t; })(), roughness: 0.25 }),
    floorBalcony: std({ map: concreteTexture(), roughness: 0.9 }),
    carpet: std({ map: carpetTexture(), roughness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#cfe3ea', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }),
    frame: std({ color: '#2b2f33', roughness: 0.5, metalness: 0.6 }),
    door: std({ color: '#f4f2ed', roughness: 0.6 }),
    doorEntry: std({ color: '#3a3f44', roughness: 0.55 }),
    handle: std({ color: '#b8b8b5', roughness: 0.25, metalness: 0.9 }),
    railGlass: new THREE.MeshPhysicalMaterial({ color: '#a9c7cf', roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    // furniture palette
    fabric: std({ color: '#b9b2a6', roughness: 1 }),
    fabricDark: std({ color: '#5b5f63', roughness: 1 }),
    linen: std({ color: '#f3f1ec', roughness: 1 }),
    wood: std({ color: '#8a6446', roughness: 0.6 }),
    woodLight: std({ color: '#c9a77e', roughness: 0.6 }),
    black: std({ color: '#1f2224', roughness: 0.5, metalness: 0.3 }),
    steel: std({ color: '#c9cbcc', roughness: 0.3, metalness: 0.85 }),
    quartz: std({ color: '#f2f0ec', roughness: 0.18 }),
    cabinet: std({ color: '#3d4247', roughness: 0.6 }),
    cabinetLight: std({ color: '#f4f2ee', roughness: 0.55 }),
    porcelain: std({ color: '#ffffff', roughness: 0.15 }),
    screen: std({ color: '#0b0d0f', roughness: 0.2, metalness: 0.4 }),
    plant: std({ color: '#3f6b3a', roughness: 0.9 }),
    pot: std({ color: '#cfc7bb', roughness: 0.8 }),
    lampShade: std({ color: '#f6eedc', roughness: 1, emissive: '#000000' }),
    outdoor: std({ color: '#55504a', roughness: 0.8 }),
  };
  return cache;
}

// Furniture colour styles (the "Meublé" menu). Items with an explicit `color` keep it.
export const THEMES = {
  scandi: { label: 'Scandinave', fabric: '#b9b2a6', fabricDark: '#5b5f63', wood: '#8a6446', woodLight: '#c9a77e', linen: '#f3f1ec', cabinet: '#3d4247' },
  moderne: { label: 'Moderne foncé', fabric: '#8d8f91', fabricDark: '#222426', wood: '#2d2a28', woodLight: '#6b5a4c', linen: '#e9e9ea', cabinet: '#1d1f21' },
  chalet: { label: 'Chalet', fabric: '#a7876a', fabricDark: '#4b5a45', wood: '#6b4428', woodLight: '#a0703f', linen: '#efe6d6', cabinet: '#5a6b55' },
  blanc: { label: 'Minimal blanc', fabric: '#e4e0d8', fabricDark: '#9a9690', wood: '#d8c7ad', woodLight: '#efe3cf', linen: '#fbfaf7', cabinet: '#e9e7e2' },
};
export function applyTheme(name) {
  const t = THEMES[name] ?? THEMES.scandi;
  const M = getMaterials();
  for (const k of ['fabric', 'fabricDark', 'wood', 'woodLight', 'linen', 'cabinet']) M[k].color.set(t[k]);
}
