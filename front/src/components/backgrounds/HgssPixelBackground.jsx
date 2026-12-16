'use client';

import { useEffect, useRef, useState } from 'react';

// 4x4 Ordered Bayer dithering matrix for lush 16-bit SNES/DS gradients
const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function bayer4(x, y) {
  return (BAYER_4[y & 3][x & 3] + 0.5) / 16;
}

function lerpColor(c1, c2, t) {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * t),
    Math.round(c1[1] + (c2[1] - c1[1]) * t),
    Math.round(c1[2] + (c2[2] - c1[2]) * t),
  ];
}

function rgbStr(c) {
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// 8-band 16-bit HeartGold Ecruteak Sunset palette
const HG_SKY = [
  [34, 15, 48],
  [66, 22, 62],
  [118, 34, 60],
  [172, 54, 48],
  [218, 92, 42],
  [244, 142, 52],
  [253, 192, 84],
  [255, 232, 148],
];

// 8-band 16-bit SoulSilver Whirl Islands Moonlit palette
const SS_SKY = [
  [8, 12, 34],
  [14, 24, 58],
  [22, 40, 88],
  [34, 60, 118],
  [52, 84, 146],
  [78, 114, 174],
  [114, 150, 202],
  [164, 196, 228],
];

function drawPixelCircle(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  const r2 = r * r;
  for (let dy = -r; dy <= r; dy++) {
    const span = Math.floor(Math.sqrt(r2 - dy * dy));
    ctx.fillRect(Math.floor(cx - span), Math.floor(cy + dy), span * 2 + 1, 1);
  }
}

function drawPixelEllipse(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const t = dy / ry;
    const span = Math.floor(rx * Math.sqrt(Math.max(0, 1 - t * t)));
    if (span > 0) {
      ctx.fillRect(Math.floor(cx - span), Math.floor(cy + dy), span * 2 + 1, 1);
    }
  }
}

