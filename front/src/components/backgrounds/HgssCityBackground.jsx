'use client';

import { useEffect, useRef, useState } from 'react';

// 4x4 Ordered Bayer dithering matrix for authentic 16-bit SNES/DS gradients
const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function bayer4(x, y) {
  return (BAYER_4[y & 3][x & 3] + 0.5) / 16;
}

function rgbStr(c) {
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// 8-band 16-bit Day Sky (Vibrant Johto Blue to Warm Sunlit Horizon)
const DAY_SKY = [
  [28, 92, 184],
  [44, 122, 212],
  [68, 152, 232],
  [104, 182, 244],
  [146, 208, 250],
  [188, 228, 252],
  [222, 242, 250],
  [248, 244, 222],
];

// 8-band 16-bit Night Sky (Deep Starlit Midnight to Silver-Blue Horizon)
const NIGHT_SKY = [
  [6, 10, 28],
  [11, 18, 48],
  [18, 28, 72],
  [26, 42, 98],
  [38, 58, 124],
  [54, 78, 148],
  [74, 102, 172],
  [98, 130, 194],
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

export default function HgssCityBackground({ timeOfDay = 'day' }) {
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
  const GROUND_Y = isPortrait ? 318 : 196;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;
    const isNight = timeOfDay === 'night';

    // Pre-generate 16-bit twinkling stars
    const stars = Array.from({ length: isPortrait ? 58 : 76 }, (_, i) => ({
      x: (i * 71 + 13) % W,
      y: (i * 29 + 7) % Math.floor(GROUND_Y * 0.66),
      phase: (i * 11) % 32,
      size: i % 5 === 0 ? 2 : 1,
      tint: i % 4 === 0 ? '#bae6fd' : i % 7 === 0 ? '#fef08a' : '#ffffff',
    }));

    // Two parallax cloud layers (far + near)
    const clouds = [
      { x: W * 0.05, y: GROUND_Y * 0.17, scale: isPortrait ? 0.78 : 1.0, speed: 0.06, layer: 0 },
      { x: W * 0.36, y: GROUND_Y * 0.11, scale: isPortrait ? 0.9 : 1.25, speed: 0.05, layer: 0 },
      { x: W * 0.66, y: GROUND_Y * 0.19, scale: isPortrait ? 0.8 : 1.1, speed: 0.07, layer: 0 },
      { x: W * 0.9, y: GROUND_Y * 0.12, scale: isPortrait ? 0.75 : 0.95, speed: 0.05, layer: 0 },
      { x: W * 0.18, y: GROUND_Y * 0.32, scale: isPortrait ? 0.92 : 1.3, speed: 0.12, layer: 1 },
      { x: W * 0.56, y: GROUND_Y * 0.29, scale: isPortrait ? 0.85 : 1.15, speed: 0.1, layer: 1 },
      { x: W * 0.84, y: GROUND_Y * 0.35, scale: isPortrait ? 0.8 : 1.05, speed: 0.13, layer: 1 },
    ];

    // Chimney smoke puffs (landscape houses)
    const smokes = isPortrait
      ? []
      : [
          { bx: 84, by: GROUND_Y - 46, offset: 0 },
          { bx: 84, by: GROUND_Y - 46, offset: 22 },
          { bx: 384, by: GROUND_Y - 46, offset: 11 },
          { bx: 384, by: GROUND_Y - 46, offset: 33 },
        ];

    // Ambient particles: daytime blossom petals vs nighttime golden fireflies
    const ambients = Array.from({ length: isPortrait ? 22 : 30 }, (_, i) => ({
      x: (i * 47 + 19) % W,
      y: Math.floor(GROUND_Y * 0.45) + ((i * 23) % Math.floor(H * 0.55)),
      vx: isNight ? (i % 2 === 0 ? 0.13 : -0.11) : -0.2 - (i % 3) * 0.05,
      vy: isNight ? 0 : 0.15 + (i % 3) * 0.04,
      phase: i * 0.85,
      colorIdx: i % 4,
    }));

    // Pre-render 8-band 4x4 Bayer-dithered sky buffer
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = W;
    skyCanvas.height = GROUND_Y;
    const skyCtx = skyCanvas.getContext('2d', { alpha: false });

    const pal = isNight ? NIGHT_SKY : DAY_SKY;
    const bands = pal.length - 1;
    for (let y = 0; y < GROUND_Y; y++) {
      const ty = y / (GROUND_Y - 1);
      const bf = ty * bands;
      const idx = Math.min(bands - 1, Math.floor(bf));
      const frac = bf - idx;
      for (let x = 0; x < W; x++) {
        const col = frac > bayer4(x, y) ? pal[idx + 1] : pal[idx];
        skyCtx.fillStyle = rgbStr(col);
        skyCtx.fillRect(x, y, 1, 1);
      }
    }

    // 4-tone 16-bit layered cloud
    function drawCloud16(c) {
      const cx = Math.floor(c.x);
      const cy = Math.floor(c.y);
      const s = c.scale;

      const shadow = isNight ? '#1b2c52' : '#8cb8de';
      const mid = isNight ? '#2e4678' : '#cfe6fa';
      const lit = isNight ? '#4f6fa6' : '#eff8ff';
      const rim = isNight ? '#87a8d8' : '#ffffff';

      const lobes = [
        { dx: -16 * s, dy: 2 * s, rx: 12 * s, ry: 5 * s },
        { dx: -3 * s, dy: -2 * s, rx: 15 * s, ry: 8 * s },
        { dx: 11 * s, dy: 0, rx: 13 * s, ry: 6 * s },
        { dx: 22 * s, dy: 3 * s, rx: 9 * s, ry: 4 * s },
      ];

      for (const l of lobes) {
        drawPixelEllipse(ctx, cx + l.dx, cy + l.dy + 2, Math.round(l.rx), Math.round(l.ry), shadow);
      }
      for (const l of lobes) {
        drawPixelEllipse(ctx, cx + l.dx, cy + l.dy, Math.round(l.rx), Math.round(l.ry), mid);
      }
      for (const l of lobes) {
        drawPixelEllipse(
          ctx,
          cx + l.dx,
          cy + l.dy - 1,
          Math.max(2, Math.round(l.rx * 0.84)),
          Math.max(2, Math.round(l.ry * 0.65)),
          lit
        );
      }
      drawPixelEllipse(ctx, cx - 3 * s, cy - 4 * s, Math.round(9 * s), Math.round(3 * s), rim);
      drawPixelEllipse(ctx, cx + 10 * s, cy - 2 * s, Math.round(7 * s), Math.round(2 * s), rim);
    }

    // 16-bit faceted Johto mountain ranges & rolling emerald hills
    function drawBackgroundHills() {
      // Far atmospheric Mt. Silver / Johto peaks
      for (let x = 0; x < W; x += 2) {
        const ridge =
          28 +
          Math.floor(
            Math.sin(x * 0.015 + 0.5) * 16 +
              Math.cos(x * 0.036) * 9 +
              Math.sin(x * 0.08) * 3
          );
        ctx.fillStyle = isNight ? '#16284c' : '#6ca4c8';
        ctx.fillRect(x, GROUND_Y - ridge, 2, ridge);
      }

      // Mid-ground faceted hills with directional sunlight/moonlight faces
      for (let x = 0; x < W; x += 2) {
        const slope =
          Math.cos(x * 0.022) * 0.022 * 14 - Math.sin(x * 0.052) * 0.052 * 6;
        const h =
          18 +
          Math.floor(Math.sin(x * 0.022) * 11 + Math.cos(x * 0.052) * 5);

        if (isNight) {
          ctx.fillStyle = slope > 0 ? '#1d3b54' : '#11253b';
        } else {
          ctx.fillStyle = slope > 0 ? '#4ca85c' : '#2f7d46';
        }
        ctx.fillRect(x, GROUND_Y - h, 2, h);

        // Rim highlight on sunlit/moonlit crest
        if (slope > 0.1) {
          ctx.fillStyle = isNight ? '#3c6687' : '#7ad16f';
          ctx.fillRect(x, GROUND_Y - h, 2, 2);
        }
      }
    }

    // Distant Goldenrod Radio Tower silhouette with blinking night beacon
    function drawRadioTower(tx, ty, tick) {
      ctx.fillStyle = isNight ? '#1b2b4d' : '#7a9ab8';
      ctx.fillRect(tx - 6, ty - 22, 12, 22);
      ctx.fillRect(tx - 4, ty - 42, 8, 20);
      ctx.fillRect(tx - 2, ty - 56, 4, 14);
      ctx.fillRect(tx - 1, ty - 68, 2, 12);
      // Observation deck
      ctx.fillStyle = isNight ? '#334d7a' : '#a8c2d8';
      ctx.fillRect(tx - 7, ty - 44, 14, 4);
      ctx.fillRect(tx - 5, ty - 26, 10, 3);
      // Blinking beacon at top
      const blink = (tick >> 4) % 2 === 0;
      if (isNight || blink) {
        ctx.fillStyle = blink ? '#ef4444' : '#7f1d1d';
        ctx.fillRect(tx - 1, ty - 70, 2, 2);
        if (isNight && blink) {
          drawPixelCircle(ctx, tx, ty - 69, 4, 'rgba(239, 68, 68, 0.25)');
        }
      }
    }

    // Classic New Bark Town Windmill with smooth rotating 16-bit sails
    function drawWindmill16(wx, wy, tick) {
      ctx.fillStyle = isNight ? '#283859' : '#d6dfe8';
      ctx.fillRect(wx - 4, wy - 34, 9, 34);
      ctx.fillStyle = isNight ? '#445c85' : '#f8fafc';
      ctx.fillRect(wx - 3, wy - 34, 4, 34);
      ctx.fillStyle = isNight ? '#4f1e2c' : '#c93b3b';
      ctx.fillRect(wx - 5, wy - 38, 11, 5);
      ctx.fillRect(wx - 3, wy - 40, 7, 2);

      const angle = tick * 0.035;
      const cx = wx;
      const cy = wy - 34;
      ctx.fillStyle = isNight ? '#94a3b8' : '#ffffff';
      for (let b = 0; b < 4; b++) {
        const a = angle + (b * Math.PI) / 2;
        for (let r = 2; r <= 15; r++) {
          const px = Math.round(cx + Math.cos(a) * r);
          const py = Math.round(cy + Math.sin(a) * r);
          ctx.fillRect(px, py, 2, 2);
        }
      }
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cx - 1, cy - 1, 3, 3);
    }

    // 5-shade lush 16-bit HGSS Johto Tree
    function drawJohtoTree16(tx, ty, scale = 1) {
      // Cast shadow on ground
      drawPixelEllipse(
        ctx,
        tx,
        ty + 1,
        Math.round(12 * scale),
        Math.round(3 * scale),
        isNight ? 'rgba(6,10,24,0.45)' : 'rgba(18,52,28,0.28)'
      );

      // Textured bark trunk
      const tw = Math.round(7 * scale);
      const th = Math.round(13 * scale);
      ctx.fillStyle = isNight ? '#1b1424' : '#4a2c18';
      ctx.fillRect(tx - Math.floor(tw / 2), ty - th, tw, th);
      ctx.fillStyle = isNight ? '#2e223b' : '#784b2a';
      ctx.fillRect(tx - Math.floor(tw / 2) + 1, ty - th, 2, th);
      ctx.fillStyle = isNight ? '#3f3050' : '#9c663c';
      ctx.fillRect(tx - Math.floor(tw / 2) + 2, ty - th + 1, 1, th - 2);

      // 5-tone foliage clusters
      const cOutline = isNight ? '#091c22' : '#124226';
      const cDark = isNight ? '#102e33' : '#1e6939';
      const cMid = isNight ? '#194748' : '#32964b';
      const cLit = isNight ? '#296b64' : '#58c458';
      const cHi = isNight ? '#4f998a' : '#9bf075';

      const r = Math.round(12 * scale);
      drawPixelCircle(ctx, tx, ty - Math.round(19 * scale), r + 1, cOutline);
      drawPixelCircle(ctx, tx - Math.round(6 * scale), ty - Math.round(17 * scale), r - 1, cDark);
      drawPixelCircle(ctx, tx + Math.round(6 * scale), ty - Math.round(17 * scale), r - 1, cDark);
      drawPixelCircle(ctx, tx, ty - Math.round(21 * scale), r, cMid);
      drawPixelCircle(ctx, tx - Math.round(4 * scale), ty - Math.round(21 * scale), Math.round(r * 0.72), cLit);
      drawPixelCircle(ctx, tx + Math.round(3 * scale), ty - Math.round(22 * scale), Math.round(r * 0.65), cLit);
      drawPixelCircle(ctx, tx - Math.round(3 * scale), ty - Math.round(25 * scale), Math.max(3, r - 6), cHi);
      drawPixelCircle(ctx, tx + Math.round(3 * scale), ty - Math.round(24 * scale), Math.max(2, r - 7), cHi);
    }

    // Detailed 16-bit Pokémon Center
    function drawPokemonCenter16(x, y) {
      const w = 84;
      // Ground shadow
      ctx.fillStyle = isNight ? 'rgba(5,9,22,0.5)' : 'rgba(18,42,24,0.25)';
      ctx.fillRect(x - 3, y - 2, w + 8, 5);

      // Stone foundation
      ctx.fillStyle = isNight ? '#334155' : '#94a3b8';
      ctx.fillRect(x + 2, y - 4, w - 4, 4);

      // Textured stucco walls
      ctx.fillStyle = isNight ? '#687691' : '#f5f2e8';
      ctx.fillRect(x + 4, y - 29, w - 8, 25);
      ctx.fillStyle = isNight ? '#4b5770' : '#dad3c2';
      ctx.fillRect(x + w - 12, y - 29, 8, 25);
      ctx.fillStyle = isNight ? '#8291ad' : '#ffffff';
      ctx.fillRect(x + 4, y - 29, 4, 25);

      // Curved ribbed 16-bit red roof
      ctx.fillStyle = isNight ? '#5c1522' : '#991b1b';
      ctx.fillRect(x - 1, y - 43, w + 2, 16);
      ctx.fillStyle = isNight ? '#7f1d2d' : '#dc2626';
      ctx.fillRect(x, y - 45, w, 15);
      ctx.fillStyle = isNight ? '#a3293c' : '#ef4444';
      ctx.fillRect(x + 4, y - 49, w - 8, 6);
      ctx.fillStyle = isNight ? '#cf4c5b' : '#f87171';
      ctx.fillRect(x + 8, y - 48, w - 16, 2);

      // Ribbed roof tile lines
      ctx.fillStyle = isNight ? '#4a101b' : '#b91c1c';
      for (let rx = x + 8; rx < x + w - 6; rx += 8) {
        ctx.fillRect(rx, y - 45, 1, 14);
      }

      // Roof Poké Ball Emblem
      const pcx = x + w / 2;
      const pcy = y - 39;
      drawPixelCircle(ctx, pcx, pcy, 7, '#181622');
      drawPixelCircle(ctx, pcx, pcy, 6, '#ffffff');
      ctx.fillStyle = isNight ? '#b91c1c' : '#ef4444';
      ctx.fillRect(pcx - 6, pcy - 6, 13, 6);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(pcx - 4, pcy - 5, 3, 2);
      ctx.fillStyle = '#181622';
      ctx.fillRect(pcx - 6, pcy - 1, 13, 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(pcx - 1, pcy - 1, 3, 2);

      // Windows with 16-bit reflection / warm night glow
      const winCol = isNight ? '#fde047' : '#7dd3fc';
      for (const wx of [x + 9, x + w - 25]) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(wx, y - 22, 16, 12);
        ctx.fillStyle = winCol;
        ctx.fillRect(wx + 2, y - 20, 12, 8);
        if (isNight) {
          ctx.fillStyle = '#fef9c3';
          ctx.fillRect(wx + 4, y - 19, 8, 4);
          ctx.fillStyle = 'rgba(253, 224, 71, 0.2)';
          ctx.fillRect(wx - 2, y - 24, 20, 16);
        } else {
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(wx + 3, y - 19, 4, 2);
          ctx.fillRect(wx + 3, y - 16, 2, 2);
        }
      }

      // Sliding Glass Entrance + Awning
      ctx.fillStyle = isNight ? '#991b1b' : '#dc2626';
      ctx.fillRect(pcx - 11, y - 24, 22, 3);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(pcx - 9, y - 21, 18, 21);
      ctx.fillStyle = isNight ? '#fbbf24' : '#38bdf8';
      ctx.fillRect(pcx - 7, y - 19, 6, 18);
      ctx.fillRect(pcx + 1, y - 19, 6, 18);
      ctx.fillStyle = isNight ? '#fef08a' : '#bae6fd';
      ctx.fillRect(pcx - 6, y - 18, 2, 12);
      ctx.fillRect(pcx + 2, y - 18, 2, 12);
    }

    // Detailed 16-bit Poké Mart
    function drawPokeMart16(x, y) {
      const w = 68;
      ctx.fillStyle = isNight ? 'rgba(5,9,22,0.5)' : 'rgba(18,42,24,0.25)';
      ctx.fillRect(x - 2, y - 2, w + 6, 5);

      // Foundation & walls
      ctx.fillStyle = isNight ? '#334155' : '#94a3b8';
      ctx.fillRect(x + 2, y - 3, w - 4, 3);
      ctx.fillStyle = isNight ? '#647491' : '#f4f7fb';
      ctx.fillRect(x + 3, y - 26, w - 6, 23);
      ctx.fillStyle = isNight ? '#46526b' : '#cbd5e1';
      ctx.fillRect(x + w - 9, y - 26, 6, 23);

      // Layered sapphire blue roof
      ctx.fillStyle = isNight ? '#162d5c' : '#1d4ed8';
      ctx.fillRect(x - 1, y - 39, w + 2, 14);
      ctx.fillStyle = isNight ? '#24478a' : '#2563eb';
      ctx.fillRect(x + 2, y - 43, w - 4, 6);
      ctx.fillStyle = isNight ? '#5382c9' : '#60a5fa';
      ctx.fillRect(x + 6, y - 42, w - 12, 2);

      // Roof MART sign
      ctx.fillStyle = '#181622';
      ctx.fillRect(x + w / 2 - 14, y - 37, 28, 9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x + w / 2 - 13, y - 36, 26, 7);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(x + w / 2 - 11, y - 34, 22, 3);

      // Display window + Door
      const winCol = isNight ? '#fef08a' : '#7dd3fc';
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 7, y - 21, 28, 13);
      ctx.fillStyle = winCol;
      ctx.fillRect(x + 9, y - 19, 24, 9);
      if (isNight) {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.2)';
        ctx.fillRect(x + 5, y - 23, 32, 17);
      } else {
        // Tiny item shelves inside shop window!
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(x + 11, y - 14, 4, 3);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(x + 17, y - 14, 4, 3);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(x + 23, y - 14, 4, 3);
      }

      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 41, y - 20, 18, 20);
      ctx.fillStyle = isNight ? '#fbbf24' : '#38bdf8';
      ctx.fillRect(x + 43, y - 18, 14, 17);
      ctx.fillStyle = isNight ? '#fef08a' : '#e0f2fe';
      ctx.fillRect(x + 45, y - 16, 3, 10);
    }

    // Detailed 16-bit Johto Town House with shingled roof, timber trim & flower boxes
    function drawJohtoHouse16(x, y, roofDark, roofMain, roofHi) {
      const w = 58;
      ctx.fillStyle = isNight ? 'rgba(5,9,22,0.48)' : 'rgba(18,42,24,0.24)';
      ctx.fillRect(x - 2, y - 2, w + 6, 4);

      // Walls + wooden corner pillars
      ctx.fillStyle = isNight ? '#686578' : '#f2ead6';
      ctx.fillRect(x + 4, y - 24, w - 8, 24);
      ctx.fillStyle = isNight ? '#4a4759' : '#d6cab0';
      ctx.fillRect(x + w - 10, y - 24, 6, 24);
      ctx.fillStyle = isNight ? '#2b222e' : '#6b4226';
      ctx.fillRect(x + 4, y - 24, 2, 24);
      ctx.fillRect(x + w - 6, y - 24, 2, 24);

      // Brick chimney
      ctx.fillStyle = isNight ? '#3d2d38' : '#8c4435';
      ctx.fillRect(x + w - 16, y - 48, 7, 12);
      ctx.fillStyle = isNight ? '#574150' : '#b85c48';
      ctx.fillRect(x + w - 17, y - 49, 9, 2);

      // Pitched 16-bit tiled roof with shingle rows
      ctx.fillStyle = roofDark;
      ctx.fillRect(x - 1, y - 34, w + 2, 12);
      ctx.fillStyle = roofMain;
      ctx.fillRect(x, y - 35, w, 10);
      ctx.fillRect(x + 5, y - 40, w - 10, 6);
      ctx.fillRect(x + 10, y - 44, w - 20, 5);
      // Shingle highlight stripes
      ctx.fillStyle = roofHi;
      ctx.fillRect(x + 11, y - 43, w - 22, 1);
      ctx.fillRect(x + 6, y - 39, w - 12, 2);
      ctx.fillRect(x + 2, y - 34, w - 4, 2);
      ctx.fillStyle = roofDark;
      for (let sx = x + 6; sx < x + w - 6; sx += 6) {
        ctx.fillRect(sx, y - 32, 1, 6);
      }

      // Windows + Flower Boxes
      const winCol = isNight ? '#fde047' : '#bae6fd';
      for (const wx of [x + 9, x + w - 21]) {
        ctx.fillStyle = '#292524';
        ctx.fillRect(wx, y - 19, 12, 10);
        ctx.fillStyle = winCol;
        ctx.fillRect(wx + 2, y - 17, 8, 6);
        if (isNight) {
          ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
          ctx.fillRect(wx - 2, y - 21, 16, 14);
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(wx + 3, y - 16, 2, 2);
        }
        // Flower box under window
        ctx.fillStyle = '#78350f';
        ctx.fillRect(wx - 1, y - 9, 14, 3);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(wx, y - 10, 12, 2);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(wx + 2, y - 11, 2, 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(wx + 8, y - 11, 2, 2);
      }

      // Wooden Door + Step
      ctx.fillStyle = isNight ? '#361f18' : '#7c3f20';
      ctx.fillRect(x + w / 2 - 5, y - 16, 10, 16);
      ctx.fillStyle = isNight ? '#4f2f24' : '#a1562d';
      ctx.fillRect(x + w / 2 - 4, y - 15, 8, 13);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(x + w / 2 + 2, y - 9, 2, 2);
    }

    // Ornate 16-bit Johto Streetlamp
    function drawStreetLamp16(lx, ly) {
      ctx.fillStyle = '#141a29';
      ctx.fillRect(lx - 1, ly - 28, 2, 28);
      ctx.fillRect(lx - 3, ly - 3, 6, 3);
      ctx.fillRect(lx - 4, ly - 30, 8, 2);
      ctx.fillRect(lx - 2, ly - 32, 4, 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(lx, ly - 28, 1, 25);

      ctx.fillStyle = isNight ? '#fef08a' : '#e2e8f0';
      ctx.fillRect(lx - 2, ly - 28, 4, 5);

      if (isNight) {
        drawPixelCircle(ctx, lx, ly - 26, 15, 'rgba(253, 224, 71, 0.14)');
        drawPixelCircle(ctx, lx, ly - 26, 8, 'rgba(254, 240, 138, 0.28)');
        drawPixelEllipse(ctx, lx, ly + 10, 22, 6, 'rgba(253, 224, 71, 0.17)');
      }
    }

    let animId = 0;
    let tick = 0;
    let lastTime = 0;

    function render(now) {
      animId = requestAnimationFrame(render);
      if (now - lastTime < 33) return;
      lastTime = now;
      tick++;

      // 1. Pre-rendered 8-band Bayer-dithered 16-bit sky
      ctx.drawImage(skyCanvas, 0, 0);

      // 2. Celestial bodies & 4-point twinkling stars
      const skyObjX = isPortrait ? 186 : 396;
      const skyObjY = isPortrait ? 66 : 48;
      if (isNight) {
        for (const s of stars) {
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
        // Detailed 16-bit Full Moon
        const pulse = (tick >> 4) % 2;
        drawPixelCircle(ctx, skyObjX, skyObjY, 26 + pulse * 2, 'rgba(186, 230, 253, 0.12)');
        drawPixelCircle(ctx, skyObjX, skyObjY, 19, 'rgba(224, 242, 254, 0.2)');
        drawPixelCircle(ctx, skyObjX, skyObjY, 14, '#cbd5e1');
        drawPixelCircle(ctx, skyObjX - 1, skyObjY - 1, 12, '#f1f5f9');
        drawPixelCircle(ctx, skyObjX - 2, skyObjY - 2, 9, '#ffffff');
        drawPixelCircle(ctx, skyObjX + 3, skyObjY - 3, 3, '#cbd5e1');
        drawPixelCircle(ctx, skyObjX - 4, skyObjY + 4, 2, '#94a3b8');
      } else {
        // Detailed 16-bit Sun
        const pulse = (tick >> 4) % 2;
        drawPixelCircle(ctx, skyObjX, skyObjY, 30 + pulse * 2, 'rgba(254, 240, 138, 0.2)');
        drawPixelCircle(ctx, skyObjX, skyObjY, 22 + pulse, 'rgba(253, 224, 71, 0.3)');
        drawPixelCircle(ctx, skyObjX, skyObjY, 15, '#fbbf24');
        drawPixelCircle(ctx, skyObjX, skyObjY, 12, '#fde047');
        drawPixelCircle(ctx, skyObjX - 1, skyObjY - 1, 8, '#fef9c3');
      }

      // 3. Far parallax clouds
      for (const c of clouds) {
        if (c.layer !== 0) continue;
        c.x += c.speed;
        if (c.x > W + 50) c.x = -60;
        drawCloud16(c);
      }

      // 4. Distant mountains, Goldenrod Radio Tower & New Bark Windmill
      drawBackgroundHills();
      drawRadioTower(isPortrait ? 132 : 222, GROUND_Y - 12, tick);
      drawWindmill16(isPortrait ? 52 : 122, GROUND_Y - 12, tick);

      // 5. Near parallax clouds
      for (const c of clouds) {
        if (c.layer !== 1) continue;
        c.x += c.speed;
        if (c.x > W + 55) c.x = -65;
        drawCloud16(c);
      }

      // 6. Daytime distant flying birds
      if (!isNight) {
        const wing = (tick >> 3) % 2;
        ctx.fillStyle = '#335c85';
        for (let b = 0; b < 3; b++) {
          const bx = ((tick * 0.45 + b * 140) % (W + 40)) - 20;
          const by = 46 + b * 14 + Math.floor(Math.sin(tick * 0.08 + b) * 3);
          ctx.fillRect(Math.floor(bx), by, 2, 1);
          ctx.fillRect(Math.floor(bx) - 2, by + (wing ? -1 : 1), 2, 1);
          ctx.fillRect(Math.floor(bx) + 2, by + (wing ? -1 : 1), 2, 1);
        }
      }

      // 7. Town Lawn
      ctx.fillStyle = isNight ? '#133538' : '#45ad4e';
      ctx.fillRect(0, GROUND_Y - 6, W, 16);
      ctx.fillStyle = isNight ? '#1e4e4c' : '#6be068';
      ctx.fillRect(0, GROUND_Y - 6, W, 3);

      // 8. Rising pixel chimney smoke puffs
      for (const sm of smokes) {
        const cycle = (tick + sm.offset) % 44;
        const sx = sm.bx + Math.floor(Math.sin(cycle * 0.15) * 3) + Math.floor(cycle * 0.12);
        const sy = sm.by - Math.floor(cycle * 0.45);
        const r = cycle < 15 ? 2 : cycle < 30 ? 3 : 2;
        const alpha = Math.max(0.08, 0.42 - cycle * 0.009);
        drawPixelCircle(
          ctx,
          sx,
          sy,
          r,
          isNight ? `rgba(148,163,184,${alpha})` : `rgba(255,255,255,${alpha})`
        );
      }

      // 9. Detailed 16-bit Town Buildings & Trees (responsive for portrait vs landscape)
      if (isPortrait) {
        drawJohtoTree16(14, GROUND_Y + 3, 0.9);
        drawPokemonCenter16(30, GROUND_Y + 3);
        drawJohtoTree16(128, GROUND_Y + 4, 0.9);
        drawPokeMart16(146, GROUND_Y + 3);
        drawJohtoTree16(228, GROUND_Y + 3, 0.95);
      } else {
        drawJohtoTree16(18, GROUND_Y + 2, 1.05);
        drawJohtoHouse16(
          40,
          GROUND_Y + 2,
          isNight ? '#3d1d26' : '#9c3e20',
          isNight ? '#5c2b38' : '#d96634',
          isNight ? '#824050' : '#f59e4c'
        );
        drawJohtoTree16(112, GROUND_Y + 4, 0.95);
        drawPokemonCenter16(138, GROUND_Y + 3);
        drawJohtoTree16(238, GROUND_Y + 4, 1.0);
        drawPokeMart16(260, GROUND_Y + 3);
        drawJohtoHouse16(
          342,
          GROUND_Y + 2,
          isNight ? '#16303d' : '#115e59',
          isNight ? '#244a5c' : '#0f766e',
          isNight ? '#3a6f87' : '#2dd4bf'
        );
        drawJohtoTree16(418, GROUND_Y + 3, 1.1);
        drawJohtoTree16(456, GROUND_Y + 4, 1.0);

        // White Picket Fences
        ctx.fillStyle = isNight ? '#7c8ba6' : '#f8fafc';
        for (let fx = 100; fx < 134; fx += 6) {
          ctx.fillRect(fx, GROUND_Y - 5, 3, 8);
        }
        ctx.fillRect(98, GROUND_Y - 3, 38, 2);
        for (let fx = 330; fx < 340; fx += 5) {
          ctx.fillRect(fx, GROUND_Y - 5, 3, 8);
        }
        ctx.fillRect(328, GROUND_Y - 3, 14, 2);
      }

      // 10. Detailed 16-bit Cobblestone Avenue (y: GROUND_Y+6 .. H)
      const roadY = GROUND_Y + 8;
      // Sidewalk curb with 16-bit bevel
      ctx.fillStyle = isNight ? '#64748b' : '#f2ead5';
      ctx.fillRect(0, roadY - 4, W, 2);
      ctx.fillStyle = isNight ? '#475569' : '#dfd4b8';
      ctx.fillRect(0, roadY - 2, W, 3);
      ctx.fillStyle = isNight ? '#1e293b' : '#a89c80';
      ctx.fillRect(0, roadY + 1, W, 2);

      // Cobblestone road mortar base
      ctx.fillStyle = isNight ? '#1f293d' : '#bda982';
      ctx.fillRect(0, roadY + 3, W, H - roadY - 17);

      // Shaded 16-bit stone pavers
      for (let ry = roadY + 5; ry < H - 18; ry += 7) {
        const offset = ((ry - roadY) % 14 === 0) ? 0 : 9;
        for (let rx = offset - 9; rx < W; rx += 18) {
          ctx.fillStyle = isNight ? '#2e3c57' : '#d9c8a3';
          ctx.fillRect(rx, ry, 16, 5);
          ctx.fillStyle = isNight ? '#3f5070' : '#ece0c2';
          ctx.fillRect(rx, ry, 15, 1);
          ctx.fillStyle = isNight ? '#182133' : '#a6926c';
          ctx.fillRect(rx + 15, ry, 1, 5);
        }
      }

      // Bottom Grass Verge & Swaying 16-bit Wildflowers
      ctx.fillStyle = isNight ? '#0e292c' : '#2e8a3c';
      ctx.fillRect(0, H - 15, W, 15);
      ctx.fillStyle = isNight ? '#1c4d4d' : '#65cc62';
      ctx.fillRect(0, H - 15, W, 3);
      ctx.fillStyle = isNight ? '#143b3d' : '#4ab550';
      ctx.fillRect(0, H - 12, W, 4);

      const flowerPhase = (tick >> 4) % 2;
      const flowerColors = ['#ef4444', '#facc15', '#38bdf8', '#f472b6'];
      for (let fx = 12; fx < W; fx += 24) {
        const fCol = flowerColors[(fx / 24) % flowerColors.length | 0];
        const fy = H - 10 + ((fx % 3) - 1);
        ctx.fillStyle = isNight ? '#14532d' : '#166534';
        ctx.fillRect(fx + flowerPhase, fy + 2, 1, 3);
        ctx.fillStyle = fCol;
        ctx.fillRect(fx + flowerPhase - 1, fy, 3, 2);
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(fx + flowerPhase, fy, 1, 1);
      }

      // 11. Ornate 16-bit Streetlamps
      const lampPositions = isPortrait ? [24, 122, 218] : [34, 130, 248, 336, 446];
      for (const lx of lampPositions) {
        drawStreetLamp16(lx, roadY + 2);
      }

      // 12. Ambient daytime petals / nighttime glowing fireflies
      const petalColors = ['#fbcfe8', '#fef08a', '#ffffff', '#fed7aa'];
      for (const a of ambients) {
        if (isNight) {
          a.x += a.vx + Math.sin(tick * 0.05 + a.phase) * 0.2;
          a.y += Math.cos(tick * 0.06 + a.phase) * 0.16;
          if (a.x < 0) a.x = W;
          if (a.x > W) a.x = 0;

          const glow = Math.sin(tick * 0.14 + a.phase);
          if (glow > -0.25) {
            const px = Math.floor(a.x);
            const py = Math.floor(a.y);
            ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
            ctx.fillRect(px - 1, py - 1, 4, 4);
            ctx.fillStyle = glow > 0.4 ? '#fef9c3' : '#facc15';
            ctx.fillRect(px, py, 2, 2);
          }
        } else {
          a.x += a.vx + Math.sin(tick * 0.08 + a.phase) * 0.18;
          a.y += a.vy;
          if (a.y > H) {
            a.y = 78;
            a.x = (a.x + 120) % W;
          }
          if (a.x < -4) a.x = W + 2;
          ctx.fillStyle = petalColors[a.colorIdx];
          ctx.fillRect(Math.floor(a.x), Math.floor(a.y), 2, 2);
        }
      }
    }

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [timeOfDay, W, H, GROUND_Y, isPortrait]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#080d22] transition-colors duration-500">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full h-full object-cover"
        style={{ imageRendering: 'pixelated' }}
      />
      {/* Subtle 16-bit LCD grid */}
      <div className="hgss-ds-grid absolute inset-0" />
      {/* Gentle atmosphere scrim for crisp readability */}
      <div
        className="absolute inset-0 pointer-events-none transition-all duration-500"
        style={{
          background:
            timeOfDay === 'night'
              ? 'linear-gradient(180deg, rgba(6,10,28,0.38) 0%, rgba(6,10,28,0.18) 60%, rgba(6,10,28,0.1) 100%)'
              : 'linear-gradient(180deg, rgba(16,32,64,0.18) 0%, rgba(16,32,64,0.06) 60%, rgba(16,32,64,0.02) 100%)',
        }}
      />
    </div>
  );
}
