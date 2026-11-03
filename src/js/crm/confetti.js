/**
 * Amberly CRM ("Parker County Porchlight") — Celebratory Confetti Burst
 * Fires a gentle 2.2-second `<canvas>` confetti burst when a client reaches `Closed`.
 * Automatically bypassed if `prefers-reduced-motion: reduce` is enabled.
 */

const PORCHLIGHT_CONFETTI_COLORS = [
  '#234233', // Brazos Sage-Pine
  '#B84320', // Wildflower Terracotta-Coral
  '#D49B2A', // Texas Honey Gold
  '#2E4A7D', // Bluebonnet Slate
  '#6E2B4B', // Wild Plum
  '#F6CE71', // Sunlit Marigold
];

export function triggerClosingConfetti() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  let canvas = document.getElementById('crm-confetti-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'crm-confetti-canvas';
    canvas.className = 'crm-confetti-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.scale(dpr, dpr);

  const count = 68;
  const particles = Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.3;
    const speed = 6 + Math.random() * 9;
    return {
      x: width * (0.25 + Math.random() * 0.5),
      y: height * 0.32,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
      size: 6 + Math.random() * 6,
      color: PORCHLIGHT_CONFETTI_COLORS[i % PORCHLIGHT_CONFETTI_COLORS.length],
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.22,
      shape: i % 3 === 0 ? 'circle' : 'rect',
    };
  });

  const startTime = performance.now();
  const durationMs = 2200;

  function step(now) {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, width, height);

    if (elapsed >= durationMs) {
      ctx.clearRect(0, 0, width, height);
      return;
    }

    const fade = elapsed > durationMs * 0.7 ? 1 - (elapsed - durationMs * 0.7) / (durationMs * 0.3) : 1;

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.26; // Gentle gravity
      p.vx *= 0.99;
      p.rotation += p.spin;

      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      }
      ctx.restore();
    }

    window.requestAnimationFrame(step);
  }

  window.requestAnimationFrame(step);
}
