(function () {
  const MS = (window.MS = window.MS || {});
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

  let renderer, scene, camera, canvas;
  let board, hover;
  let starField = null;

  let theta = 0.82;
  let phi = 1.0;
  let radius = 20;
  let targetTheta = theta;
  let targetPhi = phi;
  let targetRadius = radius;
  let homeTheta = 0.82;
  let homePhi = 1.0;
  let homeRadius = 20;
  let minRadius = 4;
  let maxRadius = 60;

  let autoRotate = !reduceMotion;
  let lastTime = 0;
  let gridInfo = { nx: 6, ny: 6, nz: 6, spacing: 1.07 };

  const pointers = new Map();
  let drag = null;
  let pinchDist = 0;

  const starSprite = makeStarSprite();

  function makeStarSprite() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(214, 232, 255, 0.85)');
    g.addColorStop(0.55, 'rgba(160, 195, 255, 0.25)');
    g.addColorStop(1, 'rgba(160, 195, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeStars() {
    const count = 650;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = 90 + Math.random() * 150;
      const s = Math.sqrt(1 - u * u);
      positions[i * 3] = Math.cos(a) * s * r;
      positions[i * 3 + 1] = u * r;
      positions[i * 3 + 2] = Math.sin(a) * s * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.6,
      map: starSprite,
      color: 0xc3d9ff,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    });
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = -1;
    return pts;
  }

  function buildLights() {
    const hemi = new THREE.HemisphereLight(0xc9dcff, 0x2b3e5c, 1.3);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.7);
    key.position.set(6.5, 13, 8);
    if (!coarsePointer) {
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 60;
      key.shadow.camera.left = -10.5;
      key.shadow.camera.right = 10.5;
      key.shadow.camera.top = 10.5;
      key.shadow.camera.bottom = -10.5;
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.025;
      key.shadow.radius = 2;
    }
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x6cb8ff, 1.5);
    rim.position.set(-9, 4, -8);
    scene.add(rim);

    // under-fill so the cube's bottom face stays readable when seen from below
    const under = new THREE.DirectionalLight(0x7fa8e6, 0.85);
    under.position.set(-5, -12, 7);
    scene.add(under);

    scene.add(new THREE.AmbientLight(0x33496b, 0.6));
  }

  function init(canvasEl) {
    canvas = canvasEl;
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarsePointer ? 1.75 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = !coarsePointer;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 500);

    buildLights();
    starField = makeStars();
    scene.add(starField);

    board = new THREE.Group();
    scene.add(board);

    hover = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.045, 1.045, 1.045)),
      new THREE.LineBasicMaterial({ color: 0x9be7ff, transparent: true, opacity: 0.95 })
    );
    hover.visible = false;
    hover.renderOrder = 5;
    board.add(hover);

    MS.engine.board = board;
    MS.engine.hover = hover;
    MS.engine.camera = camera;
    MS.engine.renderer = renderer;

    bindPointerControls();
    window.addEventListener('resize', onResize);

    requestAnimationFrame(loop);
  }

  function setAutoRotate(value) {
    autoRotate = !!value && !reduceMotion;
  }

  function fitDistance(nx, ny, nz, spacing) {
    // bounding-sphere radius of the (possibly non-cubic) board incl. tile half-size
    const ex = ((nx - 1) / 2) * spacing + 0.5;
    const ey = ((ny - 1) / 2) * spacing + 0.5;
    const ez = ((nz - 1) / 2) * spacing + 0.5;
    const fitR = Math.sqrt(ex * ex + ey * ey + ez * ez) * 1.06 + 0.4;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const fov = Math.min(vFov, hFov);
    return (fitR / Math.sin(fov / 2)) * 1.08;
  }

  function frameBoard(nx, ny, nz, spacing, instant) {
    gridInfo = { nx, ny, nz, spacing };
    const dist = fitDistance(nx, ny, nz, spacing);
    homeRadius = dist;
    targetRadius = dist;
    minRadius = Math.max(3.4, Math.max(nx, ny, nz) * spacing * 0.72);
    maxRadius = Math.max(dist * 2.1, 30);
    homeTheta = 0.82;
    homePhi = 1.0;
    if (instant) {
      targetTheta = theta = homeTheta;
      targetPhi = phi = homePhi;
      targetRadius = radius = homeRadius;
      syncRawPhi();
    }
  }

  function resetView(instant) {
    autoRotate = false;
    targetTheta = homeTheta;
    targetPhi = homePhi;
    targetRadius = homeRadius;
    syncRawPhi();
    if (instant) {
      theta = homeTheta;
      phi = homePhi;
      radius = homeRadius;
    }
  }

  function cameraState() {
    return { theta, phi, radius, targetTheta, targetPhi, targetRadius, autoRotate };
  }

  function applyCamera() {
    camera.position.set(
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.cos(theta)
    );
    camera.lookAt(0, 0, 0);
  }

  function snapCamera() {
    autoRotate = false;
    theta = targetTheta;
    phi = targetPhi;
    radius = targetRadius;
    applyCamera();
  }

  function setOrbit(th, ph, r) {
    autoRotate = false;
    targetTheta = theta = th;
    targetPhi = phi = clamp(ph, PHI_EPS, Math.PI - PHI_EPS);
    syncRawPhi();
    if (typeof r === 'number') targetRadius = radius = clamp(r, minRadius, maxRadius);
    applyCamera();
  }

  function renderNow() {
    if (!renderer || !scene || !camera) return;
    applyCamera();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  function onResize() {
    if (!renderer || !camera) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarsePointer ? 1.75 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    const need = fitDistance(gridInfo.nx, gridInfo.ny, gridInfo.nz, gridInfo.spacing);
    minRadius = Math.max(3.4, Math.max(gridInfo.nx, gridInfo.ny, gridInfo.nz) * gridInfo.spacing * 0.72);
    maxRadius = Math.max(need * 2.1, 30);
    homeRadius = need;
    targetRadius = Math.min(maxRadius, Math.max(minRadius, targetRadius));
  }

  const PHI_EPS = 0.03;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  // unwrapped vertical angle: keeps accumulating across both poles so a drag
  // can spin the camera the whole way round instead of hitting a limit
  let rawPhi = targetPhi;

  function syncRawPhi() {
    rawPhi = targetPhi;
  }

  function addOrbit(dTheta, dPhi) {
    targetTheta += dTheta;
    const kPrev = Math.floor(rawPhi / Math.PI);
    rawPhi += dPhi;
    const k = Math.floor(rawPhi / Math.PI);
    const flips = k - kPrev;
    if (flips) targetTheta += Math.PI * flips;
    const r = rawPhi - k * Math.PI;
    targetPhi = clamp(r, PHI_EPS, Math.PI - PHI_EPS);
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    autoRotate = false;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      drag = null;
      canvas.classList.add('dragging');
    } else if (pointers.size === 1) {
      drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
      pinchDist = 0;
    }
  }

  function onPointerMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;

    if (pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && d > 0) {
        targetRadius = clamp(targetRadius * (pinchDist / d), minRadius, maxRadius);
      }
      pinchDist = d;
      return;
    }

    if (pointers.size === 1 && drag) {
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 3) {
        drag.moved = true;
        canvas.classList.add('dragging');
      }
      if (!drag.moved) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      targetTheta -= dx * 0.0056;
      addOrbit(0, -dy * 0.0046);
    }
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 1) {
      const [p] = Array.from(pointers.values());
      drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, moved: true };
    } else if (pointers.size === 0) {
      drag = null;
      pinchDist = 0;
      canvas.classList.remove('dragging');
    }
  }

  function onWheel(e) {
    e.preventDefault();
    autoRotate = false;
    targetRadius = clamp(targetRadius * Math.exp(e.deltaY * 0.0011), minRadius, maxRadius);
  }

  function bindPointerControls() {
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - (lastTime || now)) / 1000);
    lastTime = now;

    if (autoRotate && pointers.size === 0) {
      targetTheta += dt * 0.1;
    }

    const k = 1 - Math.exp(-dt * 11);
    theta += (targetTheta - theta) * k;
    phi += (targetPhi - phi) * k;
    radius += (targetRadius - radius) * k;

    applyCamera();

    if (starField) starField.rotation.y += dt * 0.004;

    if (MS.engine.onFrame) MS.engine.onFrame(dt, now);

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  function shake() {
    if (!canvas) return;
    canvas.classList.remove('shake');
    void canvas.offsetWidth;
    canvas.classList.add('shake');
    window.setTimeout(() => canvas.classList.remove('shake'), 500);
  }

  function clearConfetti() {
    confettiParticles = [];
    if (confettiFrame) {
      cancelAnimationFrame(confettiFrame);
      confettiFrame = null;
    }
    if (confettiCtx) confettiCtx.clearRect(0, 0, confettiW, confettiH);
  }

  // ---------- confetti ----------

  let confettiParticles = [];
  let confettiFrame = null;
  let confettiCanvas = null;
  let confettiCtx = null;
  let confettiW = 0;
  let confettiH = 0;
  let confettiDpr = 1;

  function sizeConfetti() {
    if (!confettiCanvas) {
      confettiCanvas = document.getElementById('confetti');
      if (!confettiCanvas) return false;
      confettiCtx = confettiCanvas.getContext('2d');
    }
    confettiDpr = Math.min(window.devicePixelRatio || 1, 2);
    confettiW = window.innerWidth;
    confettiH = window.innerHeight;
    confettiCanvas.width = Math.floor(confettiW * confettiDpr);
    confettiCanvas.height = Math.floor(confettiH * confettiDpr);
    confettiCtx.setTransform(confettiDpr, 0, 0, confettiDpr, 0, 0);
    return true;
  }

  function burstConfetti() {
    if (reduceMotion || !sizeConfetti()) return;
    const colors = ['#7dd3fc', '#5eead4', '#fbbf24', '#fb7185', '#a78bfa', '#f9a8d4', '#e2e8f0'];
    for (let i = 0; i < 150; i++) {
      const fromLeft = i % 2 === 0;
      const cannon = Math.random() < 0.55;
      let x, y, vx, vy;
      if (cannon) {
        x = fromLeft ? confettiW * 0.06 : confettiW * 0.94;
        y = confettiH * 0.86;
        vx = (fromLeft ? 1 : -1) * (180 + Math.random() * 460);
        vy = -(520 + Math.random() * 420);
      } else {
        x = Math.random() * confettiW;
        y = -20 - Math.random() * confettiH * 0.25;
        vx = (Math.random() - 0.5) * 120;
        vy = 60 + Math.random() * 140;
      }
      confettiParticles.push({
        x, y, vx, vy,
        w: 5 + Math.random() * 7,
        h: 8 + Math.random() * 9,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 11,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 0,
        ttl: 2.8 + Math.random() * 2.2
      });
    }
    if (!confettiFrame) {
      let prev = performance.now();
      const step = (now) => {
        const dt = Math.min(0.04, (now - prev) / 1000);
        prev = now;
        confettiCtx.clearRect(0, 0, confettiW, confettiH);
        for (const p of confettiParticles) {
          p.life += dt;
          p.vy += 780 * dt;
          p.vx *= 1 - 0.6 * dt;
          p.vy *= 1 - 0.12 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          const fade = Math.max(0, Math.min(1, (p.ttl - p.life) / 0.6));
          if (fade <= 0) continue;
          confettiCtx.save();
          confettiCtx.translate(p.x, p.y);
          confettiCtx.rotate(p.rot);
          confettiCtx.globalAlpha = 0.9 * fade;
          confettiCtx.fillStyle = p.color;
          confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * (0.35 + Math.abs(Math.cos(p.rot)) * 0.65));
          confettiCtx.restore();
        }
        confettiParticles = confettiParticles.filter(p => p.life < p.ttl && p.y < confettiH + 60);
        if (confettiParticles.length) {
          confettiFrame = requestAnimationFrame(step);
        } else {
          confettiCtx.clearRect(0, 0, confettiW, confettiH);
          confettiFrame = null;
        }
      };
      confettiFrame = requestAnimationFrame(step);
    }
  }

  MS.engine = {
    init,
    board: null,
    hover: null,
    camera: null,
    renderer: null,
    onFrame: null,
    setAutoRotate,
    frameBoard,
    resetView,
    snapCamera,
    setOrbit,
    renderNow,
    cameraState,
    shake,
    burstConfetti,
    clearConfetti,
    fitDistance
  };
})();