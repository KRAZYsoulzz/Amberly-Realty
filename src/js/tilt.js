/**
 * 3D Hero Parallax Tilt Interaction & Graceful Fallback Handler
 *
 * Implements GPU-composited 3D perspective transforms with:
 * - Layered depth: Image (base), Vignette (mid), Price card badge (foreground)
 * - Pointer move perspective + rotateX/Y clamped to ±4.0 deg
 * - Very slow automatic drift on touch devices (when reduced motion is false)
 * - requestAnimationFrame throttling and spring recovery on pointer leave
 * - prefers-reduced-motion dynamic bypass and reset
 * - Automatic unbinding and swap to fallback on image error (.is-fallback)
 */

export function initTiltHero(root = document) {
  const container = root.querySelector('.hero-depth-container');
  if (!container) return;

  const inner = container.querySelector('.hero-depth-inner');
  const image = container.querySelector('.hero-depth-image');
  const vignette = container.querySelector('.hero-depth-vignette');
  const badge = container.querySelector('.hero-depth-badge');

  if (!inner || !image) return;

  let rafId = null;
  let driftFrame = null;
  let startTime = null;

  // Reduced motion query
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let isReducedMotion = reducedMotionQuery.matches;

  function resetTransforms() {
    inner.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
    if (image) image.style.transform = 'scale(1.08) translateZ(0px) translate(0px, 0px)';
    if (vignette) vignette.style.transform = 'translateZ(18px) translate(0px, 0px)';
    if (badge) badge.style.transform = 'translateZ(36px) translate(0px, 0px)';
  }

  function stopAllAnimations() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (driftFrame) {
      cancelAnimationFrame(driftFrame);
      driftFrame = null;
    }
    resetTransforms();
  }

  reducedMotionQuery.addEventListener('change', (e) => {
    isReducedMotion = e.matches;
    if (isReducedMotion) {
      stopAllAnimations();
    } else if (isTouchDevice && !container.classList.contains('is-fallback')) {
      startAmbientDrift();
    }
  });

  // Fallback handler on image load error
  function handleImageError() {
    container.classList.add('is-fallback');
    image.src = '/listing-fallback.svg';
    stopAllAnimations();
  }

  image.addEventListener('error', handleImageError);

  if (container.classList.contains('is-fallback')) {
    stopAllAnimations();
    return;
  }

  // Detect touch capability
  const isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches || ('ontouchstart' in window);

  // Touch: Gentle, very slow automatic drift when reduced motion is NOT set
  function ambientDrift(timestamp) {
    if (isReducedMotion || container.classList.contains('is-fallback')) {
      resetTransforms();
      return;
    }
    if (!startTime) startTime = timestamp;
    const elapsed = (timestamp - startTime) / 1000;

    // Very gentle multi-frequency oscillation (max ±1.8 deg)
    const rotX = Math.sin(elapsed * 0.5) * 1.6;
    const rotY = Math.cos(elapsed * 0.38) * 2.2;

    inner.style.transform = `perspective(1200px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    if (image) {
      image.style.transform = `scale(1.08) translateZ(0px) translate(${(-rotY * 1.5).toFixed(1)}px, ${(rotX * 1.5).toFixed(1)}px)`;
    }
    if (vignette) {
      vignette.style.transform = `translateZ(18px) translate(${(rotY * 2.5).toFixed(1)}px, ${(-rotX * 2.5).toFixed(1)}px)`;
    }
    if (badge) {
      badge.style.transform = `translateZ(36px) translate(${(rotY * 5.0).toFixed(1)}px, ${(-rotX * 5.0).toFixed(1)}px)`;
    }

    driftFrame = requestAnimationFrame(ambientDrift);
  }

  function startAmbientDrift() {
    if (!isReducedMotion && !container.classList.contains('is-fallback') && !driftFrame) {
      startTime = null;
      driftFrame = requestAnimationFrame(ambientDrift);
    }
  }

  if (isTouchDevice) {
    startAmbientDrift();
    return;
  }

  // Desktop Pointer-Driven 3D Parallax Tilt with Layered Depth
  let targetRotateX = 0;
  let targetRotateY = 0;
  let normX = 0;
  let normY = 0;

  function onMouseMove(e) {
    if (isReducedMotion || container.classList.contains('is-fallback')) return;

    const rect = container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Normalized from -1 to 1 relative to center
    normX = (x / rect.width) * 2 - 1;
    normY = (y / rect.height) * 2 - 1;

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

    // 1. Base perspective rotation on inner container
    inner.style.transform = `perspective(1200px) rotateX(${targetRotateX.toFixed(2)}deg) rotateY(${targetRotateY.toFixed(2)}deg)`;

    // 2. Base layer: Image slightly shifts counter to perspective for deep parallax
    if (image) {
      image.style.transform = `scale(1.08) translateZ(0px) translate(${(normX * -5).toFixed(1)}px, ${(normY * -5).toFixed(1)}px)`;
    }

    // 3. Middle layer: Soft vignette floats at depth 1
    if (vignette) {
      vignette.style.transform = `translateZ(18px) translate(${(normX * 8).toFixed(1)}px, ${(normY * 8).toFixed(1)}px)`;
    }

    // 4. Foreground layer: Price card badge floats at depth 2 with pronounced depth offset
    if (badge) {
      badge.style.transform = `translateZ(36px) translate(${(normX * 16).toFixed(1)}px, ${(normY * 16).toFixed(1)}px)`;
    }
  }

  function onMouseLeave() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    const springTransition = 'transform 350ms cubic-bezier(0.16, 1, 0.3, 1)';
    inner.style.transition = springTransition;
    if (image) image.style.transition = springTransition;
    if (vignette) vignette.style.transition = springTransition;
    if (badge) badge.style.transition = springTransition;

    resetTransforms();

    setTimeout(() => {
      inner.style.transition = '';
      if (image) image.style.transition = '';
      if (vignette) vignette.style.transition = '';
      if (badge) badge.style.transition = '';
    }, 350);
  }

  container.addEventListener('mousemove', onMouseMove, { passive: true });
  container.addEventListener('mouseleave', onMouseLeave, { passive: true });
}
