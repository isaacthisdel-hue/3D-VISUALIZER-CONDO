import * as THREE from 'three';

// Blocky "you": blond hair, square head, pixel smile. Only drawn inside mirror
// reflections (hidden from the first-person camera).
export function createAvatar() {
  const g = new THREE.Group();
  const mat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const skin = mat('#e8b896'), hair = mat('#e9c35a', 0.7), shirt = mat('#2f5d8a'), jeans = mat('#2b3442'), shoe = mat('#1d1f22'), black = mat('#151515', 0.5), white = mat('#ffffff', 0.4);
  const box = (w, h, d, m, x, y, z, parent = g) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };
  // the face is on the -Z side (the direction the camera looks)
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-0.09, 0.84, 0); legR.position.set(0.09, 0.84, 0);
  box(0.16, 0.8, 0.18, jeans, 0, -0.4, 0, legL); box(0.17, 0.07, 0.24, shoe, 0, -0.8, -0.03, legL);
  box(0.16, 0.8, 0.18, jeans, 0, -0.4, 0, legR); box(0.17, 0.07, 0.24, shoe, 0, -0.8, -0.03, legR);
  g.add(legL, legR);
  box(0.36, 0.56, 0.2, shirt, 0, 1.12, 0);
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(-0.25, 1.36, 0); armR.position.set(0.25, 1.36, 0);
  box(0.12, 0.5, 0.14, shirt, 0, -0.18, 0, armL); box(0.11, 0.16, 0.12, skin, 0, -0.5, 0, armL);
  box(0.12, 0.5, 0.14, shirt, 0, -0.18, 0, armR); box(0.11, 0.16, 0.12, skin, 0, -0.5, 0, armR);
  g.add(armL, armR);
  // head: cube centred at eye height-ish
  const head = new THREE.Group();
  head.position.set(0, 1.6, 0);
  g.add(head);
  box(0.3, 0.3, 0.3, skin, 0, 0, 0, head);
  box(0.32, 0.09, 0.32, hair, 0, 0.17, 0, head);       // top
  box(0.32, 0.22, 0.06, hair, 0, 0.06, 0.14, head);    // back
  box(0.05, 0.16, 0.26, hair, -0.16, 0.08, 0.02, head); // sides
  box(0.05, 0.16, 0.26, hair, 0.16, 0.08, 0.02, head);
  box(0.3, 0.05, 0.04, hair, 0, 0.13, -0.15, head);     // fringe
  const z = -0.152;
  // eyes (white + pupil squares)
  for (const x of [-0.07, 0.07]) { box(0.06, 0.04, 0.01, white, x, 0.03, z, head); box(0.03, 0.04, 0.012, black, x + 0.012, 0.03, z - 0.002, head); }
  // pixel smile
  const px = 0.022;
  for (const [x, y] of [[-3, 0], [3, 0], [-2, -1], [2, -1], [-1, -1.6], [0, -1.6], [1, -1.6]]) box(px, px, 0.01, black, x * px, -0.06 + y * px, z, head);
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  g.visible = false;
  g.userData = { legL, legR, armL, armR, head };
  return g;
}

/** Follow the player + simple walk cycle. */
export function updateAvatar(av, player, eye) {
  av.position.set(player.pos.x, 0, player.pos.y);
  av.rotation.y = player.yaw;
  const speed = Math.min(1, player.vel.length() / 1.4);
  const sw = Math.sin(player.bob) * 0.6 * speed;
  const u = av.userData;
  u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
  u.armL.rotation.x = -sw * 0.8; u.armR.rotation.x = sw * 0.8;
  u.head.rotation.x = player.pitch * 0.6;
  av.scale.setScalar(eye / 1.6);
}
