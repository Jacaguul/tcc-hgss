'use client';

import { useEffect, useRef } from 'react';

// 16-bit widescreen internal resolution (480x270 = crisp 4x integer scale on 1080p)
const W = 480;
const H = 270;
const HORIZON_Y = 186;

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;

    // Pre-generate deterministic 16-bit stars
    const stars = Array.from({ length: 72 }, (_, i) => ({
      x: (i * 67 + 19) % W,
      y: (i * 31 + 9) % 126,
      phase: (i * 11) % 32,
      size: i % 5 === 0 ? 2 : 1,
      tint: i % 4 === 0 ? '#bae6fd' : i % 7 === 0 ? '#fef08a' : '#ffffff',
    }));

    // Two parallax cloud layers (far + near)
    const clouds = [
      { x: 24, y: 38, scale: 1.0, speed: 0.08, layer: 0 },
      { x: 155, y: 26, scale: 1.2, speed: 0.06, layer: 0 },
      { x: 300, y: 42, scale: 1.1, speed: 0.07, layer: 0 },
      { x: 418, y: 24, scale: 0.9, speed: 0.05, layer: 0 },
      { x: 85, y: 70, scale: 1.35, speed: 0.14, layer: 1 },
      { x: 248, y: 62, scale: 1.25, speed: 0.12, layer: 1 },
      { x: 392, y: 76, scale: 1.15, speed: 0.15, layer: 1 },
    ];

    // Ecruteak autumn maple leaves & glowing golden/silver feathers
    const particles = Array.from({ length: 38 }, (_, i) => ({
      x: (i * 43 + 13) % W,
      y: (i * 29) % H,
      vx: -0.22 - (i % 4) * 0.06,
      vy: 0.28 + (i % 4) * 0.07,
      swayOffset: i * 0.9,
      kind: i % 2 === 0 ? 'leaf' : 'feather',
      colorIdx: i % 4,
    }));

    // Specular water glints
    const glints = Array.from({ length: 36 }, (_, i) => ({
      x: (i * 59 + 7) % W,
      y: HORIZON_Y + 4 + ((i * 17) % (H - HORIZON_Y - 12)),
      phase: (i * 7) % 24,
    }));

    // Pre-render static 16-bit Bayer-dithered sky + distant mountain backdrop into an offscreen buffer
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = W;
    skyCanvas.height = HORIZON_Y + 4;
    const skyCtx = skyCanvas.getContext('2d', { alpha: false });

    function buildSkyBuffer() {
      const bands = HG_SKY.length - 1;
      for (let y = 0; y < HORIZON_Y + 4; y++) {
        const ty = Math.min(1, y / (HORIZON_Y - 1));
        const bandF = ty * bands;
        const idx = Math.min(bands - 1, Math.floor(bandF));
        const frac = bandF - idx;

        for (let x = 0; x < W; x++) {
          let mixSS = 0;
          if (theme === 'ss') {
            mixSS = 1;
          } else if (theme === 'hg') {
            mixSS = 0;
          } else {
            const rawMix = (x / (W - 1) - 0.18) / 0.64;
            mixSS = Math.max(0, Math.min(1, rawMix));
          }

          const d = bayer4(x, y);
          const bandIdx = frac > d ? idx + 1 : idx;

          const hgCol = HG_SKY[bandIdx];
          const ssCol = SS_SKY[bandIdx];

          let finalCol;
          if (mixSS <= 0.01) {
            finalCol = hgCol;
          } else if (mixSS >= 0.99) {
            finalCol = ssCol;
          } else {
            const ditheredMix =
              mixSS > d ? Math.min(1, mixSS + 0.14) : Math.max(0, mixSS - 0.14);
            finalCol = lerpColor(hgCol, ssCol, ditheredMix);
          }

          skyCtx.fillStyle = rgbStr(finalCol);
          skyCtx.fillRect(x, y, 1, 1);
        }
      }
    }

    buildSkyBuffer();

    // 16-bit layered fluffy cloud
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

      // Shadow underside
      for (const l of lobes) {
        drawPixelEllipse(ctx, cx + l.dx, cy + l.dy + 2, Math.round(l.rx), Math.round(l.ry), shadowCol);
      }
      // Midtone body
      for (const l of lobes) {
        drawPixelEllipse(ctx, cx + l.dx, cy + l.dy, Math.round(l.rx), Math.round(l.ry), midCol);
      }
      // Lit upper half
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
      // Top specular rim
      drawPixelEllipse(ctx, cx - 4 * s, cy - 4 * s, Math.round(9 * s), Math.round(3 * s), rimCol);
      drawPixelEllipse(ctx, cx + 10 * s, cy - 2 * s, Math.round(7 * s), Math.round(2 * s), rimCol);
    }

    // 16-bit faceted parallax mountain ranges
    function drawMountains() {
      // Far atmospheric range
      for (let x = 0; x < W; x += 2) {
        const ridge =
          18 +
          Math.floor(
            Math.sin(x * 0.018 + 0.6) * 14 +
              Math.cos(x * 0.043) * 8 +
              Math.sin(x * 0.09) * 3
          );
        const isSS = theme === 'ss' || (theme === 'dual' && x > W * 0.52);
        ctx.fillStyle = isSS ? '#1e335c' : '#5e2438';
        ctx.fillRect(x, HORIZON_Y - ridge, 2, ridge + 2);
      }

      // Nearer shaded peaks with directional rim highlights
      for (let x = 0; x < W; x += 2) {
        const slope =
          Math.cos(x * 0.028) * 0.028 * 14 - Math.sin(x * 0.065) * 0.065 * 7;
        const h =
          11 +
          Math.floor(
            Math.sin(x * 0.028) * 11 + Math.cos(x * 0.065) * 6
          );
        const isSS = theme === 'ss' || (theme === 'dual' && x > W * 0.48);

        if (isSS) {
          ctx.fillStyle = slope > 0 ? '#2b4573' : '#132242';
        } else {
          ctx.fillStyle = slope < 0 ? '#782e36' : '#33172b';
        }
        ctx.fillRect(x, HORIZON_Y - h, 2, h + 2);

        // Rim highlight pixel on peak crest
        if (isSS && slope > 0.12) {
          ctx.fillStyle = '#6485b5';
          ctx.fillRect(x, HORIZON_Y - h, 2, 2);
        } else if (!isSS && slope < -0.12) {
          ctx.fillStyle = '#d97736';
          ctx.fillRect(x, HORIZON_Y - h, 2, 2);
        }
      }
    }

    // 16-bit Autumn Maple Tree cluster
    function drawMapleTree(tx, ty, scale, variant) {
      // Trunk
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

    // Detailed 16-bit Ecruteak Bell Tower (Tin Tower) + Torii Gate + Autumn Grove
    function drawBellTower16(baseX, baseY, frameTick) {
      // Layered terraced hill
      drawPixelEllipse(ctx, baseX + 8, baseY + 4, 72, 18, '#1a1122');
      drawPixelEllipse(ctx, baseX + 6, baseY - 2, 58, 14, '#29172b');
      drawPixelEllipse(ctx, baseX + 6, baseY - 7, 42, 10, '#3d1f2e');

      // Warm sunset rim on hill crest
      ctx.fillStyle = '#9a3b2c';
      ctx.fillRect(baseX - 24, baseY - 16, 62, 2);

      // Back autumn maple grove
      drawMapleTree(baseX - 38, baseY - 4, 1.15, 0);
      drawMapleTree(baseX - 25, baseY - 10, 1.0, 1);
      drawMapleTree(baseX + 38, baseY - 8, 1.1, 2);
      drawMapleTree(baseX + 50, baseY - 2, 1.25, 1);

      // Classic Ecruteak Red Torii Gate on the right hillside path
      const gx = baseX + 32;
      const gy = baseY - 6;
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(gx - 7, gy - 12, 2, 12);
      ctx.fillRect(gx + 5, gy - 12, 2, 12);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(gx - 10, gy - 14, 20, 2);
      ctx.fillRect(gx - 8, gy - 10, 16, 2);
      ctx.fillStyle = '#18101c';
      ctx.fillRect(gx - 11, gy - 15, 22, 1);

      // Stone foundation platform for Bell Tower
      const cx = baseX + 6;
      ctx.fillStyle = '#3b3244';
      ctx.fillRect(cx - 26, baseY - 20, 52, 7);
      ctx.fillStyle = '#5c4e66';
      ctx.fillRect(cx - 24, baseY - 20, 48, 2);
      ctx.fillStyle = '#241d2b';
      ctx.fillRect(cx - 8, baseY - 18, 16, 5); // steps

      // 5 Pagoda Stories with 16-bit shading, lacquer trim & warm shoji windows
      const tiers = [
        { y: baseY - 31, w: 38, roofW: 52 },
        { y: baseY - 44, w: 32, roofW: 46 },
        { y: baseY - 57, w: 26, roofW: 40 },
        { y: baseY - 70, w: 20, roofW: 34 },
        { y: baseY - 83, w: 14, roofW: 28 },
      ];

      tiers.forEach((t, i) => {
        // Dark timber core
        ctx.fillStyle = '#261424';
        ctx.fillRect(cx - t.w / 2, t.y, t.w, 11);

        // Red-lacquer pillar accents & sunlit right edge
        ctx.fillStyle = '#6b2024';
        ctx.fillRect(cx - t.w / 2 + 1, t.y + 1, 3, 9);
        ctx.fillRect(cx + t.w / 2 - 4, t.y + 1, 3, 9);
        ctx.fillStyle = '#a8382c';
        ctx.fillRect(cx + t.w / 2 - 2, t.y + 1, 2, 9);

        // Balcony rail
        ctx.fillStyle = '#b45309';
        ctx.fillRect(cx - t.w / 2 - 2, t.y + 8, t.w + 4, 2);

        // Sweeping curved pagoda roof (3-tone slate + gold trim)
        ctx.fillStyle = '#140c1c';
        ctx.fillRect(cx - t.roofW / 2, t.y - 3, t.roofW, 4);
        ctx.fillRect(cx - t.roofW / 2 + 4, t.y - 5, t.roofW - 8, 2);
        // Upturned eaves tips
        ctx.fillRect(cx - t.roofW / 2 - 3, t.y - 5, 4, 3);
        ctx.fillRect(cx + t.roofW / 2 - 1, t.y - 5, 4, 3);

        // Roof tile highlight
        ctx.fillStyle = '#3b2848';
        ctx.fillRect(cx - t.roofW / 2 + 5, t.y - 4, t.roofW - 10, 1);

        // Gleaming gold roof trim
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(cx - t.roofW / 2 - 2, t.y - 3, t.roofW + 4, 1);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - t.roofW / 2 - 2, t.y - 4, 2, 1);
        ctx.fillRect(cx + t.roofW / 2, t.y - 4, 2, 1);

        // Warm glowing shoji windows with subtle flicker
        const flicker = ((frameTick >> 3) + i * 2) % 5 !== 0;
        const glowColor = flicker ? '#fef08a' : '#fbbf24';
        ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
        ctx.fillRect(cx - 4, t.y + 2, 8, 6);
        ctx.fillStyle = glowColor;
        ctx.fillRect(cx - 2, t.y + 3, 4, 4);
      });

      // Ornate Golden Spire (Sorin)
      ctx.fillStyle = '#180e20';
      ctx.fillRect(cx - 1, baseY - 106, 3, 20);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(cx, baseY - 106, 1, 19);
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx - 3, baseY - 101 + r * 3, 7, 1);
      }
      // Glowing jewel orb at very top
      const orbGlow = (frameTick >> 3) % 2 === 0;
      ctx.fillStyle = orbGlow ? '#ffffff' : '#fde047';
      ctx.fillRect(cx - 1, baseY - 109, 3, 3);

      // Foreground maple tree
      drawMapleTree(baseX - 48, baseY + 4, 1.35, 2);
    }

    // Detailed 16-bit Whirl Islands + Animated Ocean Whirlpools (Right)
    function drawWhirlIslands16(baseX, baseY, frameTick) {
      // Main rocky island mass (4-tone 16-bit rock shading)
      // Shadow base
      ctx.fillStyle = '#0c162e';
      ctx.fillRect(baseX - 64, baseY - 10, 126, 16);
      // Left spire
      ctx.fillRect(baseX - 50, baseY - 24, 42, 16);
      ctx.fillRect(baseX - 42, baseY - 38, 26, 16);
      ctx.fillRect(baseX - 35, baseY - 48, 12, 12);
      // Right main cliff spire
      ctx.fillRect(baseX - 4, baseY - 32, 56, 24);
      ctx.fillRect(baseX + 8, baseY - 48, 36, 18);
      ctx.fillRect(baseX + 16, baseY - 60, 20, 14);
      ctx.fillRect(baseX + 22, baseY - 68, 8, 10);

      // Midtone rock facets
      ctx.fillStyle = '#1d325c';
      ctx.fillRect(baseX - 46, baseY - 23, 20, 12);
      ctx.fillRect(baseX - 38, baseY - 37, 14, 14);
      ctx.fillRect(baseX - 33, baseY - 47, 6, 10);
      ctx.fillRect(baseX, baseY - 31, 26, 20);
      ctx.fillRect(baseX + 10, baseY - 47, 18, 16);
      ctx.fillRect(baseX + 17, baseY - 59, 10, 12);

      // Lighter rock highlights facing the moon
      ctx.fillStyle = '#4c6d9e';
      ctx.fillRect(baseX - 35, baseY - 48, 3, 12);
      ctx.fillRect(baseX - 42, baseY - 38, 3, 14);
      ctx.fillRect(baseX + 22, baseY - 68, 3, 10);
      ctx.fillRect(baseX + 16, baseY - 60, 3, 14);
      ctx.fillRect(baseX + 8, baseY - 48, 3, 18);
      ctx.fillRect(baseX - 4, baseY - 32, 3, 20);

      // Crisp silver moonlight rim pixels
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(baseX + 22, baseY - 68, 2, 5);
      ctx.fillRect(baseX + 16, baseY - 60, 1, 9);
      ctx.fillRect(baseX - 35, baseY - 48, 1, 7);

      // Luminous Lugia Cavern Entrance
      const pulse = (frameTick >> 3) % 3;
      ctx.fillStyle = '#070f21';
      ctx.fillRect(baseX + 14, baseY - 22, 16, 14);
      ctx.fillStyle = pulse === 0 ? '#0284c7' : '#38bdf8';
      ctx.fillRect(baseX + 16, baseY - 20, 12, 11);
      ctx.fillStyle = pulse === 1 ? '#e0f2fe' : '#bae6fd';
      ctx.fillRect(baseX + 19, baseY - 17, 6, 7);

      // Animated pixel sea foam lapping the base of the cliffs
      const foamShift = (frameTick >> 2) % 6;
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(baseX - 66 + (foamShift % 3), baseY + 4, 130, 2);
      ctx.fillStyle = '#ffffff';
      for (let fx = baseX - 60; fx < baseX + 56; fx += 14) {
        ctx.fillRect(fx + foamShift, baseY + 3, 7, 1);
      }

      // Animated 16-bit Ocean Whirlpools in front of the islands!
      const wpX = baseX - 36;
      const wpY = baseY + 18;
      const wpPhase = (frameTick >> 1) % 8;
      drawPixelEllipse(ctx, wpX, wpY, 22, 6, '#132a54');
      drawPixelEllipse(ctx, wpX, wpY, 15, 4, '#254c8a');
      drawPixelEllipse(ctx, wpX, wpY, 7, 2, '#09152e');

      // Rotating foam arcs on the whirlpool
      ctx.fillStyle = '#e0f2fe';
      const arcOffset = Math.floor(Math.cos(wpPhase * 0.78) * 12);
      ctx.fillRect(wpX + arcOffset - 4, wpY - 3, 9, 1);
      ctx.fillRect(wpX - arcOffset - 4, wpY + 3, 9, 1);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(wpX - arcOffset - 6, wpY - 1, 6, 1);
      ctx.fillRect(wpX + arcOffset + 2, wpY + 1, 6, 1);
    }

    let animId = 0;
    let tick = 0;
    let lastTime = 0;

    function render(now) {
      animId = requestAnimationFrame(render);
      // ~30 FPS for fluid 16-bit motion while keeping pixels crisp
      if (now - lastTime < 33) return;
      lastTime = now;
      tick++;

      // 1. Pre-rendered 16-bit Bayer-dithered sky
      ctx.drawImage(skyCanvas, 0, 0);

      // 2. Twinkling 16-bit stars & 4-point diamond sparkles
      for (const s of stars) {
        if (theme === 'hg' && s.y > 48) continue;
        if (theme === 'dual' && s.x < W * 0.36 && s.y > 42) continue;
        const blink = (tick + s.phase) % 32;
        if (blink < 5) continue;

        ctx.fillStyle = s.tint;
        ctx.fillRect(s.x, s.y, 1, 1);
        if (s.size === 2 && blink > 18) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(s.x - 1, s.y, 3, 1);
          ctx.fillRect(s.x, s.y - 1, 1, 3);
          if (blink > 25) {
            ctx.fillStyle = 'rgba(186, 230, 253, 0.7)';
            ctx.fillRect(s.x - 2, s.y, 5, 1);
            ctx.fillRect(s.x, s.y - 2, 1, 5);
          }
        }
      }

      // 3. 16-bit Golden Sun (HeartGold)
      if (theme === 'dual' || theme === 'hg') {
        const sunX = theme === 'hg' ? 240 : 108;
        const sunY = 136;
        const pulse = (tick >> 3) % 2;

        drawPixelCircle(ctx, sunX, sunY, 32 + pulse * 2, 'rgba(253, 186, 116, 0.16)');
        drawPixelCircle(ctx, sunX, sunY, 24 + pulse, 'rgba(253, 224, 71, 0.28)');
        drawPixelCircle(ctx, sunX, sunY, 17, '#fbbf24');
        drawPixelCircle(ctx, sunX, sunY, 14, '#fde047');
        drawPixelCircle(ctx, sunX, sunY - 1, 10, '#fef9c3');
      }

      // 4. 16-bit Silver Full Moon (SoulSilver)
      if (theme === 'dual' || theme === 'ss') {
        const moonX = theme === 'ss' ? 240 : 374;
        const moonY = 58;
        const pulse = (tick >> 4) % 2;

        drawPixelCircle(ctx, moonX, moonY, 26 + pulse * 2, 'rgba(186, 230, 253, 0.12)');
        drawPixelCircle(ctx, moonX, moonY, 19, 'rgba(224, 242, 254, 0.22)');
        drawPixelCircle(ctx, moonX, moonY, 14, '#cbd5e1');
        drawPixelCircle(ctx, moonX - 1, moonY - 1, 12, '#f1f5f9');
        drawPixelCircle(ctx, moonX - 2, moonY - 2, 9, '#ffffff');
        // Shaded moon craters
        drawPixelCircle(ctx, moonX + 3, moonY - 3, 3, '#cbd5e1');
        drawPixelCircle(ctx, moonX - 4, moonY + 4, 2, '#cbd5e1');
        drawPixelCircle(ctx, moonX + 5, moonY + 4, 2, '#94a3b8');
      }

      // 5. Far parallax clouds
      for (const c of clouds) {
        if (c.layer !== 0) continue;
        c.x += c.speed;
        if (c.x > W + 45) c.x = -55;
        drawCloud16(c);
      }

      // 6. 16-bit Faceted Mountain Ranges
      drawMountains();

      // 7. Near parallax clouds
      for (const c of clouds) {
        if (c.layer !== 1) continue;
        c.x += c.speed;
        if (c.x > W + 55) c.x = -65;
        drawCloud16(c);
      }

      // 8. 16-bit Animated Ocean & Johto Lake (y: HORIZON_Y..H)
      for (let y = HORIZON_Y; y < H; y++) {
        const depth = (y - HORIZON_Y) / (H - HORIZON_Y);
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

        // Shimmering sun & moon water reflection paths
        if (y % 2 === 0) {
          const waveShift = Math.floor(Math.sin(tick * 0.16 + y * 0.45) * 7);
          if (theme === 'dual' || theme === 'hg') {
            const sx = theme === 'hg' ? 240 : 108;
            const rw = Math.max(8, 56 - Math.floor(depth * 36));
            ctx.fillStyle = y % 4 === 0 ? '#fef08a' : '#f59e0b';
            ctx.fillRect(sx - rw / 2 + waveShift, y, rw, 1);
          }
          if (theme === 'dual' || theme === 'ss') {
            const mx = theme === 'ss' ? 240 : 374;
            const rw = Math.max(6, 44 - Math.floor(depth * 28));
            ctx.fillStyle = y % 4 === 0 ? '#f1f5f9' : '#7dd3fc';
            ctx.fillRect(mx - rw / 2 - waveShift, y, rw, 1);
          }
        }
      }

      // Sparkling specular water glints
      for (const g of glints) {
        if ((tick + g.phase) % 18 > 3) continue;
        const isSS = theme === 'ss' || (theme === 'dual' && g.x > W * 0.5);
        ctx.fillStyle = isSS ? '#e0f2fe' : '#fef08a';
        ctx.fillRect(g.x, g.y, 3, 1);
      }

      // 9. Iconic 16-bit Johto Landmarks
      if (theme === 'dual' || theme === 'hg') {
        drawBellTower16(theme === 'hg' ? 96 : 74, HORIZON_Y + 14, tick);
      }
      if (theme === 'dual' || theme === 'ss') {
        drawWhirlIslands16(theme === 'ss' ? 384 : 406, HORIZON_Y + 14, tick);
      }

      // 10. Foreground swaying 16-bit Johto tall grass silhouettes at bottom edges
      const sway = Math.floor(Math.sin(tick * 0.12) * 2);
      for (let gx = 0; gx < W; gx += 6) {
        const edgeDist = Math.min(gx, W - gx);
        if (edgeDist > 120 && gx % 24 !== 0) continue;
        const gh = 8 + ((gx * 11) % 14);
        ctx.fillStyle = '#090a14';
        ctx.fillRect(gx, H - gh, 3, gh);
        ctx.fillRect(gx + sway, H - gh - 4, 2, 5);
        ctx.fillStyle = '#1b2038';
        ctx.fillRect(gx + 1, H - gh + 2, 1, gh - 2);
      }

      // 11. Floating 16-bit Ecruteak maple leaves & luminous silver/gold feathers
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
  }, [theme]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#090a14]">
      {/* 16-bit Pixel-Art Scenery Canvas */}
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full h-full object-cover"
        style={{ imageRendering: 'pixelated' }}
      />

      {/* Original Animated Sprites of Ho-Oh & Lugia soaring in the sky */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {(theme === 'dual' || theme === 'hg') && (
          <div
            className={`hgss-legendary-hooh absolute transition-all duration-500 ease-out ${
              theme === 'hg'
                ? 'left-[6%] sm:left-[12%] top-[16%] sm:top-[20%]'
                : 'left-[2%] sm:left-[5%] lg:left-[8%] top-[15%] sm:top-[20%]'
            }`}
          >
            <img
              src="/sprites/legendaries/ho-oh-anim.gif"
              alt="Ho-Oh"
              className="hgss-sprite-hooh h-28 sm:h-40 lg:h-48 w-auto max-w-none"
              style={{ imageRendering: 'pixelated' }}
            />
          </div>
        )}

        {(theme === 'dual' || theme === 'ss') && (
          <div
            className={`hgss-legendary-lugia absolute transition-all duration-500 ease-out ${
              theme === 'ss'
                ? 'right-[6%] sm:right-[12%] top-[16%] sm:top-[20%]'
                : 'right-[2%] sm:right-[4%] lg:right-[6%] top-[15%] sm:top-[20%]'
            }`}
          >
            <img
              src="/sprites/legendaries/lugia-anim.gif"
              alt="Lugia"
              className="hgss-sprite-lugia h-28 sm:h-40 lg:h-48 w-auto max-w-none"
              style={{ imageRendering: 'pixelated' }}
            />
          </div>
        )}
      </div>

      {/* Subtle Nintendo DS / 16-bit CRT scanline grid */}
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