export default function HgssPixelBackground({ theme = 'dual' }) {
  const canvasRef = useRef(null);
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    function handleResize() {
      setIsPortrait(window.innerWidth < window.innerHeight);
    }
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const W = isPortrait ? 240 : 480;
  const H = isPortrait ? 426 : 270;
  const HORIZON_Y = isPortrait ? 296 : 186;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;

    // Pre-generate deterministic 16-bit stars
    const stars = Array.from({ length: isPortrait ? 56 : 72 }, (_, i) => ({
      x: (i * 67 + 19) % W,
      y: (i * 31 + 9) % Math.floor(HORIZON_Y * 0.68),
      phase: (i * 11) % 32,
      size: i % 5 === 0 ? 2 : 1,
      tint: i % 4 === 0 ? '#bae6fd' : i % 7 === 0 ? '#fef08a' : '#ffffff',
    }));

    // Two parallax cloud layers (far + near)
    const clouds = [
      { x: W * 0.06, y: HORIZON_Y * 0.2, scale: isPortrait ? 0.8 : 1.0, speed: 0.08, layer: 0 },
      { x: W * 0.36, y: HORIZON_Y * 0.14, scale: isPortrait ? 0.9 : 1.2, speed: 0.06, layer: 0 },
      { x: W * 0.68, y: HORIZON_Y * 0.23, scale: isPortrait ? 0.85 : 1.1, speed: 0.07, layer: 0 },
      { x: W * 0.9, y: HORIZON_Y * 0.13, scale: isPortrait ? 0.75 : 0.9, speed: 0.05, layer: 0 },
      { x: W * 0.18, y: HORIZON_Y * 0.37, scale: isPortrait ? 0.95 : 1.35, speed: 0.14, layer: 1 },
      { x: W * 0.54, y: HORIZON_Y * 0.33, scale: isPortrait ? 0.9 : 1.25, speed: 0.12, layer: 1 },
      { x: W * 0.84, y: HORIZON_Y * 0.41, scale: isPortrait ? 0.85 : 1.15, speed: 0.15, layer: 1 },
    ];

    // Ecruteak autumn maple leaves & glowing golden/silver feathers
    const particles = Array.from({ length: isPortrait ? 26 : 38 }, (_, i) => ({
      x: (i * 43 + 13) % W,
      y: (i * 29) % H,
      vx: -0.22 - (i % 4) * 0.06,
      vy: 0.28 + (i % 4) * 0.07,
      swayOffset: i * 0.9,
      kind: i % 2 === 0 ? 'leaf' : 'feather',
      colorIdx: i % 4,
    }));

    // Specular water glints
    const glints = Array.from({ length: isPortrait ? 26 : 36 }, (_, i) => ({
      x: (i * 59 + 7) % W,
      y: HORIZON_Y + 4 + ((i * 17) % Math.max(12, H - HORIZON_Y - 12)),
      phase: (i * 7) % 24,
    }));

    // Pre-render static 16-bit Bayer-dithered sky
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = W;
    skyCanvas.height = HORIZON_Y + 4;
    const skyCtx = skyCanvas.getContext('2d', { alpha: false });

    const bands = HG_SKY.length - 1;
    for (let y = 0; y < HORIZON_Y + 4; y++) {
      const ty = Math.min(1, y / (HORIZON_Y - 1));
      const bandF = ty * bands;
      const idx = Math.min(bands - 1, Math.floor(bandF));
      const frac = bandF - idx;

      for (let x = 0; x < W; x++) {
        let mixSS = 0;
        if (theme === 'ss') mixSS = 1;
        else if (theme === 'hg') mixSS = 0;
        else {
          const rawMix = (x / (W - 1) - 0.18) / 0.64;
          mixSS = Math.max(0, Math.min(1, rawMix));
        }

        const d = bayer4(x, y);
        const bandIdx = frac > d ? idx + 1 : idx;

        const hgCol = HG_SKY[bandIdx];
        const ssCol = SS_SKY[bandIdx];

        let finalCol;
        if (mixSS <= 0.01) finalCol = hgCol;
        else if (mixSS >= 0.99) finalCol = ssCol;
        else {
          const ditheredMix =
            mixSS > d ? Math.min(1, mixSS + 0.14) : Math.max(0, mixSS - 0.14);
          finalCol = lerpColor(hgCol, ssCol, ditheredMix);
        }

        skyCtx.fillStyle = rgbStr(finalCol);
        skyCtx.fillRect(x, y, 1, 1);
      }
    }

    function drawCloud16(c) {
      const cx = Math.floor(c.x);
      const cy = Math.floor(c.y);
      const s = c.scale;
      const isSilver = theme === 'ss' || (theme === 'dual' && cx > W * 0.5);

      const shadowCol = isSilver ? '#273b66' : '#9a3b34';
      const midCol = isSilver ? '#5674a6' : '#e07a38';
      const litCol = isSilver ? '#a4c0e4' : '#fbbf4d';
      const rimCol = isSilver ? '#e2effc' : '#fef3c7';

      const lobes = [
        { dx: -16 * s, dy: 2 * s, rx: 12 * s, ry: 5 * s },
        { dx: -4 * s, dy: -2 * s, rx: 15 * s, ry: 8 * s },
        { dx: 11 * s, dy: 0, rx: 13 * s, ry: 6 * s },
        { dx: 22 * s, dy: 3 * s, rx: 9 * s, ry: 4 * s },
      ];

      for (const l of lobes) {
        drawPixelEllipse(ctx, cx + l.dx, cy + l.dy + 2, Math.round(l.rx), Math.round(l.ry), shadowCol);
      }
      for (const l of lobes) {
        drawPixelEllipse(ctx, cx + l.dx, cy + l.dy, Math.round(l.rx), Math.round(l.ry), midCol);
      }
      for (const l of lobes) {
        drawPixelEllipse(
          ctx,
          cx + l.dx,
          cy + l.dy - 1,
          Math.max(2, Math.round(l.rx * 0.85)),
          Math.max(2, Math.round(l.ry * 0.65)),
          litCol
        );
      }
      drawPixelEllipse(ctx, cx - 4 * s, cy - 4 * s, Math.round(9 * s), Math.round(3 * s), rimCol);
      drawPixelEllipse(ctx, cx + 10 * s, cy - 2 * s, Math.round(7 * s), Math.round(2 * s), rimCol);
    }

    function drawMountains() {
      for (let x = 0; x < W; x += 2) {
        const ridge =
          18 +
          Math.floor(
            Math.sin(x * 0.022 + 0.6) * 14 +
              Math.cos(x * 0.048) * 8 +
              Math.sin(x * 0.09) * 3
          );
        const isSS = theme === 'ss' || (theme === 'dual' && x > W * 0.52);
        ctx.fillStyle = isSS ? '#1e335c' : '#5e2438';
        ctx.fillRect(x, HORIZON_Y - ridge, 2, ridge + 2);
      }

      for (let x = 0; x < W; x += 2) {
        const slope =
          Math.cos(x * 0.032) * 0.032 * 14 - Math.sin(x * 0.07) * 0.07 * 7;
        const h =
          11 +
          Math.floor(Math.sin(x * 0.032) * 11 + Math.cos(x * 0.07) * 6);
        const isSS = theme === 'ss' || (theme === 'dual' && x > W * 0.48);

        if (isSS) {
          ctx.fillStyle = slope > 0 ? '#2b4573' : '#132242';
        } else {
          ctx.fillStyle = slope < 0 ? '#782e36' : '#33172b';
        }
        ctx.fillRect(x, HORIZON_Y - h, 2, h + 2);

        if (isSS && slope > 0.12) {
          ctx.fillStyle = '#6485b5';
          ctx.fillRect(x, HORIZON_Y - h, 2, 2);
        } else if (!isSS && slope < -0.12) {
          ctx.fillStyle = '#d97736';
          ctx.fillRect(x, HORIZON_Y - h, 2, 2);
        }
      }
    }

    function drawMapleTree(tx, ty, scale, variant) {
      ctx.fillStyle = '#24121c';
      ctx.fillRect(tx - 1, ty - Math.round(9 * scale), 3, Math.round(10 * scale));
      ctx.fillStyle = '#4a2520';
      ctx.fillRect(tx, ty - Math.round(8 * scale), 1, Math.round(8 * scale));

      const palettes = [
        ['#5c121e', '#991b1b', '#dc2626', '#f97316'],
        ['#5c1c12', '#b45309', '#ea580c', '#facc15'],
        ['#4a1426', '#9f1239', '#e11d48', '#fb923c'],
      ];
      const pal = palettes[variant % palettes.length];
      const r = Math.round(6 * scale);

      drawPixelCircle(ctx, tx, ty - Math.round(11 * scale), r + 1, pal[0]);
      drawPixelCircle(ctx, tx - Math.round(3 * scale), ty - Math.round(10 * scale), r, pal[1]);
      drawPixelCircle(ctx, tx + Math.round(3 * scale), ty - Math.round(10 * scale), r, pal[1]);
      drawPixelCircle(ctx, tx, ty - Math.round(13 * scale), r, pal[2]);
      drawPixelCircle(ctx, tx + Math.round(2 * scale), ty - Math.round(14 * scale), Math.max(2, r - 2), pal[3]);
    }

    function drawBellTower16(baseX, baseY, frameTick) {
      const s = isPortrait ? 0.72 : 1;
      drawPixelEllipse(ctx, baseX + 6 * s, baseY + 4, Math.round(68 * s), Math.round(16 * s), '#1a1122');
      drawPixelEllipse(ctx, baseX + 4 * s, baseY - 2, Math.round(54 * s), Math.round(12 * s), '#29172b');
      drawPixelEllipse(ctx, baseX + 4 * s, baseY - 6, Math.round(38 * s), Math.round(9 * s), '#3d1f2e');

      drawMapleTree(Math.round(baseX - 34 * s), baseY - 3, 1.0 * s, 0);
      drawMapleTree(Math.round(baseX + 34 * s), baseY - 5, 1.0 * s, 2);

      const cx = Math.round(baseX + 4 * s);
      ctx.fillStyle = '#3b3244';
      ctx.fillRect(Math.round(cx - 24 * s), Math.round(baseY - 18 * s), Math.round(48 * s), Math.round(7 * s));

      const tiers = [
        { y: baseY - 29 * s, w: 36 * s, roofW: 50 * s },
        { y: baseY - 41 * s, w: 30 * s, roofW: 44 * s },
        { y: baseY - 53 * s, w: 24 * s, roofW: 38 * s },
        { y: baseY - 65 * s, w: 18 * s, roofW: 32 * s },
        { y: baseY - 77 * s, w: 13 * s, roofW: 26 * s },
      ];

      tiers.forEach((t, i) => {
        const ty = Math.round(t.y);
        const tw = Math.round(t.w);
        const rw = Math.round(t.roofW);
        const th = Math.max(7, Math.round(10 * s));

        ctx.fillStyle = '#261424';
        ctx.fillRect(cx - Math.floor(tw / 2), ty, tw, th);
        ctx.fillStyle = '#6b2024';
        ctx.fillRect(cx - Math.floor(tw / 2) + 1, ty + 1, 2, th - 2);
        ctx.fillStyle = '#a8382c';
        ctx.fillRect(cx + Math.floor(tw / 2) - 2, ty + 1, 2, th - 2);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(cx - Math.floor(tw / 2) - 1, ty + th - 2, tw + 2, 2);

        ctx.fillStyle = '#140c1c';
        ctx.fillRect(cx - Math.floor(rw / 2), ty - 3, rw, 4);
        ctx.fillRect(cx - Math.floor(rw / 2) + 3, ty - 5, rw - 6, 2);
        ctx.fillRect(cx - Math.floor(rw / 2) - 2, ty - 4, 3, 2);
        ctx.fillRect(cx + Math.floor(rw / 2) - 1, ty - 4, 3, 2);

        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(cx - Math.floor(rw / 2) - 1, ty - 3, rw + 2, 1);

        const flicker = ((frameTick >> 3) + i * 2) % 5 !== 0;
        ctx.fillStyle = flicker ? '#fef08a' : '#fbbf24';
        ctx.fillRect(cx - 2, ty + 3, 4, 4);
      });

      const spireTop = Math.round(baseY - 98 * s);
      ctx.fillStyle = '#180e20';
      ctx.fillRect(cx - 1, spireTop, 3, Math.round(18 * s));
      ctx.fillStyle = '#fde047';
      for (let r = 0; r < 3; r++) {
        ctx.fillRect(cx - 2, spireTop + 4 + r * 3, 5, 1);
      }
      ctx.fillStyle = (frameTick >> 3) % 2 === 0 ? '#ffffff' : '#fde047';
      ctx.fillRect(cx - 1, spireTop - 2, 3, 3);
    }

    function drawWhirlIslands16(baseX, baseY, frameTick) {
      const s = isPortrait ? 0.72 : 1;
      ctx.fillStyle = '#0c162e';
      ctx.fillRect(Math.round(baseX - 58 * s), Math.round(baseY - 9 * s), Math.round(116 * s), Math.round(15 * s));
      ctx.fillRect(Math.round(baseX - 46 * s), Math.round(baseY - 22 * s), Math.round(38 * s), Math.round(15 * s));
      ctx.fillRect(Math.round(baseX - 38 * s), Math.round(baseY - 35 * s), Math.round(24 * s), Math.round(15 * s));
      ctx.fillRect(Math.round(baseX - 32 * s), Math.round(baseY - 44 * s), Math.round(11 * s), Math.round(11 * s));

      ctx.fillRect(Math.round(baseX - 4 * s), Math.round(baseY - 30 * s), Math.round(52 * s), Math.round(22 * s));
      ctx.fillRect(Math.round(baseX + 7 * s), Math.round(baseY - 44 * s), Math.round(34 * s), Math.round(17 * s));
      ctx.fillRect(Math.round(baseX + 14 * s), Math.round(baseY - 56 * s), Math.round(18 * s), Math.round(13 * s));
      ctx.fillRect(Math.round(baseX + 20 * s), Math.round(baseY - 63 * s), Math.round(7 * s), Math.round(9 * s));

      ctx.fillStyle = '#1d325c';
      ctx.fillRect(Math.round(baseX - 42 * s), Math.round(baseY - 21 * s), Math.round(18 * s), Math.round(11 * s));
      ctx.fillRect(Math.round(baseX), Math.round(baseY - 29 * s), Math.round(24 * s), Math.round(18 * s));
      ctx.fillRect(Math.round(baseX + 9 * s), Math.round(baseY - 43 * s), Math.round(16 * s), Math.round(15 * s));

      ctx.fillStyle = '#4c6d9e';
      ctx.fillRect(Math.round(baseX + 20 * s), Math.round(baseY - 63 * s), 2, Math.round(9 * s));
      ctx.fillRect(Math.round(baseX + 14 * s), Math.round(baseY - 56 * s), 2, Math.round(13 * s));
      ctx.fillRect(Math.round(baseX - 32 * s), Math.round(baseY - 44 * s), 2, Math.round(11 * s));

      const pulse = (frameTick >> 3) % 3;
      ctx.fillStyle = '#070f21';
      ctx.fillRect(Math.round(baseX + 12 * s), Math.round(baseY - 20 * s), Math.round(14 * s), Math.round(13 * s));
      ctx.fillStyle = pulse === 0 ? '#0284c7' : '#38bdf8';
      ctx.fillRect(Math.round(baseX + 14 * s), Math.round(baseY - 18 * s), Math.round(10 * s), Math.round(10 * s));
      ctx.fillStyle = pulse === 1 ? '#e0f2fe' : '#bae6fd';
      ctx.fillRect(Math.round(baseX + 16 * s), Math.round(baseY - 15 * s), Math.round(6 * s), Math.round(6 * s));

      // Animated whirlpool
      const wpX = Math.round(baseX - 30 * s);
      const wpY = Math.round(baseY + 16 * s);
      const wpPhase = (frameTick >> 1) % 8;
      drawPixelEllipse(ctx, wpX, wpY, Math.round(20 * s), Math.round(5 * s), '#132a54');
      drawPixelEllipse(ctx, wpX, wpY, Math.round(13 * s), Math.round(3 * s), '#254c8a');
      drawPixelEllipse(ctx, wpX, wpY, Math.round(6 * s), 2, '#09152e');

      ctx.fillStyle = '#e0f2fe';
      const arcOffset = Math.floor(Math.cos(wpPhase * 0.78) * 10 * s);
      ctx.fillRect(wpX + arcOffset - 3, wpY - 2, Math.round(8 * s), 1);
      ctx.fillRect(wpX - arcOffset - 3, wpY + 2, Math.round(8 * s), 1);
    }

    let animId = 0;
    let tick = 0;
    let lastTime = 0;

    function render(now) {
      animId = requestAnimationFrame(render);
      if (now - lastTime < 33) return;
      lastTime = now;
      tick++;

      // 1. Sky
      ctx.drawImage(skyCanvas, 0, 0);

      // 2. Stars
      for (const s of stars) {
        if (theme === 'hg' && s.y > HORIZON_Y * 0.25) continue;
        if (theme === 'dual' && s.x < W * 0.36 && s.y > HORIZON_Y * 0.22) continue;
        const blink = (tick + s.phase) % 32;
        if (blink < 5) continue;

        ctx.fillStyle = s.tint;
        ctx.fillRect(s.x, s.y, 1, 1);
        if (s.size === 2 && blink > 18) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(s.x - 1, s.y, 3, 1);
          ctx.fillRect(s.x, s.y - 1, 1, 3);
        }
      }

      // 3. Sun (HeartGold)
      const sunX = theme === 'hg' ? Math.round(W * 0.5) : Math.round(W * 0.23);
      const sunY = Math.round(HORIZON_Y * 0.73);
      if (theme === 'dual' || theme === 'hg') {
        const pulse = (tick >> 3) % 2;
        const rScale = isPortrait ? 0.78 : 1;
        drawPixelCircle(ctx, sunX, sunY, Math.round((32 + pulse * 2) * rScale), 'rgba(253, 186, 116, 0.16)');
        drawPixelCircle(ctx, sunX, sunY, Math.round((24 + pulse) * rScale), 'rgba(253, 224, 71, 0.28)');
        drawPixelCircle(ctx, sunX, sunY, Math.round(17 * rScale), '#fbbf24');
        drawPixelCircle(ctx, sunX, sunY, Math.round(14 * rScale), '#fde047');
        drawPixelCircle(ctx, sunX, sunY - 1, Math.round(10 * rScale), '#fef9c3');
      }

      // 4. Moon (SoulSilver)
      const moonX = theme === 'ss' ? Math.round(W * 0.5) : Math.round(W * 0.78);
      const moonY = Math.round(HORIZON_Y * 0.31);
      if (theme === 'dual' || theme === 'ss') {
        const pulse = (tick >> 4) % 2;
        const rScale = isPortrait ? 0.8 : 1;
        drawPixelCircle(ctx, moonX, moonY, Math.round((26 + pulse * 2) * rScale), 'rgba(186, 230, 253, 0.12)');
        drawPixelCircle(ctx, moonX, moonY, Math.round(19 * rScale), 'rgba(224, 242, 254, 0.22)');
        drawPixelCircle(ctx, moonX, moonY, Math.round(14 * rScale), '#cbd5e1');
        drawPixelCircle(ctx, moonX - 1, moonY - 1, Math.round(12 * rScale), '#f1f5f9');
        drawPixelCircle(ctx, moonX - 2, moonY - 2, Math.round(9 * rScale), '#ffffff');
      }

      // 5. Far clouds
      for (const c of clouds) {
        if (c.layer !== 0) continue;
        c.x += c.speed;
        if (c.x > W + 45) c.x = -55;
        drawCloud16(c);
      }

      // 6. Mountains
      drawMountains();

      // 7. Near clouds
      for (const c of clouds) {
        if (c.layer !== 1) continue;
        c.x += c.speed;
        if (c.x > W + 55) c.x = -65;
        drawCloud16(c);
      }

      // 8. Water
      for (let y = HORIZON_Y; y < H; y++) {
        const depth = (y - HORIZON_Y) / Math.max(1, H - HORIZON_Y);
        for (let x = 0; x < W; x += 4) {
          let mixSS = 0;
          if (theme === 'ss') mixSS = 1;
          else if (theme === 'dual') {
            mixSS = Math.max(0, Math.min(1, (x / W - 0.2) / 0.6));
          }

          const hgWater =
            depth < 0.22
              ? [164, 68, 42]
              : depth < 0.55
              ? [98, 34, 44]
              : [42, 18, 34];
          const ssWater =
            depth < 0.22
              ? [38, 72, 128]
              : depth < 0.55
              ? [22, 46, 90]
              : [11, 24, 52];

          const col = lerpColor(hgWater, ssWater, mixSS);
          ctx.fillStyle = rgbStr(col);
          ctx.fillRect(x, y, 4, 1);
        }

        if (y % 2 === 0) {
          const waveShift = Math.floor(Math.sin(tick * 0.16 + y * 0.45) * 6);
          if (theme === 'dual' || theme === 'hg') {
            const rw = Math.max(6, Math.round((isPortrait ? 34 : 56) - depth * 28));
            ctx.fillStyle = y % 4 === 0 ? '#fef08a' : '#f59e0b';
            ctx.fillRect(sunX - rw / 2 + waveShift, y, rw, 1);
          }
          if (theme === 'dual' || theme === 'ss') {
            const rw = Math.max(5, Math.round((isPortrait ? 28 : 44) - depth * 22));
            ctx.fillStyle = y % 4 === 0 ? '#f1f5f9' : '#7dd3fc';
            ctx.fillRect(moonX - rw / 2 - waveShift, y, rw, 1);
          }
        }
      }

      // Water glints
      for (const g of glints) {
        if ((tick + g.phase) % 18 > 3) continue;
        const isSS = theme === 'ss' || (theme === 'dual' && g.x > W * 0.5);
        ctx.fillStyle = isSS ? '#e0f2fe' : '#fef08a';
        ctx.fillRect(g.x, g.y, 3, 1);
      }

      // 9. Landmarks positioned proportionally for both Portrait & Landscape
      if (theme === 'dual' || theme === 'hg') {
        const bx = theme === 'hg' ? Math.round(W * 0.24) : Math.round(W * 0.17);
        drawBellTower16(bx, HORIZON_Y + 14, tick);
      }
      if (theme === 'dual' || theme === 'ss') {
        const wx = theme === 'ss' ? Math.round(W * 0.76) : Math.round(W * 0.83);
        drawWhirlIslands16(wx, HORIZON_Y + 14, tick);
      }

      // 10. Foreground swaying tall grass
      const sway = Math.floor(Math.sin(tick * 0.12) * 2);
      for (let gx = 0; gx < W; gx += 6) {
        const edgeDist = Math.min(gx, W - gx);
        if (edgeDist > W * 0.25 && gx % 24 !== 0) continue;
        const gh = 8 + ((gx * 11) % 14);
        ctx.fillStyle = '#090a14';
        ctx.fillRect(gx, H - gh, 3, gh);
        ctx.fillRect(gx + sway, H - gh - 4, 2, 5);
        ctx.fillStyle = '#1b2038';
        ctx.fillRect(gx + 1, H - gh + 2, 1, gh - 2);
      }

      // 11. Floating leaves & feathers
      const leafColors = ['#ef4444', '#f97316', '#facc15', '#fb7185'];
      const featherColors = ['#ffffff', '#e2e8f0', '#bae6fd', '#fde68a'];

      for (const p of particles) {
        p.x += p.vx + Math.sin(tick * 0.08 + p.swayOffset) * 0.25;
        p.y += p.vy;

        if (p.y > H + 6) {
          p.y = -6;
          p.x = (p.x + W + 50) % W;
        }
        if (p.x < -6) p.x = W + 4;

        const px = Math.floor(p.x);
        const py = Math.floor(p.y);
        const useSilver =
          theme === 'ss' || (theme === 'dual' && p.kind === 'feather');

        if (useSilver) {
          ctx.fillStyle = featherColors[p.colorIdx];
          ctx.fillRect(px, py, 3, 1);
          ctx.fillRect(px + 1, py + 1, 3, 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(px + 1, py, 1, 1);
        } else {
          ctx.fillStyle = leafColors[p.colorIdx];
          ctx.fillRect(px, py, 3, 2);
          ctx.fillRect(px + 1, py - 1, 2, 1);
          ctx.fillRect(px - 1, py + 1, 1, 1);
        }
      }
    }

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [theme, W, H, HORIZON_Y, isPortrait]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#090a14]">
      {/* 16-bit Responsive Pixel-Art Scenery Canvas */}
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full h-full object-cover"
        style={{ imageRendering: 'pixelated' }}
      />

      {/* Original Animated Sprites of Ho-Oh & Lugia (responsive size & placement) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {(theme === 'dual' || theme === 'hg') && (
          <div
            className={`hgss-legendary-hooh absolute transition-all duration-500 ease-out ${
              theme === 'hg'
                ? 'left-[4%] sm:left-[12%] top-[12%] sm:top-[20%]'
                : 'left-[1%] sm:left-[5%] lg:left-[8%] top-[11%] sm:top-[20%]'
            }`}
          >
            <img
              src="/sprites/legendaries/ho-oh-anim.gif"
              alt="Ho-Oh"
              className="hgss-sprite-hooh h-20 sm:h-40 lg:h-48 w-auto max-w-none opacity-85 sm:opacity-100"
              style={{ imageRendering: 'pixelated' }}
            />
          </div>
        )}

        {(theme === 'dual' || theme === 'ss') && (
          <div
            className={`hgss-legendary-lugia absolute transition-all duration-500 ease-out ${
              theme === 'ss'
                ? 'right-[4%] sm:right-[12%] top-[12%] sm:top-[20%]'
                : 'right-[1%] sm:right-[4%] lg:right-[6%] top-[11%] sm:top-[20%]'
            }`}
          >
            <img
              src="/sprites/legendaries/lugia-anim.gif"
              alt="Lugia"
              className="hgss-sprite-lugia h-20 sm:h-40 lg:h-48 w-auto max-w-none opacity-85 sm:opacity-100"
              style={{ imageRendering: 'pixelated' }}
            />
          </div>
        )}
      </div>

      {/* Subtle Nintendo DS / 16-bit LCD grid */}
      <div className="hgss-ds-grid absolute inset-0" />

      {/* Gentle vignette for crisp UI readability */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 52%, rgba(9,10,20,0.08) 0%, rgba(9,10,20,0.44) 100%)',
        }}
      />
    </div>
  );
}
