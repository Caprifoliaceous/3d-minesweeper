(function () {
  const MS = (window.MS = window.MS || {});

  const SIZE = 256;
  const FONT = '"Bahnschrift", "DIN Alternate", "Segoe UI", Arial, sans-serif';
  let anisotropy = 4;
  const materials = new Map();

  const NUM_COLORS = [
    null,
    '#2563eb', '#059669', '#dc2626', '#7c3aed', '#b45309', '#0891b2', '#db2777',
    '#334155', '#9a3412', '#6d28d9', '#0f766e', '#4d7c0f', '#831843', '#1e3a8a',
    '#374151', '#7f1d1d', '#4c1d95', '#065f46', '#78350f', '#075985', '#581c87',
    '#7c2d12', '#134e4a', '#1f2937', '#9f1239', '#111827'
  ];

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function canvasTexture(painter) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = SIZE;
    const ctx = cv.getContext('2d');
    painter(ctx, SIZE);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  }

  function paintHiddenBase(ctx, s) {
    const g = ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#4c5f83');
    g.addColorStop(0.46, '#3b4b6b');
    g.addColorStop(1, '#27324f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    const sheen = ctx.createRadialGradient(s * 0.74, s * 0.12, 0, s * 0.74, s * 0.12, s * 0.92);
    sheen.addColorStop(0, 'rgba(196, 224, 255, 0.17)');
    sheen.addColorStop(0.55, 'rgba(196, 224, 255, 0.05)');
    sheen.addColorStop(1, 'rgba(196, 224, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, s, s);

    // top bevel highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = s * 0.012;
    ctx.beginPath();
    ctx.moveTo(s * 0.1, s * 0.045);
    ctx.lineTo(s * 0.9, s * 0.045);
    ctx.stroke();

    // inner frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = s * 0.013;
    rr(ctx, s * 0.05, s * 0.05, s * 0.9, s * 0.9, s * 0.055);
    ctx.stroke();

    // outer edge
    ctx.strokeStyle = 'rgba(3, 8, 19, 0.55)';
    ctx.lineWidth = s * 0.024;
    ctx.strokeRect(s * 0.012, s * 0.012, s * 0.976, s * 0.976);

    // rivets
    ctx.fillStyle = 'rgba(232, 242, 255, 0.12)';
    const dots = [[0.105, 0.105], [0.895, 0.105], [0.105, 0.895], [0.895, 0.895]];
    for (const [dx, dy] of dots) {
      ctx.beginPath();
      ctx.arc(dx * s, dy * s, s * 0.011, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function paintRevealedBase(ctx, s) {
    const g = ctx.createLinearGradient(0, 0, s * 0.9, s);
    g.addColorStop(0, '#fafcff');
    g.addColorStop(0.5, '#eaf0f8');
    g.addColorStop(1, '#d7e1ee');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    // faint inner sheen
    const sheen = ctx.createRadialGradient(s * 0.3, s * 0.2, 0, s * 0.3, s * 0.2, s * 0.9);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, s, s);

    // top bevel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = s * 0.012;
    ctx.beginPath();
    ctx.moveTo(s * 0.1, s * 0.045);
    ctx.lineTo(s * 0.9, s * 0.045);
    ctx.stroke();

    // inner frame
    ctx.strokeStyle = 'rgba(30, 48, 82, 0.12)';
    ctx.lineWidth = s * 0.012;
    rr(ctx, s * 0.05, s * 0.05, s * 0.9, s * 0.9, s * 0.05);
    ctx.stroke();

    // outer edge
    ctx.strokeStyle = 'rgba(22, 35, 60, 0.3)';
    ctx.lineWidth = s * 0.022;
    ctx.strokeRect(s * 0.011, s * 0.011, s * 0.978, s * 0.978);
  }

  function paintNumber(ctx, s, value) {
    if (!value) return;
    const v = Math.min(26, Math.max(1, value));
    const two = v >= 10;
    ctx.font = `800 ${Math.round(s * (two ? 0.4 : 0.5))}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = NUM_COLORS[v] || '#1f2937';
    ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
    ctx.shadowBlur = s * 0.014;
    ctx.shadowOffsetY = s * 0.009;
    ctx.fillText(String(v), s * 0.5, s * 0.53);
    ctx.shadowColor = 'transparent';
  }

  function drawBomb(ctx, s) {
    ctx.save();
    ctx.translate(s * 0.5, s * 0.545);
    const u = s;

    // fuse
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = u * 0.024;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(u * 0.1, -u * 0.13);
    ctx.quadraticCurveTo(u * 0.19, -u * 0.3, u * 0.31, -u * 0.26);
    ctx.stroke();

    // spark
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const rad = k % 2 === 0 ? u * 0.05 : u * 0.018;
      const x = u * 0.325 + Math.cos(a) * rad;
      const y = -u * 0.265 + Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    // spikes
    ctx.strokeStyle = '#0b1220';
    ctx.lineWidth = u * 0.026;
    ctx.lineCap = 'round';
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * u * 0.155, Math.sin(a) * u * 0.155);
      ctx.lineTo(Math.cos(a) * u * 0.235, Math.sin(a) * u * 0.235);
      ctx.stroke();
    }

    // body
    const g = ctx.createRadialGradient(-u * 0.06, -u * 0.075, u * 0.015, 0, 0, u * 0.2);
    g.addColorStop(0, '#64748b');
    g.addColorStop(0.4, '#1e293b');
    g.addColorStop(1, '#020617');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, u * 0.185, 0, Math.PI * 2);
    ctx.fill();

    // highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = u * 0.016;
    ctx.beginPath();
    ctx.arc(0, 0, u * 0.12, Math.PI * 1.02, Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();
  }

  function drawFlag(ctx, s) {
    ctx.save();
    ctx.translate(s * 0.5, s * 0.5);
    const u = s;
    ctx.shadowColor = 'rgba(2, 6, 20, 0.55)';
    ctx.shadowBlur = u * 0.035;
    ctx.shadowOffsetY = u * 0.014;

    // pole
    ctx.fillStyle = '#eef4ff';
    rr(ctx, -u * 0.115, -u * 0.3, u * 0.042, u * 0.5, u * 0.021);
    ctx.fill();

    // banner
    const g = ctx.createLinearGradient(-u * 0.08, -u * 0.3, u * 0.25, -u * 0.05);
    g.addColorStop(0, '#fda4af');
    g.addColorStop(0.5, '#f43f5e');
    g.addColorStop(1, '#be123c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-u * 0.082, -u * 0.286);
    ctx.quadraticCurveTo(u * 0.11, -u * 0.245, u * 0.245, -u * 0.16);
    ctx.quadraticCurveTo(u * 0.1, -u * 0.075, -u * 0.082, -u * 0.022);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(80, 7, 36, 0.4)';
    ctx.lineWidth = u * 0.007;
    ctx.stroke();

    // base
    ctx.fillStyle = '#dbe4f0';
    rr(ctx, -u * 0.2, u * 0.195, u * 0.4, u * 0.05, u * 0.02);
    ctx.fill();
    ctx.strokeStyle = 'rgba(2, 6, 20, 0.3)';
    ctx.lineWidth = u * 0.006;
    ctx.stroke();
    ctx.restore();
  }

  function paintFlag(ctx, s) {
    paintHiddenBase(ctx, s);
    const glow = ctx.createRadialGradient(s * 0.5, s * 0.5, 0, s * 0.5, s * 0.5, s * 0.58);
    glow.addColorStop(0, 'rgba(251, 191, 36, 0.17)');
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
    ctx.lineWidth = s * 0.016;
    rr(ctx, s * 0.043, s * 0.043, s * 0.914, s * 0.914, s * 0.058);
    ctx.stroke();

    drawFlag(ctx, s);
  }

  function paintRevealed(ctx, s, value) {
    paintRevealedBase(ctx, s);
    paintNumber(ctx, s, value);
  }

  function paintMine(ctx, s) {
    paintRevealedBase(ctx, s);
    ctx.fillStyle = 'rgba(248, 113, 113, 0.12)';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(190, 18, 60, 0.18)';
    ctx.lineWidth = s * 0.02;
    rr(ctx, s * 0.043, s * 0.043, s * 0.914, s * 0.914, s * 0.058);
    ctx.stroke();
    drawBomb(ctx, s);
  }

  function paintExploded(ctx, s) {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.03, s * 0.5, s * 0.5, s * 0.78);
    g.addColorStop(0, '#fff7ed');
    g.addColorStop(0.22, '#fecaca');
    g.addColorStop(0.5, '#ef4444');
    g.addColorStop(0.82, '#b91c1c');
    g.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = s * 0.012;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + 0.12;
      ctx.beginPath();
      ctx.moveTo(s * 0.5 + Math.cos(a) * s * 0.3, s * 0.5 + Math.sin(a) * s * 0.3);
      ctx.lineTo(s * 0.5 + Math.cos(a) * s * 0.46, s * 0.5 + Math.sin(a) * s * 0.46);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = s * 0.014;
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.5, s * 0.27, 0, Math.PI * 2);
    ctx.stroke();

    drawBomb(ctx, s);

    ctx.strokeStyle = 'rgba(80, 7, 36, 0.35)';
    ctx.lineWidth = s * 0.022;
    ctx.strokeRect(s * 0.011, s * 0.011, s * 0.978, s * 0.978);
  }

  function paintWrong(ctx, s) {
    paintRevealedBase(ctx, s);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.09)';
    ctx.fillRect(0, 0, s, s);

    ctx.globalAlpha = 0.3;
    drawFlag(ctx, s);
    ctx.globalAlpha = 1;

    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = s * 0.05;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(127, 29, 29, 0.35)';
    ctx.shadowBlur = s * 0.02;
    ctx.beginPath();
    ctx.moveTo(s * 0.3, s * 0.3);
    ctx.lineTo(s * 0.7, s * 0.7);
    ctx.moveTo(s * 0.7, s * 0.3);
    ctx.lineTo(s * 0.3, s * 0.7);
    ctx.stroke();
    ctx.shadowColor = 'transparent';
  }

  const PAINTERS = {
    hidden: (ctx, s) => paintHiddenBase(ctx, s),
    flag: paintFlag,
    mine: paintMine,
    exploded: paintExploded,
    wrong: paintWrong
  };

  const ROUGHNESS = {
    hidden: 0.48,
    revealed: 0.78,
    flag: 0.5,
    mine: 0.62,
    exploded: 0.55,
    wrong: 0.74
  };

  function buildMaterial(state, value) {
    let tex;
    if (state === 'revealed') {
      const v = Math.min(26, Math.max(0, value));
      tex = canvasTexture((ctx, s) => paintRevealed(ctx, s, v));
    } else {
      tex = canvasTexture(PAINTERS[state]);
    }
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: ROUGHNESS[state] ?? 0.6,
      metalness: state === 'hidden' ? 0.1 : 0.02,
      dithering: true
    });
  }

  function materialFor(state, value = 0) {
    const key = state === 'revealed' ? `revealed:${Math.min(26, value)}` : state;
    let mat = materials.get(key);
    if (!mat) {
      mat = buildMaterial(state, value);
      materials.set(key, mat);
    }
    return mat;
  }

  MS.textures = {
    init(renderer) {
      anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      // 预热常用材质，避免第一次翻开时卡顿
      for (let v = 0; v <= 12; v++) materialFor('revealed', v);
      materialFor('hidden');
      materialFor('flag');
      materialFor('mine');
      materialFor('exploded');
      materialFor('wrong');
    },
    materialFor
  };
})();