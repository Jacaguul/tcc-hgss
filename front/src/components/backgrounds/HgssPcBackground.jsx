'use client';

import { useEffect, useRef, useState } from 'react';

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

// 5-band subtle HGSS PC Cobalt Blue palette
const PC_BLUE_BANDS = [
  [30, 102, 198],
  [38, 118, 214],
  [44, 130, 224],
  [36, 116, 210],
  [26, 94, 186],
];

// Crisp 12x12 pixel Poké Ball watermark matrix
const POKEBALL_WATERMARK = [
  '....XXXX....',
  '..XXXXXXXX..',
  '.XXXX..XXXX.',
  '.XXX....XXX.',
  'XXXX....XXXX',
  'XXXX.XX.XXXX',
  'XXXX.XX.XXXX',
  'XXXX....XXXX',
  '.XXX....XXX.',
  '.XXXX..XXXX.',
  '..XXXXXXXX..',
  '....XXXX....',
];

function drawWatermarkBall(ctx, cx, cy, scale, color) {
  ctx.fillStyle = color;
  const startX = Math.floor(cx);
  const startY = Math.floor(cy);
  for (let r = 0; r < POKEBALL_WATERMARK.length; r++) {
    const row = POKEBALL_WATERMARK[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c] === 'X') {
        ctx.fillRect(startX + c * scale, startY + r * scale, scale, scale);
      }
    }
  }
}

export default function HgssPcBackground() {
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;

    // Pre-render static 16-bit Bayer-dithered PC cobalt vertical-striped backdrop
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = W;
    bgCanvas.height = H;
    const bgCtx = bgCanvas.getContext('2d', { alpha: false });

    const bands = PC_BLUE_BANDS.length - 1;
    for (let y = 0; y < H; y++) {
      const ty = y / (H - 1);
      const bf = ty * bands;
      const idx = Math.min(bands - 1, Math.floor(bf));
      const frac = bf - idx;

      for (let x = 0; x < W; x++) {
        const baseCol = frac > bayer4(x, y) ? PC_BLUE_BANDS[idx + 1] : PC_BLUE_BANDS[idx];
        const isStripe = Math.floor(x / 10) % 2 === 1;
        const col = isStripe
          ? [
              Math.max(0, baseCol[0] - 9),
              Math.max(0, baseCol[1] - 12),
              Math.max(0, baseCol[2] - 14),
            ]
          : baseCol;
        bgCtx.fillStyle = rgbStr(col);
        bgCtx.fillRect(x, y, 1, 1);
      }
    }

    // Gentle drifting Poké Ball PC watermarks (scaled proportionally for mobile/desktop)
    const watermarks = [
      { x: W * 0.08, y: H * 0.1, scale: 2, vx: 0.14, vy: -0.09 },
      { x: W * 0.38, y: H * 0.44, scale: isPortrait ? 2 : 3, vx: 0.1, vy: -0.07 },
      { x: W * 0.72, y: H * 0.18, scale: 2, vx: 0.12, vy: -0.08 },
      { x: W * 0.85, y: H * 0.7, scale: 2, vx: 0.13, vy: -0.09 },
      { x: W * 0.2, y: H * 0.78, scale: 2, vx: 0.11, vy: -0.07 },
      { x: W * 0.58, y: H * 0.84, scale: 2, vx: 0.12, vy: -0.08 },
    ];

    // Subtle twinkling PC data sparkles
    const sparkles = Array.from({ length: isPortrait ? 18 : 24 }, (_, i) => ({
      x: (i * 67 + 23) % W,
      y: (i * 41 + 15) % H,
      phase: (i * 9) % 36,
      big: i % 4 === 0,
    }));

    let animId = 0;
    let tick = 0;
    let lastTime = 0;

    function render(now) {
      animId = requestAnimationFrame(render);
      // Calm ~24 FPS cadence
      if (now - lastTime < 42) return;
      lastTime = now;
      tick++;

      // 1. Pre-rendered HGSS PC striped backdrop
      ctx.drawImage(bgCanvas, 0, 0);

      // 2. Slow scrolling subtle horizontal PC data scan-band
      const scanY = (tick * 0.45) % (H + 40) - 20;
      ctx.fillStyle = 'rgba(186, 230, 253, 0.07)';
      ctx.fillRect(0, Math.floor(scanY), W, 10);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.12)';
      ctx.fillRect(0, Math.floor(scanY) + 4, W, 2);

      // 3. Gently drifting pixel Poké Ball watermarks
      for (const b of watermarks) {
        b.x += b.vx;
        b.y += b.vy;
        const size = 12 * b.scale;
        if (b.x > W + 12) b.x = -size - 8;
        if (b.y < -size - 8) b.y = H + 8;

        drawWatermarkBall(ctx, b.x, b.y, b.scale, 'rgba(186, 230, 253, 0.14)');
      }

      // 4. Calm twinkling 16-bit PC data pixels
      for (const s of sparkles) {
        const cycle = (tick + s.phase) % 36;
        if (cycle < 22) continue;

        ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.fillRect(s.x, s.y, 1, 1);

        if (s.big && cycle > 28) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.fillRect(s.x - 1, s.y, 3, 1);
          ctx.fillRect(s.x, s.y - 1, 1, 3);
        }
      }
    }

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [W, H, isPortrait]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#1e66c6]">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full h-full object-cover"
        style={{ imageRendering: 'pixelated' }}
      />
      {/* Subtle DS LCD pixel grid overlay */}
      <div className="hgss-ds-grid absolute inset-0" />
    </div>
  );
}
