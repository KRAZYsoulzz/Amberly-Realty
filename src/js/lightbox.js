/**
 * Accessible Modal Lightbox Component for Property Photo Galleries
 *
 * Implements:
 * - Native HTML5 <dialog> with .showModal() and .close()
 * - Focus trapping and restoration to trigger element
 * - Body scroll lock while modal is open
 * - Keyboard navigation (Escape to close, ArrowLeft for prev, ArrowRight for next)
 * - Single-finger touch swipe gesture detection with pinch-to-zoom preservation
 * - aria-live="polite" screen reader counter announcements
 * - Dynamic descriptive alt tags on photos
 */

export function initLightbox() {
  const dialog = document.getElementById('gallery-lightbox');
  const galleryDataEl = document.getElementById('gallery-data');

  if (!dialog || !galleryDataEl) return;

  let photos = [];
  try {
    photos = JSON.parse(galleryDataEl.textContent);
  } catch (err) {
    console.warn('⚠️ Could not parse gallery-data JSON:', err);
    return;
  }

  if (!Array.isArray(photos) || photos.length === 0) return;

  const lightboxImg = dialog.querySelector('#lightbox-img');
  const counterEl = dialog.querySelector('#lightbox-counter');
  const closeBtn = dialog.querySelector('.lightbox-close');
  const prevBtn = dialog.querySelector('.lightbox-prev');
  const nextBtn = dialog.querySelector('.lightbox-next');

  const listingAddress = dialog.getAttribute('data-address') || 'Property';

  let currentIndex = 0;
  let previousActiveElement = null;

  function updatePhoto(index) {
    currentIndex = (index + photos.length) % photos.length;
    const photo = photos[currentIndex];

    if (lightboxImg) {
      lightboxImg.src = photo.fullUrl || photo.galleryUrl;
      lightboxImg.alt = `${listingAddress} - Photo ${currentIndex + 1} of ${photos.length}`;
      if (photo.width) lightboxImg.setAttribute('width', photo.width);
      if (photo.height) lightboxImg.setAttribute('height', photo.height);
    }

    if (counterEl) {
      counterEl.textContent = `Photo ${currentIndex + 1} of ${photos.length}`;
    }
  }

  function openLightbox(index = 0) {
    previousActiveElement = document.activeElement;
    updatePhoto(index);

    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    // Move focus into dialog
    requestAnimationFrame(() => {
      if (closeBtn) closeBtn.focus();
    });
  }

  function closeLightbox() {
    if (dialog.open) {
      dialog.close();
    }
  }

  // Handle native dialog close event (e.g. Escape key)
  dialog.addEventListener('close', () => {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
    if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
      previousActiveElement.focus();
    }
  });

  // Backdrop click dismisses
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      closeLightbox();
    }
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', closeLightbox);
  }

  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      updatePhoto(currentIndex - 1);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      updatePhoto(currentIndex + 1);
    });
  }

  // Keyboard navigation
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      updatePhoto(currentIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      updatePhoto(currentIndex + 1);
    }
  });

  // Touch & Swipe gestures with pinch-to-zoom preservation
  let touchStartX = 0;
  let touchStartY = 0;
  let isMultiTouch = false;

  dialog.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length > 1) {
        isMultiTouch = true;
        return;
      }
      isMultiTouch = false;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true }
  );

  dialog.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) {
        isMultiTouch = true;
      }
    },
    { passive: true }
  );

  dialog.addEventListener(
    'touchend',
    (e) => {
      if (isMultiTouch || e.changedTouches.length !== 1) return;

      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;

      const dx = touchEndX - touchStartX;
      const dy = touchEndY - touchStartY;

      // Check horizontal swipe angle (dx must dominate dy) and threshold (45px)
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx < 0) {
          // Swipe left -> Next
          updatePhoto(currentIndex + 1);
        } else {
          // Swipe right -> Prev
          updatePhoto(currentIndex - 1);
        }
      }
    },
    { passive: true }
  );

  // Bind gallery triggers
  const triggers = document.querySelectorAll('[data-gallery-index]');
  triggers.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const idx = Number.parseInt(btn.getAttribute('data-gallery-index'), 10) || 0;
      openLightbox(idx);
    });
  });

  const viewAllBtn = document.querySelector('.view-all-photos-btn');
  if (viewAllBtn) {
    viewAllBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openLightbox(0);
    });
  }
}
