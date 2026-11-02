/**
 * 3D Hero Parallax Tilt Interaction & Graceful Fallback Handler
 *
 * Implements GPU-composited 3D perspective transforms with:
 * - requestAnimationFrame throttling
 * - ±4.0 deg maximum rotation clamp
 * - scale(1.08) internal bleed buffer
 * - prefers-reduced-motion dynamic bypass
 * - Automatic unbinding on image error fallback (.is-fallback)
 * - Gentle ambient drift on touch screens when reduced motion is off
 */

export function initTiltHero(root = document) {
  const container = root.querySelector('.hero-depth-container');
  if (!container) return;

  const inner = container.querySelector('.hero-depth-inner');
  const image = container.querySelector('.hero-depth-image');
  const badge = container.querySelector('.hero-depth-badge');

  if (!inner || !image) return;

  // Check reduced motion
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let isReducedMotion = reducedMotionQuery.matches;

  reducedMotionQuery.addEventListener('change', (e) => {
    isReducedMotion = e.matches;
    if (isReducedMotion) {
      resetTransforms();
    }
  });

  // Check touch / pointer coarse
  const isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches;

  function resetTransforms() {
    inner.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
    if (badge) badge.style.transform = 'translateZ(32px)';
  }

  // Graceful fallback listener on image error
  image.addEventListener('error', () => {
    container.classList.add('is-fallback');
    resetTransforms();
  });

  if (container.classList.contains('is-fallback')) {
    return;
  }

  // Ambient gentle drift on touch devices (only if reduced motion is off)
  if (isTouchDevice) {
    if (!isReducedMotion) {
      let driftFrame = null;
      let startTime = null;

      function ambientDrift(timestamp) {
        if (isReducedMotion || container.classList.contains('is-fallback')) {
          resetTransforms();
          return;
        }
        if (!startTime) startTime = timestamp;
        const elapsed = (timestamp - startTime) / 1000;
        // Very subtle sine oscillation (max ±1.2 deg)
        const rotX = Math.sin(elapsed * 0.8) * 1.2;
        const rotY = Math.cos(elapsed * 0.6) * 1.5;

        inner.style.transform = `perspective(1200px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
        driftFrame = requestAnimationFrame(ambientDrift);
      }

      driftFrame = requestAnimationFrame(ambientDrift);
    }
    return;
  }

  // Desktop Pointer-Driven 3D Parallax Tilt
  let rafId = null;
  let targetRotateX = 0;
  let targetRotateY = 0;

  function onMouseMove(e) {
    if (isReducedMotion || container.classList.contains('is-fallback')) return;

    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Normalized from -1 to 1 relative to center
    const normX = (x / rect.width) * 2 - 1;
    const normY = (y / rect.height) * 2 - 1;

    // Clamped rotation ±4.0 deg
    targetRotateX = Math.max(-4.0, Math.min(4.0, -normY * 4.0));
    targetRotateY = Math.max(-4.0, Math.min(4.0, normX * 4.0));

    if (!rafId) {
      rafId = requestAnimationFrame(renderTilt);
    }
  }

  function renderTilt() {
    rafId = null;
    if (isReducedMotion || container.classList.contains('is-fallback')) {
      resetTransforms();
      return;
    }
    inner.style.transform = `perspective(1200px) rotateX(${targetRotateX.toFixed(2)}deg) rotateY(${targetRotateY.toFixed(2)}deg)`;
    if (badge) {
      badge.style.transform = `translateZ(32px) translate(${(-targetRotateY * 1.5).toFixed(1)}px, ${(targetRotateX * 1.5).toFixed(1)}px)`;
    }
  }

  function onMouseLeave() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    inner.style.transition = 'transform 300ms cubic-bezier(0.16, 1, 0.3, 1)';
    resetTransforms();
    setTimeout(() => {
      inner.style.transition = '';
    }, 300);
  }

  container.addEventListener('mousemove', onMouseMove, { passive: true });
  container.addEventListener('mouseleave', onMouseLeave, { passive: true });
}
