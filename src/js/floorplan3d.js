/**
 * Interactive 3D floor plan (lazy-loaded three.js).
 *
 * The page ships a static <img> of the published floor plan inside `.fp3d`.
 * This module upgrades it: when the section nears the viewport it loads
 * three.js + the traced plan JSON on demand and builds a small architectural
 * "dollhouse": thin walls with light caps, tinted floors per room type,
 * glass window insets, stair and fireplace blocks, and baked contact shadows.
 * Tap or hover a room to see its name and printed size in the info chip under
 * the canvas; the original image stays one click away, and visitors who prefer
 * reduced motion start on the image.
 */

const PLAN_LOADERS = import.meta.glob('../data/floorplans/*.json');

const COLORS = {
  cap: 0xf8f4ec, // wall tops
  side: 0xcfc5b5, // wall faces
  plinth: 0xb7ab98,
  base: 0xd9c9ad,
  glass: 0x8fc4dd,
  frame: 0xf3efe7,
  stone: 0x9b9086,
  stoneCap: 0xc4b9ac,
  accent: 0x20382b,
  accentWarm: 0xa44222,
};

const FLOOR_KIND = {
  wood: 0xdcc6a2,
  tile: 0xe6dfd2,
  bath: 0xd5e0dc,
  carpet: 0xe3d3b9,
  porch: 0xbdb19c,
  void: 0xa99e8d,
};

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
    if (typeof location !== 'undefined' && /fpdebug/.test(location.search)) root.__fp = this;
    this.id = root.dataset.planId;
    this.stage = root.querySelector('.fp3d-stage');
    this.mount = root.querySelector('.fp3d-canvas');
    this.img = root.querySelector('.fp3d-image');
    this.status = root.querySelector('.fp3d-status');
    this.chip = root.querySelector('.fp3d-chip');
    this.chipName = root.querySelector('.fp3d-chip-name');
    this.chipDims = root.querySelector('.fp3d-chip-dims');
    this.modeBtns = [...root.querySelectorAll('[data-mode]')];
    this.floorBtns = [...root.querySelectorAll('[data-floor]')];
    this.rotateBtn = root.querySelector('[data-action="rotate"]');
    this.labelsBtn = root.querySelector('[data-action="labels"]');
    this.resetBtn = root.querySelector('[data-action="reset"]');
    this.zoomInBtn = root.querySelector('[data-action="zoom-in"]');
    this.zoomOutBtn = root.querySelector('[data-action="zoom-out"]');
    this.prevBtn = root.querySelector('[data-action="room-prev"]');
    this.nextBtn = root.querySelector('[data-action="room-next"]');
    this.furnishBtn = root.querySelector('[data-action="furnish"]');
    this.note = root.querySelector('.fp3d-note');
    this.furnishOn = false;
    this.mode = '2d';
    this.floor = 'all';
    this.visible = false;
    this.loaded = false;
    this.loading = false;
    this.failed = false;
    this.autoRotate = false;
    this.labelsOn = false;
    this.selected = null;
    this.hovered = null;
    this.dirty = true;
    this.reduced = prefersReducedMotion();

    root.classList.add('fp3d-js');
    toggleControls(root, false);
    this.bind();

    if (!webglAvailable()) {
      this.fail('3D view is not supported on this device. The original plan is shown instead.');
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          this.visible = e.isIntersecting;
          if (e.isIntersecting) this.dirty = true;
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
        if (this.reduced) this.setAutoRotate(false);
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
    this.floorBtns.forEach((b) => b.addEventListener('click', () => this.setFloor(b.dataset.floor)));
    if (this.rotateBtn) this.rotateBtn.addEventListener('click', () => this.setAutoRotate(!this.autoRotate));
    if (this.labelsBtn) this.labelsBtn.addEventListener('click', () => this.setLabels(!this.labelsOn));
    if (this.resetBtn) this.resetBtn.addEventListener('click', () => { this.select(null); this.fit(true); });
    if (this.zoomInBtn) this.zoomInBtn.addEventListener('click', () => this.zoomBy(0.8));
    if (this.zoomOutBtn) this.zoomOutBtn.addEventListener('click', () => this.zoomBy(1.25));
    if (this.furnishBtn) this.furnishBtn.addEventListener('click', () => this.setFurnish(!this.furnishOn));
    if (this.prevBtn) this.prevBtn.addEventListener('click', () => this.stepRoom(-1));
    if (this.nextBtn) this.nextBtn.addEventListener('click', () => this.stepRoom(1));
  }

  setMode(mode) {
    this.mode = mode;
    const is3d = mode === '3d';
    this.root.dataset.mode = mode;
    this.modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    if (this.img) this.img.hidden = is3d && this.loaded;
    if (this.mount) this.mount.hidden = !(is3d && this.loaded);
    toggleControls(this.root, is3d && this.loaded);
    if (!is3d) this.setAutoRotate(false);
    if (is3d && this.loaded) {
      this.resize();
      this.setStatus('');
      this.dirty = true;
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
      const [THREE, controlsMod, planMod] = await Promise.all([
        import('three'),
        import('three/addons/controls/OrbitControls.js'),
        PLAN_LOADERS[key](),
      ]);
      this.THREE = THREE;
      this.plan = planMod.default || planMod;
      this.buildScene(THREE, controlsMod.OrbitControls);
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

  /** Contact shadows along the walls, baked into one soft gradient texture (no stepped rings). */
  bakeAO(THREE, f) {
    if (!f.ao || !f.ao.length || typeof document === 'undefined') return null;
    const s = this.plan.scale.pxPerFt;
    const pad = 3 * s;
    const bx0 = f.bbox[0] - pad, by0 = f.bbox[1] - pad;
    const bw = f.bbox[2] - f.bbox[0] + 2 * pad, bh = f.bbox[3] - f.bbox[1] + 2 * pad;
    const k = Math.min(2, 1400 / Math.max(bw, bh));
    const cw = Math.max(8, Math.ceil(bw * k)), ch = Math.max(8, Math.ceil(bh * k));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d');
    const trace = (polys) => {
      ctx.beginPath();
      polys.forEach((p) => {
        [p.outer, ...(p.holes || [])].forEach((ring) => {
          ring.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo']((x - bx0) * k, (y - by0) * k));
          ctx.closePath();
        });
      });
    };
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    f.ao.forEach((level) => { trace(level); ctx.fill('evenodd'); });
    // blur the alpha channel (3 box passes ~ gaussian)
    const img = ctx.getImageData(0, 0, cw, ch);
    const a = new Float32Array(cw * ch);
    for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3];
    const tmp = new Float32Array(a.length);
    const r = Math.max(1, Math.round(0.55 * s * k));
    const pass = (src, dst, n, stride, lines, lineStride) => {
      for (let l = 0; l < lines; l++) {
        const base = l * lineStride;
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += src[base + Math.min(n - 1, Math.max(0, i)) * stride];
        for (let i = 0; i < n; i++) {
          dst[base + i * stride] = sum / (2 * r + 1);
          sum += src[base + Math.min(n - 1, i + r + 1) * stride] - src[base + Math.max(0, i - r) * stride];
        }
      }
    };
    for (let it = 0; it < 3; it++) {
      pass(a, tmp, cw, 1, ch, cw);
      pass(tmp, a, ch, cw, cw, 1);
    }
    for (let i = 0; i < a.length; i++) {
      img.data[i * 4] = 42; img.data[i * 4 + 1] = 28; img.data[i * 4 + 2] = 16;
      img.data[i * 4 + 3] = Math.min(255, Math.round(a[i]));
    }
    ctx.putImageData(img, 0, 0);
    // keep the shadow inside the floor outline
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = '#000';
    trace(f.floor || []);
    ctx.fill('evenodd');
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const geo = new THREE.PlaneGeometry(bw / s, bh / s);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    const [cx, cz] = this.px(bx0 + bw / 2, by0 + bh / 2);
    m.position.set(cx, 0.02, cz);
    m.renderOrder = 2;
    return m;
  }

  buildScene(THREE, OrbitControls) {
    const plan = this.plan;
    const s = plan.scale.pxPerFt;
    const H = plan.displayHeightFt || 5.2; // cutaway so every room stays visible
    this.H = H;

    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    plan.floors.forEach((f) => {
      x0 = Math.min(x0, f.bbox[0]); y0 = Math.min(y0, f.bbox[1]);
      x1 = Math.max(x1, f.bbox[2]); y1 = Math.max(y1, f.bbox[3]);
    });
    this.cx = (x0 + x1) / 2;
    this.cy = (y0 + y1) / 2;

    const scene = new THREE.Scene();
    this.scene = scene;

    const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...extra });
    const capMat = std(COLORS.cap, { roughness: 0.8 });
    const sideMat = std(COLORS.side);
    const wallMats = [capMat, sideMat]; // ExtrudeGeometry: 0 = top/bottom, 1 = sides
    const boxMats = [sideMat, sideMat, capMat, sideMat, sideMat, sideMat]; // px nx py ny pz nz
    const stoneMats = [std(COLORS.stone), std(COLORS.stone), std(COLORS.stoneCap), std(COLORS.stone), std(COLORS.stone), std(COLORS.stone)];
    const frameMat = std(COLORS.frame, { roughness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: COLORS.glass, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false,
    });
    const aoMat = (o) => new THREE.MeshBasicMaterial({
      color: 0x2a1c10, transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mats = { capMat, sideMat, glassMat };

    const pts = (ring) => ring.map(([x, y]) => { const [X, Z] = this.px(x, y); return new THREE.Vector2(X, -Z); });
    const makeShape = (poly) => {
      const sh = new THREE.Shape(pts(poly.outer));
      (poly.holes || []).forEach((h) => sh.holes.push(new THREE.Path(pts(h))));
      return sh;
    };
    const flat = (polys, mat, y, order) => {
      const g = new THREE.Group();
      polys.forEach((p) => {
        const geo = new THREE.ShapeGeometry(makeShape(p));
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, mat);
        m.position.y = y;
        m.renderOrder = order || 0;
        m.receiveShadow = true;
        g.add(m);
      });
      return g;
    };
    const extrude = (polys, depth, mats, yBase) => {
      const g = new THREE.Group();
      polys.forEach((p) => {
        const geo = new THREE.ExtrudeGeometry(makeShape(p), { depth, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, mats);
        m.position.y = yBase;
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      });
      return g;
    };

    const wallT = 0.42;
    const seg = (a, b, yA, yB, mats, thick, ext = 0.12) => {
      const [ax, az] = this.px(a[0], a[1]);
      const [bx, bz] = this.px(b[0], b[1]);
      const dx = bx - ax, dz = bz - az;
      const geo = new THREE.BoxGeometry(Math.hypot(dx, dz) + ext, yB - yA, thick);
      const m = new THREE.Mesh(geo, mats);
      m.position.set((ax + bx) / 2, (yA + yB) / 2, (az + bz) / 2);
      m.rotation.y = -Math.atan2(dz, dz === 0 && dx === 0 ? 1 : dx);
      m.castShadow = mats !== glassMat;
      m.receiveShadow = true;
      return m;
    };
    const rectBox = (r, yA, yB, mats) => {
      const [ax, az] = this.px(r[0], r[1]);
      const [bx, bz] = this.px(r[2], r[3]);
      const geo = new THREE.BoxGeometry(Math.abs(bx - ax), yB - yA, Math.abs(bz - az));
      const m = new THREE.Mesh(geo, mats);
      m.position.set((ax + bx) / 2, (yA + yB) / 2, (az + bz) / 2);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };

    this.floorGroups = {};
    this.roomMeshes = [];
    this.pickables = [];
    this.rooms = [];
    const sill = H * 0.33;
    const head = H * 0.78;

    plan.floors.forEach((f) => {
      const g = new THREE.Group();
      g.userData.bbox = f.bbox;

      // Plinth slab, then a tinted flat plane per room on top of it.
      g.add(extrude(f.floor, 0.5, [std(COLORS.base), std(COLORS.plinth)], -0.52));
      (f.rooms || []).forEach((r, i) => {
        if (!r.poly || r.poly.length < 3) return;
        const shape = new THREE.Shape(pts(r.poly));
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);
        const base = new THREE.Color(FLOOR_KIND[r.kind] || FLOOR_KIND.wood);
        const mat = std(base, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -(i + 1) });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = -0.01;
        mesh.receiveShadow = true;
        const room = {
          mesh, base, floorId: f.id, label: r.label, dims: (r.dims || '').replace(' x ', ' \u00d7 '),
          x: r.x, y: r.y, lp: r.lp, lpf: r.lpf, area: r.areaPx || 0, poly: r.poly, kind: r.kind, hl: null,
        };
        mesh.userData.room = room;
        this.rooms.push(room);
        this.roomMeshes.push(mesh);
        g.add(mesh);
      });

      // Contact shadows around the walls (baked soft rings)
      const ao = this.bakeAO(THREE, f);
      if (ao) g.add(ao);

      const walls = extrude(f.walls, H, wallMats, 0);
      g.add(walls);
      walls.children.forEach((m) => this.pickables.push(m));

      (f.windows || []).forEach((w) => {
        g.add(seg(w.a, w.b, 0, sill, boxMats, wallT));
        if (H > head + 0.3) g.add(seg(w.a, w.b, head, H, boxMats, wallT));
        g.add(seg(w.a, w.b, sill, head, glassMat, 0.1, 0));
        // slim frame + sill ledge for a crisp inset
        g.add(seg(w.a, w.b, sill - 0.02, sill + 0.12, frameMat, wallT + 0.22, 0));
        g.add(seg(w.a, w.b, head - 0.08, head, frameMat, 0.16, 0));
      });
      (f.doors || []).forEach((d) => {
        if (H > 7.3) g.add(seg(d.a, d.b, 7, H, boxMats, wallT));
      });
      (f.rails || []).forEach((r) => {
        g.add(seg(r.a, r.b, 0, Math.min(3.2, H - 0.4), glassMat, 0.08, 0));
        g.add(seg(r.a, r.b, Math.min(3.2, H - 0.4), Math.min(3.4, H - 0.2), frameMat, 0.22));
      });

      (f.features || []).forEach((ft) => {
        const r = ft.rect;
        if (ft.type === 'fireplace') {
          const body = rectBox(r, 0, Math.min(5, H - 1), stoneMats);
          g.add(body);
          const hearth = rectBox([r[0] - 3, r[1] - 3, r[2] + 3, r[3] + 3], 0, 0.25, stoneMats);
          hearth.castShadow = false;
          g.add(hearth);
          return;
        }
        // stair / steps: a solid stack of treads rising toward ft.rise
        const n = ft.steps || 4;
        const riser = ft.type === 'stairs' ? 0.62 : 0.5;
        const [x0f, z0f] = this.px(r[0], r[1]);
        const [x1f, z1f] = this.px(r[2], r[3]);
        const dir = ft.rise;
        const alongX = dir === 'e' || dir === 'w';
        const len = alongX ? Math.abs(x1f - x0f) : Math.abs(z1f - z0f);
        const wid = alongX ? Math.abs(z1f - z0f) : Math.abs(x1f - x0f);
        const tread = len / n;
        for (let i = 0; i < n; i++) {
          const h = (i + 1) * riser;
          const geo = new THREE.BoxGeometry(alongX ? tread : wid, h, alongX ? wid : tread);
          const m = new THREE.Mesh(geo, boxMats);
          const t = (i + 0.5) * tread; // distance from the low end
          let px = (x0f + x1f) / 2, pz = (z0f + z1f) / 2;
          if (dir === 'n') pz = Math.max(z0f, z1f) - t;
          if (dir === 's') pz = Math.min(z0f, z1f) + t;
          if (dir === 'e') px = Math.min(x0f, x1f) + t;
          if (dir === 'w') px = Math.max(x0f, x1f) - t;
          m.position.set(px, h / 2, pz);
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
        }
      });

      scene.add(g);
      this.floorGroups[f.id] = g;
    });

    // Lighting: soft sky/ground fill plus one gentle shadow-casting key light
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd6c8b0, 1.9));
    const sun = new THREE.DirectionalLight(0xfff6e8, 0.85);
    const span = Math.max(x1 - x0, y1 - y0) / s;
    sun.position.set(-span * 0.55, span * 1.2, span * 0.45);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    const ext = span * 1.1;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = span * 4;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 5;
    scene.add(sun);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.domElement.className = 'fp3d-gl';
    this.mount.appendChild(renderer.domElement);
    this.renderer = renderer;

    const camera = new THREE.PerspectiveCamera(30, 1, 1, 2000);
    this.camera = camera;
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !this.reduced;
    controls.dampingFactor = 0.09;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minPolarAngle = 0.15;
    controls.screenSpacePanning = false;
    controls.autoRotateSpeed = 1.2;
    controls.listenToKeyEvents(this.mount);
    controls.addEventListener('change', () => { this.clampTarget(); this.dirty = true; });
    this.controls = controls;

    // Wheel zoom only after the visitor opts in (click) or uses Ctrl/Cmd, so
    // the page keeps scrolling normally when the pointer drifts over the model.
    this.mount.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey || this.mount.dataset.active === '1')) e.stopPropagation();
    }, { capture: true, passive: true });
    this.mount.addEventListener('pointerleave', () => { this.mount.dataset.active = '0'; this.setHover(null); });
    this.mount.addEventListener('blur', () => { this.mount.dataset.active = '0'; });
    this.mount.addEventListener('keydown', (e) => {
      if (e.key === '+' || e.key === '=') { this.zoomBy(0.85); e.preventDefault(); }
      else if (e.key === '-' || e.key === '_') { this.zoomBy(1.18); e.preventDefault(); }
    });

    // Tap / click picks a room; hover (mouse) previews it.
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    let down = null;
    const el = renderer.domElement;
    el.addEventListener('pointerdown', (e) => {
      this.mount.dataset.active = '1';
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    el.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 700;
      down = null;
      if (moved < 6 && quick && e.button === 0) {
        const hit = this.pick(e.clientX, e.clientY);
        if (hit === undefined) return; // clicked a wall: ignore
        this.select(hit && hit === this.selected ? null : hit);
      }
    });
    let raf = 0;
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      if (raf) return;
      const cx = e.clientX, cy = e.clientY;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const hit = this.pick(cx, cy);
        this.setHover(hit || null);
      });
    });

    this.maxPan = 1;
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.mount);
    this.resize();
    this.setFloor('all', true);
    this.updateChip();
  }

  /** Returns a room, null (background / nothing), or undefined (a wall blocked the ray). */
  pick(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const live = (o) => this.floor === 'all' || o.parent?.parent === this.floorGroups[this.floor] || o.parent === this.floorGroups[this.floor];
    const rooms = this.roomMeshes.filter((m) => this.floor === 'all' || m.userData.room.floorId === this.floor);
    const walls = this.pickables.filter(live);
    const hits = this.raycaster.intersectObjects([...rooms, ...walls], false);
    if (!hits.length) return null;
    const first = hits[0].object;
    if (first.userData.room) return first.userData.room;
    return undefined;
  }

  setHover(room) {
    if (room === this.hovered) return;
    this.hovered = room;
    this.paint();
    this.updateChip();
  }

  select(room) {
    this.selected = room || null;
    this.paint();
    this.updateChip();
  }

  /** Soft tint + thin outline over the active room (the floor itself is never darkened). */
  paint() {
    const active = this.hovered || this.selected;
    this.rooms.forEach((r) => {
      if (r === active) {
        if (!r.hl) this.buildHighlight(r);
        if (!r.hl.on) { r.hl.on = true; r.hl.t0 = performance.now(); r.hl.k = 0; r.hl.group.visible = true; }
      } else if (r.hl && r.hl.on) {
        r.hl.on = false; r.hl.k = 0; r.hl.group.visible = false;
        this.applyHighlight(r.hl, 0);
      }
    });
    this.updateLabels();
    this.dirty = true;
  }

  buildHighlight(r) {
    const THREE = this.THREE;
    const group = new THREE.Group();
    const mat = (o) => new THREE.MeshBasicMaterial({
      color: 0x4fae85, transparent: true, opacity: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40, ...o,
    });
    const fill = new THREE.Mesh(r.mesh.geometry, mat());
    fill.position.y = 0.036;
    fill.renderOrder = 3;
    // Outline: one thin flat quad per edge, joined at the corners.
    const w = 0.65;
    const v = [];
    const P = r.poly.map(([x, y]) => this.px(x, y));
    for (let i = 0; i < P.length; i++) {
      const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
      const dx = Math.abs(bx - ax) > 1e-6;
      const [qx0, qx1, qz0, qz1] = dx
        ? [Math.min(ax, bx) - w / 2, Math.max(ax, bx) + w / 2, az - w / 2, az + w / 2]
        : [ax - w / 2, ax + w / 2, Math.min(az, bz) - w / 2, Math.max(az, bz) + w / 2];
      v.push(qx0, 0, qz0, qx1, 0, qz0, qx1, 0, qz1, qx0, 0, qz0, qx1, 0, qz1, qx0, 0, qz1);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const line = new THREE.Mesh(lg, mat({ polygonOffsetUnits: -44, color: COLORS.accent, depthTest: false, side: THREE.DoubleSide }));
    line.position.y = 0.042;
    line.renderOrder = 6;
    group.add(fill, line);
    this.floorGroups[r.floorId].add(group);
    r.hl = { group, fill, line, on: false, k: 0, t0: 0 };
    group.visible = false;
  }

  applyHighlight(hl, k) {
    hl.fill.material.opacity = 0.5 * k;
    hl.line.material.opacity = 0.9 * k;
  }

  /** Advance the highlight fade-in; returns true while animating. */
  stepFade(now) {
    let busy = false;
    for (const r of this.rooms) {
      const hl = r.hl;
      if (!hl || !hl.on || hl.k >= 1) continue;
      const t = this.reduced ? 1 : Math.min(1, (now - hl.t0) / 220);
      hl.k = 1 - Math.pow(1 - t, 3);
      this.applyHighlight(hl, hl.k);
      busy = true; // render this frame, including the final one at full opacity
    }
    return busy;
  }

  updateChip() {
    if (!this.chip) return;
    const r = this.hovered || this.selected;
    this.chip.dataset.active = r ? '1' : '0';
    if (r) {
      this.chipName.textContent = r.label;
      this.chipDims.textContent = r.dims;
      this.chipDims.hidden = !r.dims;
    } else {
      this.chipName.textContent = 'Tap a room for its name and size';
      this.chipDims.textContent = '';
      this.chipDims.hidden = true;
    }
  }

  stepRoom(dir) {
    const list = this.rooms.filter((r) => this.floor === 'all' || r.floorId === this.floor);
    if (!list.length) return;
    const i = list.indexOf(this.selected);
    const next = list[(i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length)];
    this.hovered = null;
    this.select(next);
  }

  /** On a near-square stage, stack the floors vertically in the "All" view so they fill it. */
  layoutFloors() {
    if (!this.floorGroups || !this.camera) return;
    const fl = this.plan.floors;
    const s = this.plan.scale.pxPerFt;
    const stack = this.floor === 'all' && fl.length > 1 && this.camera.aspect < 1.3;
    this.stacked = stack;
    let bottom = 0;
    fl.forEach((f, i) => {
      const g = this.floorGroups[f.id];
      if (!g) return;
      if (!stack || i === 0) {
        g.position.set(0, 0, 0);
        bottom = f.bbox[3];
        return;
      }
      const gap = 5 * s;
      const dz = (bottom + gap - f.bbox[1]) / s;
      const dx = ((fl[0].bbox[0] + fl[0].bbox[2]) - (f.bbox[0] + f.bbox[2])) / 2 / s;
      g.position.set(dx, 0, dz);
      bottom = f.bbox[3] + dz * s;
    });
  }

  floorBounds() {
    const s = this.plan.scale.pxPerFt;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    this.plan.floors.forEach((f) => {
      if (this.floor !== 'all' && f.id !== this.floor) return;
      const g = this.floorGroups && this.floorGroups[f.id];
      const ox = g ? g.position.x : 0, oz = g ? g.position.z : 0;
      const [ax, az] = this.px(f.bbox[0], f.bbox[1]);
      const [bx, bz] = this.px(f.bbox[2], f.bbox[3]);
      minX = Math.min(minX, ax + ox); minZ = Math.min(minZ, az + oz);
      maxX = Math.max(maxX, bx + ox); maxZ = Math.max(maxZ, bz + oz);
    });
    return { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ, s };
  }

  clampTarget() {
    if (!this.bounds) return;
    const b = this.bounds;
    const t = this.controls.target;
    const pad = Math.max(b.w, b.d) * 0.18;
    t.x = Math.min(Math.max(t.x, b.minX - pad), b.maxX + pad);
    t.z = Math.min(Math.max(t.z, b.minZ - pad), b.maxZ + pad);
    t.y = 0;
  }

  /** Frame the visible floor(s): low dollhouse angle, centred and fully inside the stage. */
  fit() {
    if (!this.camera) return;
    const THREE = this.THREE;
    const cam = this.camera;
    this.layoutFloors();
    const b = this.floorBounds();
    this.bounds = b;
    const polar = THREE.MathUtils.degToRad(54);
    const longZ = b.d > b.w;
    const wide = this.stacked ? false : cam.aspect >= 1;
    // Turn the model so its long side runs along the stage's long side.
    const az = THREE.MathUtils.degToRad(this.stacked ? 8 : longZ === wide ? 58 : 22);
    const dir = new THREE.Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az));
    const corners = [];
    for (const x of [b.minX, b.maxX]) for (const z of [b.minZ, b.maxZ]) for (const y of [-0.5, this.H]) corners.push(new THREE.Vector3(x, y, z));
    const target = new THREE.Vector3(b.cx, 0, b.cz);
    const margin = 0.86;
    let dist = Math.hypot(b.w, b.d) * 2;
    cam.near = 1; cam.far = 5000; cam.updateProjectionMatrix();
    const right = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      cam.position.copy(target).addScaledVector(dir, dist);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
      corners.forEach((c) => {
        const p = c.clone().project(cam);
        mnx = Math.min(mnx, p.x); mxx = Math.max(mxx, p.x); mny = Math.min(mny, p.y); mxy = Math.max(mxy, p.y);
      });
      const ext = Math.max((mxx - mnx) / 2, (mxy - mny) / 2);
      dist *= Math.max(0.3, ext / margin);
      // re-centre on the ground plane
      const mx = (mxx + mnx) / 2, my = (mxy + mny) / 2;
      const halfH = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      right.setFromMatrixColumn(cam.matrixWorld, 0); right.y = 0; right.normalize();
      fwd.copy(dir).negate(); fwd.y = 0; fwd.normalize();
      target.addScaledVector(right, mx * halfH * cam.aspect * 0.85);
      target.addScaledVector(fwd, (my * halfH * 0.85) / Math.max(0.35, Math.cos(polar)));
    }
    cam.position.copy(target).addScaledVector(dir, dist);
    this.controls.minDistance = Math.max(10, dist * 0.22);
    this.controls.maxDistance = dist * 2.2;
    cam.near = Math.max(0.5, dist / 100);
    cam.far = dist * 6;
    cam.updateProjectionMatrix();
    this.controls.target.copy(target);
    this.controls.update();
    this.dirty = true;
  }

  zoomBy(factor) {
    if (!this.controls) return;
    const c = this.controls;
    const off = this.camera.position.clone().sub(c.target);
    const len = Math.min(Math.max(off.length() * factor, c.minDistance), c.maxDistance);
    off.setLength(len);
    this.camera.position.copy(c.target).add(off);
    c.update();
    this.dirty = true;
  }

  setFloor(id, silent) {
    this.floor = id;
    this.floorBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.floor === id)));
    if (!this.floorGroups) return;
    Object.entries(this.floorGroups).forEach(([fid, g]) => { g.visible = id === 'all' || fid === id; });
    if (this.selected && id !== 'all' && this.selected.floorId !== id) this.select(null);
    this.hovered = null;
    this.fit(!silent);
  }

  setAutoRotate(on) {
    this.autoRotate = !!on && !this.reduced;
    if (this.controls) this.controls.autoRotate = this.autoRotate;
    if (this.rotateBtn) this.rotateBtn.setAttribute('aria-pressed', String(this.autoRotate));
    this.dirty = true;
  }

  setLabels(on) {
    this.labelsOn = on;
    if (this.labelsBtn) this.labelsBtn.setAttribute('aria-pressed', String(on));
    this.updateLabels();
    this.dirty = true;
  }

  async setFurnish(on) {
    this.furnishOn = on;
    if (this.furnishBtn) this.furnishBtn.setAttribute('aria-pressed', String(on));
    if (this.note) this.note.hidden = !on;
    if (on && !this._furniture) {
      try {
        const mod = await import('./floorplan-furniture.js');
        this._furniture = mod.buildFurniture(this.THREE, this);
      } catch (err) {
        console.warn('[floorplan3d] furniture', err);
        this.furnishOn = false;
        if (this.furnishBtn) this.furnishBtn.setAttribute('aria-pressed', 'false');
        if (this.note) this.note.hidden = true;
        return;
      }
    }
    if (this._furniture) this._furniture.setVisible(this.furnishOn, this.reduced);
    this.updateLabels();
    this.dirty = true;
  }

  /**
   * Room names are plain HTML laid over the canvas, so furniture and walls can
   * never hide them. Each sits at the room's pole of inaccessibility (moved off
   * the furniture when Furnish is on); colliding names are dropped, and the
   * selected room's name is always shown.
   */
  buildLabels() {
    this._labelsBuilt = true;
    const layer = document.createElement('div');
    layer.className = 'fp3d-labels';
    layer.setAttribute('aria-hidden', 'true');
    this.stage.appendChild(layer);
    this.labelLayer = layer;
    this.rooms.forEach((r) => {
      if (!r.label || !r.poly.length) return;
      const el = document.createElement('span');
      el.className = 'fp3d-label';
      el.textContent = r.label;
      el.hidden = true;
      layer.appendChild(el);
      r.labEl = el;
    });
  }

  updateLabels() {
    if (!this.renderer || !this.camera) return;
    if (!this._labelsBuilt) this.buildLabels();
    const THREE = this.THREE;
    const W = this.mount.clientWidth, H = this.mount.clientHeight;
    if (!W || !H) return;
    const sel = this.selected;
    const act = this.hovered || sel;
    const cand = [];
    this.rooms.forEach((r) => {
      const el = r.labEl;
      if (!el) return;
      const onFloor = this.floor === 'all' || r.floorId === this.floor;
      const want = onFloor && (this.labelsOn || r === sel || r === this.hovered);
      if (!want) { if (!el.hidden) el.hidden = true; return; }
      const [ax, ay] = (this.furnishOn && r.lpf) || r.lp || [r.x, r.y];
      const [X, Z] = this.px(ax, ay);
      const g = this.floorGroups[r.floorId];
      g.updateWorldMatrix(true, false);
      const v = g.localToWorld(new THREE.Vector3(X, 0.15, Z)).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { if (!el.hidden) el.hidden = true; return; }
      cand.push({ r, el, x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H,
        pri: r === act ? 2e9 : r === sel ? 1e9 : r.area });
    });
    cand.sort((a, b) => b.pri - a.pri);
    const placed = [];
    const pad = 3;
    cand.forEach((c) => {
      const el = c.el;
      if (el.hidden) el.hidden = false; // must be laid out to be measured
      const w = el.offsetWidth, h = el.offsetHeight;
      let x = Math.min(Math.max(c.x, w / 2 + 2), W - w / 2 - 2);
      let y = Math.min(Math.max(c.y, h / 2 + 2), H - h / 2 - 2);
      const box = [x - w / 2 - pad, y - h / 2 - pad, x + w / 2 + pad, y + h / 2 + pad];
      const hit = placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1]);
      const must = c.r === act || c.r === this.selected;
      if (hit && !must) { el.hidden = true; return; }
      placed.push(box);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
      el.classList.toggle('is-active', c.r === act);
    });
  }

  resize() {
    if (!this.renderer || !this.mount) return;
    const w = this.mount.clientWidth;
    const h = this.mount.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this._fitted || (this._lastAspect && Math.abs(this._lastAspect - this.camera.aspect) > 0.15)) {
      this._fitted = true;
      this.fit(false);
    }
    this._lastAspect = this.camera.aspect;
    this.dirty = true;
    this.renderNow();
  }

  renderNow() {
    if (!this.renderer) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
    this.dirty = false;
  }

  start() {
    if (this._running) return;
    this._running = true;
    const tick = () => {
      requestAnimationFrame(tick);
      if (!this.visible || this.mode !== '3d' || document.hidden) return;
      const moved = this.controls.update();
      const now = performance.now();
      const fa = this._furniture ? this._furniture.update(now) : false;
      const anim = this.stepFade(now) || fa;
      if (moved || anim || this.dirty || this.autoRotate) this.renderNow();
    };
    tick();
  }
}

function toggleControls(root, enabled) {
  root.querySelectorAll('[data-needs-3d]').forEach((el) => {
    el.disabled = !enabled;
  });
}
