(function () {
  'use strict';

  const MS = window.MS;
  const TEX = MS.textures;

  const PRESETS = {
    easy: { n: 5, mines: 10 },
    normal: { n: 7, mines: 32 },
    hard: { n: 9, mines: 80 }
  };
  const DIM_MIN = 2;
  const DIM_MAX = 12;
  let customCfg = { nx: 7, ny: 7, nz: 7, mines: 32 };
  const SPACING = 1.07;
  const GEOMETRY = new THREE.BoxGeometry(1, 1, 1);

  const $ = (id) => document.getElementById(id);
  const ui = {
    canvas: $('scene'),
    hud: document.querySelector('.hud'),
    mines: $('stat-mines'),
    timer: $('stat-timer'),
    progress: $('stat-progress'),
    progressFill: $('progress-fill'),
    difficulty: $('difficulty'),
    newBtn: $('btn-new'),
    railChips: $('rail-chips'),
    railLines: { x: $('rail-line-x'), y: $('rail-line-y'), z: $('rail-line-z') },
    railBadges: { x: $('rail-badge-x'), y: $('rail-badge-y'), z: $('rail-badge-z') },
    flagBtn: $('btn-flag'),
    resetBtn: $('btn-reset'),
    customBtn: $('btn-custom'),
    custom: $('custom'),
    customX: $('custom-x'),
    customY: $('custom-y'),
    customZ: $('custom-z'),
    customMines: $('custom-mines'),
    customHint: $('custom-hint'),
    customStart: $('custom-start'),
    customCancel: $('custom-cancel'),
    banner: $('banner'),
    bannerCard: $('banner-card'),
    bannerIcon: $('banner-icon'),
    bannerTitle: $('banner-title'),
    bannerSub: $('banner-sub'),
    againBtn: $('btn-again'),
    inspectBtn: $('btn-inspect')
  };

  MS.engine.init(ui.canvas);
  TEX.init(MS.engine.renderer);

  const BOARD = MS.engine.board;
  const HOVER = MS.engine.hover;
  const CAMERA = MS.engine.camera;
  const canvas = ui.canvas;

  const tiles = new THREE.Group();
  BOARD.add(tiles);

  // ---------- state ----------

  let preset = 'normal';
  let NX = 6;
  let NY = 6;
  let NZ = 6;
  let MINE_TOTAL = 20;
  let TOTAL = 216;
  let SAFE_TOTAL = 196;
  let mineMap, countMap, revealedMap, flaggedMap, neigh;
  let meshes = [];
  let revealedCount = 0;
  let flagCount = 0;
  let status = 'ready';
  let generated = false;
  let explodedIndex = -1;
  let slice = -1;
  let axis = 'y';
  let flagMode = false;
  let bannerTimeout = 0;

  let pops = [];
  let railGroups = { x: null, y: null, z: null };

  let hovered = null;
  let hoverPending = false;
  let lastMouse = null;

  let downState = null;
  const activeTouches = new Set();
  let suppressTap = false;

  let timerRunning = false;
  let timerStartedAt = 0;
  let timerElapsed = 0;
  let lastTimerSec = -1;

  // ---------- helpers ----------

  const AXIS_NAMES = { x: 'X', y: 'Y', z: 'Z' };
  const AXIS_LIST = ['x', 'y', 'z'];

  function axisLength(ax) {
    return ax === 'x' ? NX : ax === 'y' ? NY : NZ;
  }

  function coordOf(i, ax) {
    if (ax === 'x') return i % NX;
    if (ax === 'z') return Math.floor(i / (NX * NY));
    return Math.floor(i / NX) % NY;
  }

  function fmtTime(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function buildNeighbors(nx, ny, nz) {
    const total = nx * ny * nz;
    const out = new Array(total);
    for (let z = 0; z < nz; z++) {
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          const list = [];
          for (let dz = -1; dz <= 1; dz++) {
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0 && dz === 0) continue;
                const mx = x + dx;
                const my = y + dy;
                const mz = z + dz;
                if (mx < 0 || mx >= nx || my < 0 || my >= ny || mz < 0 || mz >= nz) continue;
                list.push(mx + nx * (my + ny * mz));
              }
            }
          }
          out[x + nx * (y + ny * z)] = list;
        }
      }
    }
    return out;
  }

  // ---------- timer / HUD ----------

  function beginTimer() {
    if (timerRunning) return;
    timerRunning = true;
    timerStartedAt = performance.now() - timerElapsed;
    lastTimerSec = -1;
  }

  function stopTimer() {
    if (!timerRunning) return;
    timerElapsed = performance.now() - timerStartedAt;
    timerRunning = false;
    ui.timer.textContent = fmtTime(timerElapsed);
  }

  function resetTimer() {
    timerRunning = false;
    timerStartedAt = 0;
    timerElapsed = 0;
    lastTimerSec = -1;
    ui.timer.textContent = '00:00';
  }

  function elapsedMs() {
    return timerRunning ? performance.now() - timerStartedAt : timerElapsed;
  }

  function updateHUD() {
    const left = MINE_TOTAL - flagCount;
    ui.mines.textContent = String(left);
    ui.mines.classList.toggle('negative', left < 0);
    ui.progress.textContent = `${revealedCount} / ${SAFE_TOTAL}`;
    const pct = SAFE_TOTAL > 0 ? Math.min(100, (revealedCount / SAFE_TOTAL) * 100) : 0;
    ui.progressFill.style.width = `${pct}%`;
  }

  // ---------- materials / tiles ----------

  function materialForState(i) {
    if (status === 'lost') {
      if (i === explodedIndex) return TEX.materialFor('exploded');
      if (mineMap[i] && !revealedMap[i]) return TEX.materialFor('mine');
      if (flaggedMap[i] && !mineMap[i]) return TEX.materialFor('wrong');
    }
    if (revealedMap[i]) return TEX.materialFor('revealed', countMap[i]);
    if (flaggedMap[i]) return TEX.materialFor('flag');
    return TEX.materialFor('hidden');
  }

  function pushPop(mesh, from, delay, dur) {
    mesh.scale.setScalar(from);
    pops.push({ mesh, from, start: performance.now() + Math.max(0, delay || 0), dur: dur || 250 });
  }

  function refreshTile(i, opts = {}) {
    const mesh = meshes[i];
    if (!mesh) return;
    mesh.material = materialForState(i);
    if (opts.anim) pushPop(mesh, opts.from ?? 0.6, opts.delay || 0, opts.dur || 250);
  }

  function updatePops(now) {
    if (!pops.length) return;
    for (const p of pops) {
      const t = (now - p.start) / p.dur;
      if (t < 0) continue;
      if (t >= 1) {
        p.mesh.scale.setScalar(1);
        p.done = true;
        continue;
      }
      const e = 1 - Math.pow(1 - t, 3);
      p.mesh.scale.setScalar(p.from + (1 - p.from) * e);
    }
    pops = pops.filter((p) => !p.done);
  }

  // ---------- new game ----------

  function buildRailChips() {
    ui.railChips.innerHTML = '';
    railGroups = { x: null, y: null, z: null };

    for (const ax of AXIS_LIST) {
      const group = { all: null, layers: [] };
      const name = AXIS_NAMES[ax];

      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'rail-chip all';
      allBtn.dataset.axis = ax;
      allBtn.dataset.layer = '-1';
      allBtn.textContent = '全';
      allBtn.title = `${name} 轴 · 显示全部层`;
      allBtn.setAttribute('aria-label', `${name} 轴显示全部层`);
      allBtn.addEventListener('click', () => selectAxisLayer(ax, -1));
      ui.railChips.appendChild(allBtn);
      group.all = allBtn;

      for (let layer = 0; layer < axisLength(ax); layer++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rail-chip';
        btn.dataset.axis = ax;
        btn.dataset.layer = String(layer);
        btn.textContent = String(layer + 1);
        btn.title = `${name} 轴 · 第 ${layer + 1} 层`;
        btn.setAttribute('aria-label', btn.title);
        btn.addEventListener('click', () => selectAxisLayer(ax, layer));
        ui.railChips.appendChild(btn);
        group.layers.push(btn);
      }
      railGroups[ax] = group;
    }
  }

  function configFor(key) {
    if (key === 'custom') {
      const total = customCfg.nx * customCfg.ny * customCfg.nz;
      return {
        nx: customCfg.nx,
        ny: customCfg.ny,
        nz: customCfg.nz,
        mines: Math.min(customCfg.mines, total - 1)
      };
    }
    const p = PRESETS[key] || PRESETS.normal;
    return { nx: p.n, ny: p.n, nz: p.n, mines: p.mines };
  }

  function newGame(key, instantCamera) {
    preset = (key === 'custom' || PRESETS[key]) ? key : 'normal';
    const cfg = configFor(preset);
    NX = cfg.nx;
    NY = cfg.ny;
    NZ = cfg.nz;
    TOTAL = NX * NY * NZ;
    MINE_TOTAL = Math.max(1, Math.min(cfg.mines, TOTAL - 1));
    SAFE_TOTAL = TOTAL - MINE_TOTAL;

    mineMap = new Uint8Array(TOTAL);
    countMap = new Uint8Array(TOTAL);
    revealedMap = new Uint8Array(TOTAL);
    flaggedMap = new Uint8Array(TOTAL);
    neigh = buildNeighbors(NX, NY, NZ);

    revealedCount = 0;
    flagCount = 0;
    generated = false;
    explodedIndex = -1;
    status = 'ready';
    slice = -1;
    axis = 'y';

    pops = [];
    meshes = new Array(TOTAL);
    tiles.clear();
    tiles.visible = true;

    hovered = null;
    HOVER.visible = false;
    canvas.classList.remove('hovering');
    canvas.classList.remove('flag-mode');

    downState = null;
    activeTouches.clear();
    suppressTap = false;
    clearTimeout(bannerTimeout);
    MS.engine.clearConfetti();
    hideBanner();
    resetTimer();
    setFlagMode(false);

    BOARD.position.set(0, 0, 0);

    const hx = (NX - 1) / 2;
    const hy = (NY - 1) / 2;
    const hz = (NZ - 1) / 2;
    const now = performance.now();
    for (let z = 0; z < NZ; z++) {
      for (let y = 0; y < NY; y++) {
        for (let x = 0; x < NX; x++) {
          const i = x + NX * (y + NY * z);
          const mesh = new THREE.Mesh(GEOMETRY, TEX.materialFor('hidden'));
          mesh.position.set((x - hx) * SPACING, (y - hy) * SPACING, (z - hz) * SPACING);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.index = i;
          mesh.scale.setScalar(0.001);
          tiles.add(mesh);
          meshes[i] = mesh;
          const spread = Math.abs(x - hx) + Math.abs(y - hy) + Math.abs(z - hz);
          pops.push({
            mesh,
            from: 0.001,
            start: now + 70 + spread * 24,
            dur: 420
          });
        }
      }
    }

    buildRailChips();
    for (const node of railNodes) {
      node.worldKey = '';
    }
    selectSlice(-1);
    ui.difficulty.value = preset;
    ui.customBtn.classList.toggle('hidden', preset !== 'custom');
    updateHUD();
    MS.engine.frameBoard(NX, NY, NZ, SPACING, !!instantCamera);
  }

  // ---------- custom board ----------

  function clampInt(value, lo, hi, fallback) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  }

  function readCustomInputs() {
    const nx = clampInt(ui.customX.value, DIM_MIN, DIM_MAX, customCfg.nx);
    const ny = clampInt(ui.customY.value, DIM_MIN, DIM_MAX, customCfg.ny);
    const nz = clampInt(ui.customZ.value, DIM_MIN, DIM_MAX, customCfg.nz);
    const total = nx * ny * nz;
    const mines = clampInt(ui.customMines.value, 1, total - 1, Math.min(customCfg.mines, total - 1));
    return { nx, ny, nz, mines, total };
  }

  function updateCustomHint() {
    const c = readCustomInputs();
    ui.customHint.textContent = `共 ${c.nx} × ${c.ny} × ${c.nz} = ${c.total} 格 · 雷数 1 – ${c.total - 1}`;
  }

  function openCustomDialog() {
    MS.engine.setAutoRotate(false);
    ui.customX.value = customCfg.nx;
    ui.customY.value = customCfg.ny;
    ui.customZ.value = customCfg.nz;
    ui.customMines.value = customCfg.mines;
    updateCustomHint();
    ui.custom.classList.remove('hidden');
    ui.customX.focus();
    ui.customX.select();
  }

  function closeCustomDialog(restoreSelect) {
    ui.custom.classList.add('hidden');
    if (restoreSelect) ui.difficulty.value = preset;
  }

  function applyCustom() {
    const c = readCustomInputs();
    customCfg = { nx: c.nx, ny: c.ny, nz: c.nz, mines: c.mines };
    MS.engine.setAutoRotate(false);
    newGame('custom', false);
    closeCustomDialog(false);
  }

  // ---------- slicing ----------

  function syncAxisButtons() {
    for (const ax of AXIS_LIST) {
      const on = ax === axis;
      const badge = ui.railBadges[ax];
      badge.classList.toggle('active', on);
      badge.setAttribute('aria-pressed', on ? 'true' : 'false');
      ui.railLines[ax].classList.toggle('active', on);
    }
  }

  function selectSlice(layer) {
    if (layer !== -1) layer = Math.max(0, Math.min(axisLength(axis) - 1, layer));
    slice = layer;

    for (const mesh of tiles.children) {
      if (!mesh.isMesh) continue;
      mesh.visible = layer === -1 || coordOf(mesh.userData.index, axis) === layer;
    }

    if (hovered && !hovered.visible) clearHover();

    for (const ax of AXIS_LIST) {
      const group = railGroups[ax];
      if (!group) continue;
      const onAxis = ax === axis;
      const allOn = onAxis && layer === -1;
      group.all.classList.toggle('active', allOn);
      group.all.setAttribute('aria-pressed', allOn ? 'true' : 'false');
      for (const btn of group.layers) {
        const on = onAxis && Number(btn.dataset.layer) === layer;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
    ui.flagBtn.classList.toggle('active', flagMode);
    syncAxisButtons();
  }

  function selectAxisLayer(ax, layer) {
    MS.engine.setAutoRotate(false);
    if (AXIS_NAMES[ax]) axis = ax;
    selectSlice(layer);
  }

  function setAxis(next) {
    if (!AXIS_NAMES[next] || next === axis) return;
    MS.engine.setAutoRotate(false);
    axis = next;
    selectSlice(slice);
  }

  function stepSlice(dir) {
    MS.engine.setAutoRotate(false);
    if (slice === -1) {
      selectSlice(dir > 0 ? axisLength(axis) - 1 : 0);
      return;
    }
    const next = slice + dir;
    if (next >= 0 && next < axisLength(axis)) selectSlice(next);
  }

  // ---------- slice rails (three axes rigidly attached to the cube) ----------

  const RAIL_EDGE = 0.85;
  const RAIL_EXT = 0.9;
  // each rod hugs a different cube edge, parallel to its own axis:
  // X below-front, Y right-back, Z top-left (all rigid in cube space)
  const RAIL_ROD = {
    x: { off: [0, -1, 1], badgeAtMin: true },
    y: { off: [1, 0, -1], badgeAtMin: false },
    z: { off: [-1, 1, 0], badgeAtMin: false }
  };

  // chips sit on fixed points of each rod's cube-space line and are only
  // projected, never re-laid-out, so the rails turn with the cube as one
  // solid piece — no per-frame solving, no relative motion
  const railNodes = AXIS_LIST.map((ax) => ({
    axis: ax,
    badgeAtMin: RAIL_ROD[ax].badgeAtMin,
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    badgeSlot: 0,
    worldKey: '',
    slotWorld: [],
    slotPos: []
  }));

  const railProject = new THREE.Vector3();
  const railView = new THREE.Vector3();
  let railFrameCache = null;
  let railSizeCache = { chip: 20, badge: 16 };

  function layoutRailSlots(node) {
    const edge = {
      x: (NX - 1) / 2 * SPACING + 0.5 + RAIL_EDGE,
      y: (NY - 1) / 2 * SPACING + 0.5 + RAIL_EDGE,
      z: (NZ - 1) / 2 * SPACING + 0.5 + RAIL_EDGE
    };
    const reach = {
      x: (NX - 1) / 2 * SPACING + 0.5 + RAIL_EXT,
      y: (NY - 1) / 2 * SPACING + 0.5 + RAIL_EXT,
      z: (NZ - 1) / 2 * SPACING + 0.5 + RAIL_EXT
    };
    const o = RAIL_ROD[node.axis].off;
    node.a.set(o[0] * edge.x, o[1] * edge.y, o[2] * edge.z);
    node.b.copy(node.a);
    if (node.axis === 'x') {
      node.a.x = -reach.x;
      node.b.x = reach.x;
    } else if (node.axis === 'y') {
      node.a.y = -reach.y;
      node.b.y = reach.y;
    } else {
      node.a.z = -reach.z;
      node.b.z = reach.z;
    }

    const slotCount = axisLength(node.axis) + 2;
    node.badgeSlot = node.badgeAtMin ? 0 : slotCount - 1;
    node.slotWorld.length = 0;
    node.slotPos.length = 0;
    for (let i = 0; i < slotCount; i++) {
      const t = (i - (slotCount - 1) / 2) * SPACING;
      const v = new THREE.Vector3(o[0] * edge.x, o[1] * edge.y, o[2] * edge.z);
      if (node.axis === 'x') v.x = t;
      else if (node.axis === 'y') v.y = t;
      else v.z = t;
      node.slotWorld.push(v);
      node.slotPos.push({ x: 0, y: 0, show: false });
    }
    node.worldKey = `${NX}:${NY}:${NZ}`;
  }

  function projectRailPoint(v, vw, vh, out) {
    railView.copy(v).applyMatrix4(CAMERA.matrixWorldInverse);
    if (railView.z > -0.12) {
      out.show = false;
      return;
    }
    railProject.copy(v).project(CAMERA);
    if (!Number.isFinite(railProject.x) || !Number.isFinite(railProject.y)) {
      out.show = false;
      return;
    }
    out.x = (railProject.x * 0.5 + 0.5) * vw;
    out.y = (-railProject.y * 0.5 + 0.5) * vh;
    out.show = true;
  }

  function updateRail() {
    if (!railGroups.x || !railGroups.x.all) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    CAMERA.updateMatrixWorld();

    const worldKey = `${NX}:${NY}:${NZ}`;
    const mobile = vw <= 760;
    const chipD = mobile ? 18 : 20;
    const badgeD = mobile ? 15 : 16;
    railFrameCache = { x0: 0, y0: 0, x1: vw, y1: vh };
    railSizeCache = { chip: chipD, badge: badgeD };

    for (const node of railNodes) {
      if (node.worldKey !== worldKey) layoutRailSlots(node);

      const count = node.slotPos.length;
      let firstVis = -1;
      let lastVis = -1;
      for (let i = 0; i < count; i++) {
        const p = node.slotPos[i];
        projectRailPoint(node.slotWorld[i], vw, vh, p);
        if (p.show) {
          if (firstVis < 0) firstVis = i;
          lastVis = i;
        }
      }

      const group = railGroups[node.axis];
      if (!group) continue;
      const allSlot = node.badgeAtMin ? 1 : 0;
      for (let i = 0; i < count; i++) {
        const p = node.slotPos[i];
        let el;
        if (i === node.badgeSlot) el = ui.railBadges[node.axis];
        else if (i === allSlot) el = group.all;
        else el = group.layers[node.badgeAtMin ? i - 2 : i - 1];
        if (!el) continue;
        if (!p.show) {
          el.style.display = 'none';
        } else {
          el.style.display = '';
          el.style.left = `${p.x}px`;
          el.style.top = `${p.y}px`;
        }
      }

      const line = ui.railLines[node.axis];
      if (firstVis >= 0 && firstVis !== lastVis) {
        const p0 = node.slotPos[firstVis];
        const p1 = node.slotPos[lastVis];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const lineLen = Math.hypot(dx, dy);
        if (lineLen < 0.6) {
          line.style.display = 'none';
        } else {
          line.style.display = '';
          line.style.left = `${p0.x}px`;
          line.style.top = `${p0.y - 1}px`;
          line.style.width = `${lineLen}px`;
          line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
        }
      } else {
        line.style.display = 'none';
      }
    }
  }
  // ---------- flags ----------

  function toggleFlag(i) {
    if (status === 'won' || status === 'lost') return false;
    if (revealedMap[i]) return false;
    if (status === 'ready') {
      status = 'playing';
      beginTimer();
    }
    if (flaggedMap[i]) {
      flaggedMap[i] = 0;
      flagCount--;
    } else {
      flaggedMap[i] = 1;
      flagCount++;
    }
    refreshTile(i, { anim: true, from: 1.12, dur: 180 });
    updateHUD();
    return true;
  }

  function setFlagMode(on) {
    flagMode = !!on;
    ui.flagBtn.classList.toggle('active', flagMode);
    ui.flagBtn.setAttribute('aria-pressed', flagMode ? 'true' : 'false');
    HOVER.material.color.set(flagMode ? 0xfbbf24 : 0x9be7ff);
    canvas.classList.toggle('flag-mode', flagMode);
  }

  // ---------- mine generation / reveal ----------

  function generateMines(safeIndex) {
    const safe = new Set(neigh[safeIndex]);
    safe.add(safeIndex);

    let pool = [];
    for (let i = 0; i < TOTAL; i++) {
      if (!safe.has(i)) pool.push(i);
    }
    if (pool.length < MINE_TOTAL) {
      pool = [];
      for (let i = 0; i < TOTAL; i++) {
        if (i !== safeIndex) pool.push(i);
      }
    }

    for (let m = 0; m < MINE_TOTAL; m++) {
      const r = m + Math.floor(Math.random() * (pool.length - m));
      const tmp = pool[m];
      pool[m] = pool[r];
      pool[r] = tmp;
      mineMap[pool[m]] = 1;
    }

    for (let i = 0; i < TOTAL; i++) {
      if (!mineMap[i]) continue;
      for (const nb of neigh[i]) countMap[nb]++;
    }
  }

  function revealArea(start) {
    if (status !== 'playing') return;
    if (revealedMap[start] || flaggedMap[start]) return;
    if (mineMap[start]) {
      lose(start);
      return;
    }

    const queue = [[start, 0]];
    const queued = new Set([start]);
    let head = 0;

    while (head < queue.length) {
      const [i, depth] = queue[head++];
      if (revealedMap[i] || flaggedMap[i]) continue;

      revealedMap[i] = 1;
      revealedCount++;
      refreshTile(i, {
        anim: true,
        from: 0.4,
        delay: Math.min(320, depth * 16),
        dur: 230
      });

      if (countMap[i] === 0) {
        for (const nb of neigh[i]) {
          if (revealedMap[nb] || flaggedMap[nb] || queued.has(nb)) continue;
          queued.add(nb);
          queue.push([nb, depth + 1]);
        }
      }
    }

    updateHUD();
    checkWin();
  }

  function chord(i) {
    if (status !== 'playing' || !revealedMap[i]) return;
    const need = countMap[i];
    if (!need) return;

    let flags = 0;
    const targets = [];
    for (const nb of neigh[i]) {
      if (flaggedMap[nb]) flags++;
      else if (!revealedMap[nb]) targets.push(nb);
    }
    if (flags !== need || !targets.length) return;

    for (const t of targets) {
      if (mineMap[t]) {
        lose(t);
        return;
      }
    }
    for (const t of targets) {
      if (status !== 'playing') break;
      revealArea(t);
    }
  }

  function beginIfReady() {
    if (status === 'ready') status = 'playing';
    if (status === 'playing') beginTimer();
  }

  function primary(i) {
    if (status === 'won' || status === 'lost') return;
    if (flagMode) {
      if (!revealedMap[i]) toggleFlag(i);
      return;
    }
    if (revealedMap[i]) {
      chord(i);
      return;
    }
    if (flaggedMap[i]) return;

    if (!generated) {
      generateMines(i);
      generated = true;
    }
    beginIfReady();
    revealArea(i);
  }

  function checkWin() {
    if (status !== 'playing') return;
    if (revealedCount < SAFE_TOTAL) return;

    status = 'won';
    stopTimer();
    for (let i = 0; i < TOTAL; i++) {
      if (mineMap[i] && !flaggedMap[i]) {
        flaggedMap[i] = 1;
        flagCount++;
        refreshTile(i, { anim: true, from: 0.25, dur: 280 });
      }
    }
    updateHUD();
    clearHover();
    MS.engine.burstConfetti();
    showBannerLater(true, 520);
  }

  function lose(exploded) {
    if (status === 'lost' || status === 'won') return;
    status = 'lost';
    stopTimer();
    explodedIndex = exploded;

    for (let i = 0; i < TOTAL; i++) {
      if (mineMap[i]) {
        if (i === exploded) {
          refreshTile(i, { anim: true, from: 0.45, dur: 320 });
        } else {
          refreshTile(i);
        }
      } else if (flaggedMap[i]) {
        refreshTile(i);
      }
    }

    updateHUD();
    clearHover();
    MS.engine.shake();
    showBannerLater(false, 1050);
  }

  // ---------- banner ----------

  function showBannerLater(won, delay) {
    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => showBanner(won), delay);
  }

  function showBanner(won) {
    ui.bannerCard.classList.toggle('win', won);
    ui.bannerCard.classList.toggle('lose', !won);
    ui.bannerIcon.textContent = won ? '🏆' : '💥';
    ui.bannerTitle.textContent = won ? '排雷成功！' : '踩到雷了…';
    const time = fmtTime(elapsedMs());
    if (won) {
      ui.bannerSub.textContent = `用时 ${time} · 翻开 ${revealedCount} / ${SAFE_TOTAL} 格 · ${MINE_TOTAL} 颗雷已全部锁定`;
    } else {
      ui.bannerSub.textContent = `坚持了 ${time} · 翻开 ${revealedCount} / ${SAFE_TOTAL} 格 · 换种思路再来一次`;
    }
    ui.banner.classList.remove('hidden');
    ui.againBtn.focus({ preventScroll: true });
  }

  function hideBanner() {
    clearTimeout(bannerTimeout);
    ui.banner.classList.add('hidden');
  }

  // ---------- picking / hover ----------

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function pick(cx, cy) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(
      ((cx - rect.left) / rect.width) * 2 - 1,
      -((cy - rect.top) / rect.height) * 2 + 1
    );
    CAMERA.updateMatrixWorld();
    BOARD.updateMatrixWorld(true);
    raycaster.setFromCamera(ndc, CAMERA);
    const hits = raycaster.intersectObjects(tiles.children, false);
    for (const h of hits) {
      if (h.object.visible) return h.object;
    }
    return null;
  }

  function clearHover() {
    hovered = null;
    HOVER.visible = false;
    canvas.classList.remove('hovering');
  }

  function updateHover(cx, cy) {
    if (status === 'won' || status === 'lost') {
      clearHover();
      return;
    }
    const mesh = pick(cx, cy);
    if (!mesh) {
      clearHover();
      return;
    }
    if (hovered !== mesh) {
      hovered = mesh;
      HOVER.position.copy(mesh.position);
      HOVER.visible = true;
    }
    canvas.classList.add('hovering');
  }

  function queueHover(e) {
    if (e.pointerType !== 'mouse') return;
    if (e.target !== canvas) {
      clearHover();
      return;
    }
    lastMouse = { x: e.clientX, y: e.clientY };
    if (hoverPending) return;
    hoverPending = true;
    requestAnimationFrame(() => {
      hoverPending = false;
      if (downState || !lastMouse) return;
      updateHover(lastMouse.x, lastMouse.y);
    });
  }

  // ---------- pointer input ----------

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;

    if (e.pointerType === 'touch') {
      activeTouches.add(e.pointerId);
      if (activeTouches.size > 1) suppressTap = true;
    }

    if (downState) {
      downState.moved = true;
      clearTimeout(downState.timer);
    }

    const d = {
      x: e.clientX,
      y: e.clientY,
      button: e.button,
      pointerId: e.pointerId,
      touch: e.pointerType === 'touch',
      moved: e.pointerType === 'touch' && activeTouches.size > 1,
      fired: false,
      timer: 0
    };
    downState = d;
    clearHover();

    if (d.touch) {
      d.timer = setTimeout(() => {
        if (downState !== d || d.moved) return;
        const mesh = pick(d.x, d.y);
        if (!mesh) return;
        const i = mesh.userData.index;
        if (revealedMap[i]) return;
        if (toggleFlag(i)) {
          d.fired = true;
          if (navigator.vibrate) navigator.vibrate(10);
        }
      }, 480);
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!downState) {
      queueHover(e);
      return;
    }
    if (e.pointerId !== downState.pointerId) return;
    if (Math.hypot(e.clientX - downState.x, e.clientY - downState.y) > 7) {
      downState.moved = true;
      clearTimeout(downState.timer);
    }
  });

  window.addEventListener('pointerup', (e) => {
    const wasSuppressed = suppressTap;
    if (e.pointerType === 'touch') {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size === 0) suppressTap = false;
    }

    if (!downState || e.pointerId !== downState.pointerId) return;
    clearTimeout(downState.timer);
    const d = downState;
    downState = null;

    if (wasSuppressed || d.fired || d.moved) return;
    if (e.target !== canvas) return;

    const mesh = pick(e.clientX, e.clientY);
    if (!mesh) return;
    const i = mesh.userData.index;

    if (d.button === 2) {
      toggleFlag(i);
    } else if (d.button === 0) {
      primary(i);
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (e.pointerType === 'touch') {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size === 0) suppressTap = false;
    }
    if (downState) clearTimeout(downState.timer);
    downState = null;
  });

  canvas.addEventListener('pointerleave', () => {
    if (!downState) clearHover();
  });

  // ---------- keyboard ----------

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (!ui.custom.classList.contains('hidden')) {
      if (k === 'Escape') closeCustomDialog(true);
      return;
    }
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault();
      stepSlice(k === 'ArrowUp' ? 1 : -1);
    } else if (k === 'a' || k === 'A' || k === '0') {
      MS.engine.setAutoRotate(false);
      selectSlice(-1);
    } else if (k === 'f' || k === 'F') {
      setFlagMode(!flagMode);
    } else if (k === 'r' || k === 'R') {
      newGame(preset, false);
    } else if (k === 'Escape') {
      hideBanner();
    }
  });

  // ---------- UI wiring ----------

  ui.newBtn.addEventListener('click', () => {
    MS.engine.setAutoRotate(false);
    newGame(preset, false);
  });
  ui.difficulty.addEventListener('change', () => {
    MS.engine.setAutoRotate(false);
    if (ui.difficulty.value === 'custom') {
      openCustomDialog();
    } else {
      newGame(ui.difficulty.value, false);
    }
  });
  ui.customBtn.addEventListener('click', openCustomDialog);
  ui.customStart.addEventListener('click', applyCustom);
  ui.customCancel.addEventListener('click', () => closeCustomDialog(true));
  ui.custom.addEventListener('pointerdown', (e) => {
    if (e.target === ui.custom) closeCustomDialog(true);
  });
  for (const input of [ui.customX, ui.customY, ui.customZ, ui.customMines]) {
    input.addEventListener('input', updateCustomHint);
    input.addEventListener('change', updateCustomHint);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyCustom();
      } else if (e.key === 'Escape') {
        closeCustomDialog(true);
      }
    });
  }
  for (const ax of AXIS_LIST) {
    ui.railBadges[ax].addEventListener('click', () => setAxis(ax));
  }
  ui.flagBtn.addEventListener('click', () => setFlagMode(!flagMode));
  ui.resetBtn.addEventListener('click', () => MS.engine.resetView());
  ui.againBtn.addEventListener('click', () => {
    MS.engine.setAutoRotate(false);
    hideBanner();
    newGame(preset, false);
  });
  ui.inspectBtn.addEventListener('click', hideBanner);
  ui.banner.addEventListener('pointerdown', (e) => {
    if (e.target === ui.banner) hideBanner();
  });

  // ---------- per-frame ----------

  MS.engine.onFrame = function (dt, now) {
    updatePops(now);
    updateRail();

    if (timerRunning) {
      const sec = Math.floor((now - timerStartedAt) / 1000);
      if (sec !== lastTimerSec) {
        lastTimerSec = sec;
        ui.timer.textContent = fmtTime(now - timerStartedAt);
      }
    }
  };

  // ---------- debug / test hooks ----------

  window.__ms = {
    state() {
      return {
        nx: NX,
        ny: NY,
        nz: NZ,
        MINE_TOTAL,
        TOTAL,
        SAFE_TOTAL,
        status,
        revealedCount,
        flagCount,
        slice,
        axis,
        generated,
        explodedIndex,
        hasBanner: !ui.banner.classList.contains('hidden')
      };
    },
    mines() {
      const out = [];
      for (let i = 0; i < TOTAL; i++) if (mineMap[i]) out.push(i);
      return out;
    },
    counts() {
      return Array.from(countMap);
    },
    mineAt(i) {
      return !!mineMap[i];
    },
    reveal(i) {
      if (i < 0 || i >= TOTAL) return;
      if (!generated) {
        generateMines(i);
        generated = true;
      }
      beginIfReady();
      revealArea(i);
    },
    revealMine() {
      if (!generated) {
        generateMines(0);
        generated = true;
      }
      beginIfReady();
      for (let i = 0; i < TOTAL; i++) {
        if (mineMap[i]) {
          lose(i);
          return;
        }
      }
    },
    revealAllSafe() {
      if (!generated) {
        generateMines(0);
        generated = true;
      }
      beginIfReady();
      for (let i = 0; i < TOTAL; i++) {
        if (status !== 'playing') break;
        if (!mineMap[i] && !revealedMap[i] && !flaggedMap[i]) revealArea(i);
      }
    },
    flag(i) {
      return toggleFlag(i);
    },
    setSlice(layer) {
      selectSlice(layer);
    },
    setAxis(ax) {
      setAxis(ax);
    },
    visible() {
      const out = [];
      for (let i = 0; i < TOTAL; i++) {
        if (meshes[i] && meshes[i].visible) out.push(i);
      }
      return out;
    },
    boardPos() {
      return BOARD.position.toArray();
    },
    camera() {
      return MS.engine.cameraState();
    },
    updateRail() {
      updateRail();
    },
    render() {
      MS.engine.renderNow();
    },
    look(th, ph, r) {
      MS.engine.setOrbit(th, ph, r);
      updateRail();
      MS.engine.renderNow();
    },
    pose(th, ph, r) {
      MS.engine.setOrbit(th, ph, r);
      updateRail();
    },
    rail() {
      updateRail();
      const chips = [];
      const badges = {};
      const lines = {};
      const rods = {};
      const strips = {};
      for (const node of railNodes) {
        const group = railGroups[node.axis];
        const strip = {
          slotCount: node.slotPos.length,
          badgeSlot: node.badgeSlot,
          slots: node.slotPos.map((p, i) => ({
            x: p.x,
            y: p.y,
            show: p.show,
            kind: i === node.badgeSlot ? 'badge' : i === (node.badgeAtMin ? 1 : 0) ? 'all' : 'layer',
            layer: i === node.badgeSlot ? null : i === (node.badgeAtMin ? 1 : 0) ? -1 : (node.badgeAtMin ? i - 1 : i) - 1
          }))
        };
        strips[node.axis] = strip;

        const allRect = group.all.getBoundingClientRect();
        chips.push({
          axis: node.axis,
          layer: -1,
          x: allRect.left + allRect.width / 2,
          y: allRect.top + allRect.height / 2,
          active: group.all.classList.contains('active')
        });
        for (const btn of group.layers) {
          const r = btn.getBoundingClientRect();
          chips.push({
            axis: node.axis,
            layer: Number(btn.dataset.layer),
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
            active: btn.classList.contains('active')
          });
        }

        const br = ui.railBadges[node.axis].getBoundingClientRect();
        const bp = node.slotPos[node.badgeSlot];
        badges[node.axis] = {
          x: br.left + br.width / 2,
          y: br.top + br.height / 2,
          slotX: bp.x,
          slotY: bp.y,
          show: bp.show,
          active: ui.railBadges[node.axis].classList.contains('active')
        };

        let lf = -1;
        let ll = -1;
        let lvis = 0;
        for (let i = 0; i < node.slotPos.length; i++) {
          if (node.slotPos[i].show) {
            if (lf < 0) lf = i;
            ll = i;
            lvis++;
          }
        }
        lines[node.axis] = lvis >= 2
          ? {
            x1: node.slotPos[lf].x,
            y1: node.slotPos[lf].y,
            x2: node.slotPos[ll].x,
            y2: node.slotPos[ll].y,
            visible: true,
            active: ui.railLines[node.axis].classList.contains('active')
          }
          : { x1: 0, y1: 0, x2: 0, y2: 0, visible: false, active: ui.railLines[node.axis].classList.contains('active') };

        rods[node.axis] = {
          a: node.a.toArray(),
          b: node.b.toArray(),
          badgeAtMin: node.badgeAtMin
        };
      }
      return {
        axis,
        chips,
        badges,
        lines,
        rods,
        strips,
        size: railSizeCache,
        frame: railFrameCache
      };
    },
    setFlagMode(on) {
      setFlagMode(!!on);
    },
    screenOf(i) {
      const mesh = meshes[i];
      if (!mesh) return null;
      BOARD.updateMatrixWorld(true);
      CAMERA.updateMatrixWorld();
      const v = new THREE.Vector3();
      mesh.getWorldPosition(v);
      v.project(CAMERA);
      return {
        x: (v.x * 0.5 + 0.5) * window.innerWidth,
        y: (-v.y * 0.5 + 0.5) * window.innerHeight,
        visible: mesh.visible
      };
    },
    newGame(key) {
      newGame(key || 'normal', false);
    },
    setCustom(nx, ny, nz, mines) {
      customCfg = { nx, ny, nz, mines };
      newGame('custom', false);
    },
    settle() {
      for (const p of pops) p.mesh.scale.setScalar(1);
      pops = [];
    }
  };

  // ---------- go ----------

  newGame('normal', true);
  updateHUD();
})();
