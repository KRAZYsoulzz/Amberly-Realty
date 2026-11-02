/**
 * Interactive 3D floor plan (lazy-loaded three.js).
 *
 * The page ships a static <img> of the published floor plan inside
 * `.fp3d`. This module upgrades it: when the section nears the viewport it
 * loads three.js + the traced plan JSON on demand, extrudes the walls, and
 * shows an orbitable model. Original image stays one click away, and
 * visitors who prefer reduced motion start on the image.
 */

const PLAN_LOADERS = import.meta.glob('../data/floorplans/*.json');

const WALL_COLOR = 0x2b4a3a;
const FLOOR_COLOR = 0xe9e1d3;
const GLASS_COLOR = 0xbcd6cc;
const SILL_FT = 3;
const HEAD_FT = 7;

const prefersReducedMotion = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) {
    return false;
  }
}

export function initFloorplans() {
  const roots = document.querySelectorAll('.fp3d[data-plan-id]');
  roots.forEach((root) => new FloorplanViewer(root));
}

class FloorplanViewer {
  constructor(root) {
    this.root = root;
    this.id = root.dataset.planId;
    this.stage = root.querySelector('.fp3d-stage');
    this.mount = root.querySelector('.fp3d-canvas');
    this.img = root.querySelector('.fp3d-image');
    this.status = root.querySelector('.fp3d-status');
    this.modeBtns = [...root.querySelectorAll('[data-mode]')];
    this.floorBtns = [...root.querySelectorAll('[data-floor]')];
    this.rotateBtn = root.querySelector('[data-action="rotate"]');
    this.labelsBtn = root.querySelector('[data-action="labels"]');
    this.resetBtn = root.querySelector('[data-action="reset"]');
    this.zoomInBtn = root.querySelector('[data-action="zoom-in"]');
    this.zoomOutBtn = root.querySelector('[data-action="zoom-out"]');
    this.mode = '2d';
    this.floor = 'all';
    this.visible = false;
    this.loaded = false;
    this.loading = false;
    this.failed = false;
    this.autoRotate = false;
    this.labelsOn = true;
    this.reduced = prefersReducedMotion();

    root.classList.add('fp3d-js');
    root_toggleControls(root, false);
    this.bind();

    if (!webglAvailable()) {
      this.fail('3D view is not supported on this device. The original plan is shown instead.');
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          this.visible = e.isIntersecting;
          if (e.isIntersecting && !this.loaded && !this.loading && !this.reduced && !this.failed) {
            this.load();
          }
        });
      },
      { rootMargin: '300px 0px' }
    );
    io.observe(root);

    if (this.reduced) {
      this.setMode('2d');
      this.setStatus('Reduced motion is on, so the original plan is shown. Choose 3D to explore the model.');
    } else {
      this.setStatus('Loading 3D model\u2026');
      this.root.dataset.state = 'loading';
    }
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = () => {
        this.reduced = mq.matches;
        if (this.reduced) {
          this.setAutoRotate(false);
        }
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
    }
  }

  setStatus(msg) {
    if (this.status) {
      this.status.textContent = msg || '';
      this.status.hidden = !msg;
    }
  }

  fail(msg) {
    this.failed = true;
    this.root.dataset.state = 'failed';
    this.setMode('2d');
    const threeBtn = this.modeBtns.find((b) => b.dataset.mode === '3d');
    if (threeBtn) threeBtn.disabled = true;
    this.setStatus(msg);
  }

  bind() {
    this.modeBtns.forEach((b) =>
      b.addEventListener('click', async () => {
        const m = b.dataset.mode;
        if (m === '3d' && !this.loaded) {
          this.reduced = false; // explicit user choice
          this.setMode('3d');
          await this.load();
        } else {
          this.setMode(m);
        }
      })
    );
    this.floorBtns.forEach((b) =>
      b.addEventListener('click', () => this.setFloor(b.dataset.floor))
    );
    if (this.rotateBtn) {
      this.rotateBtn.addEventListener('click', () => this.setAutoRotate(!this.autoRotate));
    }
    if (this.labelsBtn) {
      this.labelsBtn.addEventListener('click', () => this.setLabels(!this.labelsOn));
    }
    if (this.resetBtn) this.resetBtn.addEventListener('click', () => this.fit(true));
    if (this.zoomInBtn) this.zoomInBtn.addEventListener('click', () => this.zoomBy(0.8));
    if (this.zoomOutBtn) this.zoomOutBtn.addEventListener('click', () => this.zoomBy(1.25));
  }

  setMode(mode) {
    this.mode = mode;
    const is3d = mode === '3d';
    this.root.dataset.mode = mode;
    this.modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    if (this.img) this.img.hidden = is3d && this.loaded;
    if (this.mount) this.mount.hidden = !(is3d && this.loaded);
    root_toggleControls(this.root, is3d && this.loaded);
    if (!is3d) this.setAutoRotate(false);
    if (is3d && this.loaded) {
      this.resize();
      this.setStatus('');
    }
  }

  async load() {
    if (this.loading || this.loaded) return;
    this.loading = true;
    this.root.dataset.state = 'loading';
    this.setStatus('Loading 3D model\u2026');
    try {
      const key = Object.keys(PLAN_LOADERS).find((k) => k.endsWith('/' + this.id + '.json'));
      if (!key) throw new Error('plan data missing');
      const [THREE, controlsMod, labelMod, planMod] = await Promise.all([
        import('three'),
        import('three/addons/controls/OrbitControls.js'),
        import('three/addons/renderers/CSS2DRenderer.js'),
        PLAN_LOADERS[key](),
      ]);
      this.THREE = THREE;
      this.plan = planMod.default || planMod;
      this.buildScene(THREE, controlsMod.OrbitControls, labelMod);
      this.loaded = true;
      this.root.dataset.state = 'ready';
      this.setMode(this.reduced ? this.mode : '3d');
      if (this.mode === '3d') this.fit(false);
      this.start();
    } catch (err) {
      console.warn('[floorplan3d]', err);
      this.fail('The 3D view could not load. The original plan is shown instead.');
    } finally {
      this.loading = false;
    }
  }

  px(x, y) {
    const s = this.plan.scale.pxPerFt;
    return [(x - this.cx) / s, (y - this.cy) / s];
  }

  buildScene(THREE, OrbitControls, labelMod) {
    const plan = this.plan;
    const H = plan.wallHeightFt || 9;
    const s = plan.scale.pxPerFt;

    // Plan centre in image pixels (across all floors)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    plan.floors.forEach((f) => {
      x0 = Math.min(x0, f.bbox[0]); y0 = Math.min(y0, f.bbox[1]);
      x1 = Math.max(x1, f.bbox[2]); y1 = Math.max(y1, f.bbox[3]);
    });
    this.cx = (x0 + x1) / 2;
    this.cy = (y0 + y1) / 2;

    const scene = new THREE.Scene();
    this.scene = scene;

    const wallMat = new THREE.MeshStandardMaterial({ color: WALL_COLOR, roughness: 0.85, metalness: 0 });
    const floorMat = new THREE.MeshStandardMaterial({ color: FLOOR_COLOR, roughness: 1, metalness: 0 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: GLASS_COLOR, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.38, depthWrite: false,
    });

    const makeShape = (poly) => {
      const sh = new THREE.Shape(poly.outer.map(([x, y]) => { const [X, Z] = this.px(x, y); return new THREE.Vector2(X, -Z); }));
      (poly.holes || []).forEach((h) => {
        sh.holes.push(new THREE.Path(h.map(([x, y]) => { const [X, Z] = this.px(x, y); return new THREE.Vector2(X, -Z); })));
      });
      return sh;
    };
    const extrude = (polys, depth, mat, yBase = 0) => {
      const group = new THREE.Group();
      polys.forEach((p) => {
        const geo = new THREE.ExtrudeGeometry(makeShape(p), { depth, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, mat);
        m.position.y = yBase;
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
      });
      return group;
    };

    const wallThickness = Math.max(0.35, 5 / s);
    const box = (a, b, y0f, y1f, mat, thick) => {
      const [ax, az] = this.px(a[0], a[1]);
      const [bx, bz] = this.px(b[0], b[1]);
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) + 0.3;
      const geo = new THREE.BoxGeometry(len, y1f - y0f, thick);
      const m = new THREE.Mesh(geo, mat);
      m.position.set((ax + bx) / 2, (y0f + y1f) / 2, (az + bz) / 2);
      m.rotation.y = -Math.atan2(dz, dx);
      m.castShadow = mat !== glassMat;
      m.receiveShadow = true;
      return m;
    };

    this.floorGroups = {};
    this.labelObjs = [];
    const { CSS2DObject } = labelMod;

    plan.floors.forEach((f) => {
      const g = new THREE.Group();
      g.userData.bbox = f.bbox;
      // Floor slab (a little below y=0 so walls sit on it)
      g.add(extrude(f.floor, 0.3, floorMat, -0.3));
      g.add(extrude(f.walls, H, wallMat, 0));
      (f.windows || []).forEach((w) => {
        g.add(box(w.a, w.b, 0, SILL_FT, wallMat, wallThickness));
        g.add(box(w.a, w.b, HEAD_FT, H, wallMat, wallThickness));
        g.add(box(w.a, w.b, SILL_FT, HEAD_FT, glassMat, 0.12));
      });
      (f.doors || []).forEach((d) => {
        g.add(box(d.a, d.b, 7, H, wallMat, wallThickness)); // header above the opening
      });
      (f.rails || []).forEach((r) => {
        g.add(box(r.a, r.b, 0, 3.4, glassMat, 0.12));
        g.add(box(r.a, r.b, 3.3, 3.5, wallMat, 0.2));
      });
      (f.rooms || []).forEach((r) => {
        const el = document.createElement('div');
        el.className = 'fp3d-label';
        const n = document.createElement('span');
        n.className = 'fp3d-label-name';
        n.textContent = r.label;
        el.appendChild(n);
        if (r.dims) {
          const d = document.createElement('span');
          d.className = 'fp3d-label-dims';
          d.textContent = r.dims.replace(' x ', ' \u00d7 ');
          el.appendChild(d);
        }
        const obj = new CSS2DObject(el);
        const [X, Z] = this.px(r.x, r.y);
        obj.position.set(X, 0.6, Z);
        g.add(obj);
        const mm = (r.dims || '').match(/(\d+)'(\d+)"\s*x\s*(\d+)'(\d+)"/);
        obj.userData.area = mm ? (+mm[1] + mm[2] / 12) * (+mm[3] + mm[4] / 12) : 0;
        obj.userData.floorId = f.id;
        this.labelObjs.push(obj);
      });
      scene.add(g);
      this.floorGroups[f.id] = g;
    });

    // Lights
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cdbb, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    const span = Math.max(x1 - x0, y1 - y0) / s;
    sun.position.set(-span * 0.6, span * 1.1, span * 0.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    const ext = span * 0.75;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = span * 4;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 4;
    scene.add(sun);

    // Renderers
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
        renderer.domElement.className = 'fp3d-gl';
    this.mount.appendChild(renderer.domElement);
    const labelRenderer = new labelMod.CSS2DRenderer();
    labelRenderer.domElement.className = 'fp3d-labels';
    labelRenderer.domElement.style.pointerEvents = 'none';
    this.mount.appendChild(labelRenderer.domElement);
    this.renderer = renderer;
    this.labelRenderer = labelRenderer;

    const camera = new THREE.PerspectiveCamera(32, 1, 1, 2000);
    this.camera = camera;
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !this.reduced;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minPolarAngle = 0.05;
    controls.screenSpacePanning = false;
    controls.autoRotateSpeed = 1.4;
    controls.listenToKeyEvents(this.mount);
    this.controls = controls;

    // Wheel zoom only after the visitor opts in (click) or uses Ctrl/Cmd, so
    // the page keeps scrolling normally when the pointer drifts over the model.
    this.mount.addEventListener(
      'wheel',
      (e) => {
        if (!(e.ctrlKey || e.metaKey || this.mount.dataset.active === '1')) e.stopPropagation();
      },
      { capture: true, passive: true }
    );
    this.mount.addEventListener('pointerdown', () => { this.mount.dataset.active = '1'; });
    this.mount.addEventListener('pointerleave', () => { this.mount.dataset.active = '0'; });
    this.mount.addEventListener('blur', () => { this.mount.dataset.active = '0'; });
    this.mount.addEventListener('keydown', (e) => {
      if (e.key === '+' || e.key === '=') { this.zoomBy(0.85); e.preventDefault(); }
      else if (e.key === '-' || e.key === '_') { this.zoomBy(1.18); e.preventDefault(); }
    });

    this.maxPan = 1;
    this.controls.addEventListener('change', () => { this.clampTarget(); this._declutter = true; });

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.mount);
    this.resize();
    this.setFloor('all', true);
    this.setLabels(true);
  }

  floorBounds() {
    const s = this.plan.scale.pxPerFt;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    this.plan.floors.forEach((f) => {
      if (this.floor !== 'all' && f.id !== this.floor) return;
      x0 = Math.min(x0, f.bbox[0]); y0 = Math.min(y0, f.bbox[1]);
      x1 = Math.max(x1, f.bbox[2]); y1 = Math.max(y1, f.bbox[3]);
    });
    const [ax, az] = this.px(x0, y0);
    const [bx, bz] = this.px(x1, y1);
    return { minX: ax, maxX: bx, minZ: az, maxZ: bz, cx: (ax + bx) / 2, cz: (az + bz) / 2, w: bx - ax, d: bz - az, s };
  }

  clampTarget() {
    if (!this.bounds) return;
    const b = this.bounds;
    const t = this.controls.target;
    const pad = Math.max(b.w, b.d) * 0.15;
    t.x = Math.min(Math.max(t.x, b.minX - pad), b.maxX + pad);
    t.z = Math.min(Math.max(t.z, b.minZ - pad), b.maxZ + pad);
    t.y = Math.min(Math.max(t.y, 0), 9);
  }

  fit() {
    if (!this.camera) return;
    const THREE = this.THREE;
    const b = this.floorBounds();
    this.bounds = b;
    const polar = THREE.MathUtils.degToRad(46);
    // Turn the model so its long side runs across the (usually wider) stage.
    const longZ = b.d > b.w;
    const wide = this.camera.aspect >= 1;
    const az = THREE.MathUtils.degToRad(longZ === wide ? 62 : 24);
    const dir = new THREE.Vector3(
      Math.sin(polar) * Math.sin(az),
      Math.cos(polar),
      Math.sin(polar) * Math.cos(az)
    );
    const target = new THREE.Vector3(b.cx, 2, b.cz);
    const H = this.plan.wallHeightFt || 9;
    const corners = [];
    for (const x of [b.minX, b.maxX]) for (const z of [b.minZ, b.maxZ]) for (const y of [0, H]) corners.push(new THREE.Vector3(x, y, z));
    let dist = Math.hypot(b.w, b.d) * 2;
    this.camera.near = 1;
    this.camera.far = 5000;
    this.camera.updateProjectionMatrix();
    for (let i = 0; i < 12; i++) {
      this.camera.position.copy(target).addScaledVector(dir, dist);
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld(true);
      let m = 0;
      corners.forEach((c) => {
        const p = c.clone().project(this.camera);
        m = Math.max(m, Math.abs(p.x), Math.abs(p.y));
      });
      dist *= Math.max(0.2, m / 0.9);
    }
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.controls.minDistance = Math.max(12, dist * 0.2);
    this.controls.maxDistance = dist * 2.2;
    this.camera.near = Math.max(0.5, dist / 100);
    this.camera.far = dist * 6;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(target);
    this.controls.update();
  }

  zoomBy(factor) {
    if (!this.controls) return;
    const c = this.controls;
    const off = this.camera.position.clone().sub(c.target);
    const len = Math.min(Math.max(off.length() * factor, c.minDistance), c.maxDistance);
    off.setLength(len);
    this.camera.position.copy(c.target).add(off);
    c.update();
  }

  setFloor(id, silent) {
    this.floor = id;
    this.floorBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.floor === id)));
    if (!this.floorGroups) return;
    Object.entries(this.floorGroups).forEach(([fid, g]) => {
      g.visible = id === 'all' || fid === id;
    });
    this.labelObjs.forEach((o) => { o.visible = id === 'all' || o.userData.floorId === id; });
    this._declutter = true;
    this.fit(!silent);
  }

  setAutoRotate(on) {
    this.autoRotate = !!on && !this.reduced;
    if (this.controls) this.controls.autoRotate = this.autoRotate;
    if (this.rotateBtn) this.rotateBtn.setAttribute('aria-pressed', String(this.autoRotate));
  }

  setLabels(on) {
    this.labelsOn = on;
    if (this.labelsBtn) this.labelsBtn.setAttribute('aria-pressed', String(on));
    if (this.labelRenderer) this.labelRenderer.domElement.style.display = on ? '' : 'none';
    this._declutter = true;
  }

  resize() {
    if (!this.renderer || !this.mount) return;
    const w = this.mount.clientWidth;
    const h = this.mount.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this._fitted || (this._lastAspect && Math.abs(this._lastAspect - this.camera.aspect) > 0.4)) { this._fitted = true; this.fit(false); }
    this._lastAspect = this.camera.aspect;
    this._declutter = true;
    this.renderOnce();
  }

  renderOnce() {
    if (!this.renderer) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    if (this._declutter) { this._declutter = false; this.declutterLabels(); }
  }

  /** Hide labels that would overlap a bigger room's label; zooming in reveals them. */
  declutterLabels() {
    if (!this.labelsOn) return;
    const placed = [];
    const objs = this.labelObjs.filter((o) => o.visible).sort((a, b) => b.userData.area - a.userData.area);
    objs.forEach((o) => { o.element.style.visibility = 'visible'; });
    objs.forEach((o) => {
      const el = o.element;
      if (el.style.display === 'none') return;
      const r = el.getBoundingClientRect();
      const hit = placed.some((p) => r.left < p.right + 3 && r.right > p.left - 3 && r.top < p.bottom + 2 && r.bottom > p.top - 2);
      if (hit) el.style.visibility = 'hidden';
      else placed.push(r);
    });
  }

  start() {
    if (this._running) return;
    this._running = true;
    const tick = () => {
      requestAnimationFrame(tick);
      if (!this.visible || this.mode !== '3d' || document.hidden) return;
      this.renderOnce();
    };
    tick();
  }
}

function root_toggleControls(root, enabled) {
  root.querySelectorAll('[data-needs-3d]').forEach((el) => {
    el.disabled = !enabled;
  });
}

