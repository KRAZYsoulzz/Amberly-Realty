/**
 * Illustrative furniture for the 3D floor plan. Pieces are simple low-poly
 * primitives placed from the traced plan by scripts/refine (build-time data in
 * `floor.furniture`). Nothing here claims to show what the home contains.
 *
 * Local frame of every piece: width along X, depth along Z, +Z is the front
 * (the side a person would face), Y is up, units are feet.
 */
const PAL = {
  linen: 0xe9e2d5, bedding: 0xb9c3b2, sage: 0xa7b39d, oat: 0xd8cdb9, wood: 0xcdb28a, walnut: 0x93724f,
  charcoal: 0x5d5851, stone: 0xe0dacf, cab: 0xcfc6b6, ceramic: 0xf7f4ee, water: 0xb9d3dc, ink: 0x2b2927,
  rattan: 0xbfa57e, rug: 0xd7cbb6, rugIn: 0xe6dcc9, glass: 0xa7cfe0, steel: 0xb8b5af,
};

export function buildFurniture(THREE, viewer) {
  const mats = [];
  const M = (color, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra });
    m.userData.baseOpacity = extra.opacity ?? 1;
    m.userData.glass = !!extra.transparent;
    mats.push(m);
    return m;
  };
  const mm = {};
  Object.entries(PAL).forEach(([k, c]) => { mm[k] = M(c); });
  mm.glass = M(PAL.glass, { transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false });
  mm.water = M(PAL.water, { roughness: 0.2 });

  const box = (g, w, h, d, x, y, z, mat, shadow = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = shadow && mat !== mm.glass;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const cyl = (g, r, h, x, y, z, mat, sz = 1, seg = 20) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
    m.position.set(x, y + h / 2, z);
    m.scale.z = sz;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const legs = (g, w, d, h, t, inset, mat, y = 0) => {
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      box(g, t, h, t, sx * (w / 2 - inset), y, sz * (d / 2 - inset), mat);
    });
  };

  const B = {
    bed(g, w, d) {
      box(g, w, 1.0, d, 0, 0, 0, mm.walnut);
      box(g, w - 0.25, 0.75, d - 0.4, 0, 1.0, 0.1, mm.linen);
      box(g, w + 0.1, 3.0, 0.3, 0, 0, -d / 2 + 0.15, mm.walnut);
      const n = w > 4.8 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const px = n === 2 ? (i ? 1 : -1) * (w / 4) : 0;
        box(g, w / (n === 2 ? 2 : 1.4) - 0.5, 0.42, 1.2, px, 1.75, -d / 2 + 1.05, mm.ceramic);
      }
      box(g, w - 0.1, 0.26, d * 0.62, 0, 1.75, d * 0.17, mm.bedding);
      box(g, w - 0.1, 0.12, 1.4, 0, 1.75, d / 2 - 0.9, mm.sage);
    },
    nightstand(g, w, d) {
      box(g, w, 1.9, d, 0, 0, 0, mm.wood);
      box(g, w + 0.1, 0.1, d + 0.1, 0, 1.9, 0, mm.walnut);
      box(g, w - 0.3, 0.06, 0.04, 0, 1.0, d / 2 + 0.01, mm.walnut, false);
    },
    dresser(g, w, d) {
      box(g, w, 2.7, d, 0, 0, 0, mm.wood);
      box(g, w + 0.1, 0.12, d + 0.1, 0, 2.7, 0, mm.walnut);
      [0.9, 1.8].forEach((y) => box(g, w - 0.4, 0.05, 0.04, 0, y, d / 2 + 0.01, mm.walnut, false));
    },
    sofa(g, w, d) {
      box(g, w, 1.1, d, 0, 0, 0, mm.oat);
      box(g, w, 1.6, 0.95, 0, 1.1, -d / 2 + 0.47, mm.oat);
      [-1, 1].forEach((s) => box(g, 0.7, 0.7, d, s * (w / 2 - 0.35), 1.1, 0, mm.oat));
      const n = w > 6.4 ? 3 : 2;
      const cw = (w - 1.4) / n;
      for (let i = 0; i < n; i++) box(g, cw - 0.06, 0.4, d - 1.1, -((n - 1) * cw) / 2 + i * cw, 1.1, 0.5, mm.linen);
      box(g, 1.3, 1.1, 0.4, -w / 2 + 1.3, 1.1, -d / 2 + 1.2, mm.sage);
    },
    chair(g, w, d) {
      box(g, w, 1.1, d, 0, 0, 0, mm.sage);
      box(g, w, 1.7, 0.8, 0, 1.1, -d / 2 + 0.4, mm.sage);
      [-1, 1].forEach((s) => box(g, 0.5, 0.65, d - 0.8, s * (w / 2 - 0.25), 1.1, 0.4, mm.sage));
      box(g, w - 1.1, 0.35, d - 1.1, 0, 1.1, 0.4, mm.linen);
    },
    coffee(g, w, d) {
      box(g, w, 0.18, d, 0, 1.3, 0, mm.walnut);
      legs(g, w, d, 1.3, 0.18, 0.25, mm.walnut);
    },
    rug(g, w, d) {
      box(g, w, 0.04, d, 0, 0.03, 0, mm.rug, false);
      box(g, w - 0.9, 0.05, d - 0.9, 0, 0.03, 0, mm.rugIn, false);
    },
    tv(g, w, d) {
      box(g, w, 1.7, d, 0, 0, 0, mm.walnut);
      box(g, w * 0.82, 2.3, 0.12, 0, 1.7, -0.1, mm.ink);
      box(g, 0.8, 0.12, 0.5, 0, 1.7, 0, mm.charcoal);
    },
    table(g, w, d) {
      box(g, w, 0.2, d, 0, 2.4, 0, mm.wood);
      box(g, w - 0.9, 0.35, d - 0.9, 0, 2.05, 0, mm.walnut);
      legs(g, w, d, 2.4, 0.22, 0.28, mm.walnut);
    },
    dchair(g, w, d) {
      box(g, w, 0.18, d, 0, 1.4, 0.05, mm.oat);
      legs(g, w, d, 1.4, 0.11, 0.1, mm.walnut);
      box(g, w, 1.4, 0.14, 0, 1.55, -d / 2 + 0.05, mm.oat);
    },
    island(g, w, d) {
      box(g, w, 2.95, d, 0, 0, 0, mm.cab);
      box(g, w + 0.2, 0.15, d + 0.3, 0, 2.95, 0.05, mm.stone);
      box(g, w - 0.8, 0.05, 0.05, 0, 1.5, d / 2 + 0.01, mm.charcoal, false);
    },
    stool(g, w) {
      cyl(g, w * 0.42, 0.2, 0, 2.2, 0, mm.walnut, 1, 16);
      cyl(g, 0.1, 2.2, 0, 0, 0, mm.charcoal, 1, 8);
      cyl(g, w * 0.34, 0.08, 0, 0, 0, mm.charcoal, 1, 16);
    },
    desk(g, w, d) {
      box(g, w, 0.16, d, 0, 2.35, 0, mm.wood);
      box(g, 0.14, 2.35, d - 0.2, -w / 2 + 0.2, 0, 0, mm.walnut);
      box(g, 0.14, 2.35, d - 0.2, w / 2 - 0.2, 0, 0, mm.walnut);
      box(g, w - 0.4, 1.3, 0.1, 0, 1.0, -d / 2 + 0.2, mm.walnut);
      box(g, 1.3, 0.85, 0.08, 0, 2.5, -0.5, mm.ink);
    },
    shelf(g, w, d) {
      box(g, w, 4.2, d, 0, 0, 0, mm.walnut);
      [0.7, 1.7, 2.7, 3.6].forEach((y) => box(g, w - 0.25, 0.05, 0.05, 0, y, d / 2 + 0.01, mm.oat, false));
      box(g, w - 0.4, 0.55, 0.5, 0, 1.75, 0.0, mm.oat, false);
      box(g, w - 0.9, 0.5, 0.5, 0.2, 2.75, 0.0, mm.sage, false);
    },
    vanity(g, w, d) {
      box(g, w, 2.7, d, 0, 0, 0, mm.cab);
      box(g, w + 0.1, 0.14, d + 0.1, 0, 2.7, 0.03, mm.stone);
      const n = w > 4.2 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const x = n === 2 ? (i ? 1 : -1) * w * 0.25 : 0;
        cyl(g, 0.55, 0.06, x, 2.82, 0.12, mm.ceramic, 0.8, 18);
      }
      box(g, w, 0.05, 0.1, 0, 2.84, -d / 2 + 0.05, mm.ceramic, false);
    },
    toilet(g, w, d) {
      box(g, 1.3, 1.6, 0.62, 0, 0, -d / 2 + 0.33, mm.ceramic);
      cyl(g, 0.62, 1.15, 0, 0, 0.12, mm.ceramic, 1.45, 20);
      cyl(g, 0.5, 0.06, 0, 1.15, 0.12, mm.ceramic, 1.4, 20);
    },
    tub(g, w, d) {
      const t = 0.32, h = 1.7;
      box(g, w, h, t, 0, 0, -d / 2 + t / 2, mm.ceramic);
      box(g, w, h, t, 0, 0, d / 2 - t / 2, mm.ceramic);
      box(g, t, h, d - 2 * t, -w / 2 + t / 2, 0, 0, mm.ceramic);
      box(g, t, h, d - 2 * t, w / 2 - t / 2, 0, 0, mm.ceramic);
      box(g, w - 2 * t, 0.9, d - 2 * t, 0, 0, 0, mm.ceramic);
      box(g, w - 2 * t - 0.2, 0.04, d - 2 * t - 0.2, 0, 1.2, 0, mm.water, false);
    },
    shower(g, w, d) {
      box(g, w, 0.14, d, 0, 0, 0, mm.stone, false);
      box(g, 0.06, 4.0, d, w / 2 - 0.03, 0, 0, mm.glass, false);
      box(g, w, 4.0, 0.06, 0, 0, d / 2 - 0.03, mm.glass, false);
      box(g, 0.14, 0.14, 0.14, -w / 2 + 0.4, 3.8, -d / 2 + 0.4, mm.steel, false);
    },
    otable(g, w) {
      cyl(g, w * 0.5, 0.12, 0, 1.75, 0, mm.rattan, 1, 20);
      cyl(g, 0.09, 1.75, 0, 0, 0, mm.charcoal, 1, 8);
    },
    ochair(g, w, d) {
      box(g, w, 0.75, d, 0, 0.5, 0.1, mm.rattan);
      box(g, w, 1.5, 0.45, 0, 1.25, -d / 2 + 0.22, mm.rattan);
      box(g, w - 0.7, 0.3, d - 0.8, 0, 1.25, 0.3, mm.linen, false);
      legs(g, w, d, 0.5, 0.14, 0.12, mm.charcoal);
    },
  };

  const root = new THREE.Group();
  const groups = [];
  (viewer.plan.floors || []).forEach((f) => {
    const list = f.furniture || [];
    if (!list.length) return;
    const fg = new THREE.Group();
    list.forEach((it) => {
      const build = B[it.k];
      if (!build) return;
      const [X, Z] = viewer.px(it.x, it.y);
      const g = new THREE.Group();
      g.position.set(X, 0, Z);
      g.rotation.y = (it.r * Math.PI) / 180;
      build(g, it.w, it.d);
      fg.add(g);
    });
    fg.visible = false;
    viewer.floorGroups[f.id].add(fg);
    groups.push(fg);
  });

  let v = 0;
  let target = 0;
  let last = 0;
  let instant = false;
  const apply = () => {
    const e = v * v * (3 - 2 * v);
    mats.forEach((m) => {
      const base = m.userData.baseOpacity;
      if (v >= 1) {
        m.transparent = m.userData.glass;
        m.opacity = base;
        m.depthWrite = !m.userData.glass;
      } else {
        m.transparent = true;
        m.opacity = base * e;
        m.depthWrite = !m.userData.glass && e > 0.6;
      }
    });
    groups.forEach((g) => { g.scale.y = 0.82 + 0.18 * e; g.visible = v > 0.001; });
  };
  apply();

  return {
    setVisible(on, reduced) {
      target = on ? 1 : 0;
      instant = !!reduced;
      last = 0;
      if (instant) { v = target; apply(); }
    },
    update(now) {
      if (v === target) return false;
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      const step = dt / 420;
      v = target > v ? Math.min(1, v + step) : Math.max(0, v - step);
      apply();
      return true;
    },
  };
}
