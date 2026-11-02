/**
 * Amberly Plyler Realty (2026) - Application Bootstrapper
 */

// Stylesheet entry points for Vite bundling
import '../css/fonts.css';
import '../css/variables.css';
import '../css/reset.css';
import '../css/typography.css';
import '../css/layout.css';
import '../css/components.css';
import '../css/pages.css';

import { initCalculator } from './calculator.js';
import { initTiltHero } from './tilt.js';
import { initCopyButtons, initContactForm } from './contact.js';
import { initLightbox } from './lightbox.js';
import { initReviews } from './reviews.js';
import { initFloorplans } from './floorplan3d.js';

function initHeaderScroll() {
  const header = document.querySelector('.site-header');
  if (!header) return;

  function onScroll() {
    if (window.scrollY > 20) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/**
 * Accessible Mobile Header Navigation Drawer
 * - 44px hamburger toggle
 * - aria-expanded and aria-controls synchronization
 * - Escape key dismissal
 * - Focus trap within open drawer
 * - Focus return to toggle button on close
 * - Body scroll lock
 * - Closes on backdrop click or navigation link selection
 * - Respects prefers-reduced-motion
 */
function initMobileDrawer() {
  const toggleBtn = document.querySelector('.mobile-toggle');
  const drawer = document.querySelector('.mobile-drawer');
  if (!toggleBtn || !drawer) return;

  const closeBtn = drawer.querySelector('.drawer-close');

  // Sync aria-controls
  if (!toggleBtn.getAttribute('aria-controls') && drawer.id) {
    toggleBtn.setAttribute('aria-controls', drawer.id);
  }

  function getFocusableElements() {
    return Array.from(
      drawer.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetWidth > 0 || el.offsetHeight > 0);
  }

  function openDrawer() {
    drawer.classList.add('open');
    toggleBtn.setAttribute('aria-expanded', 'true');
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    // Focus close button or first focusable element
    requestAnimationFrame(() => {
      if (closeBtn) {
        closeBtn.focus();
      } else {
        const focusables = getFocusableElements();
        if (focusables.length > 0) focusables[0].focus();
      }
    });
  }

  function closeDrawer() {
    drawer.classList.remove('open');
    toggleBtn.setAttribute('aria-expanded', 'false');
    drawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';

    // Return focus to toggle button
    toggleBtn.focus();
  }

  toggleBtn.addEventListener('click', () => {
    const isOpen = drawer.classList.contains('open');
    if (isOpen) {
      closeDrawer();
    } else {
      openDrawer();
    }
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', closeDrawer);
  }

  // Backdrop click dismisses
  drawer.addEventListener('click', (e) => {
    if (e.target === drawer) {
      closeDrawer();
    }
  });

  // Nav link click dismisses drawer
  const navLinks = drawer.querySelectorAll('a');
  navLinks.forEach((link) => {
    link.addEventListener('click', () => {
      closeDrawer();
    });
  });

  // Keyboard navigation: Escape key closes; Tab key stays trapped
  document.addEventListener('keydown', (e) => {
    if (!drawer.classList.contains('open')) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      closeDrawer();
      return;
    }

    if (e.key === 'Tab') {
      const focusables = getFocusableElements();
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const firstFocusable = focusables[0];
      const lastFocusable = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === firstFocusable) {
          e.preventDefault();
          lastFocusable.focus();
        }
      } else {
        if (document.activeElement === lastFocusable) {
          e.preventDefault();
          firstFocusable.focus();
        }
      }
    }
  });
}

/**
 * Subtle Home Hero Parallax Depth Drift on Scroll
 * - Smooth scroll-driven translateY translation
 * - Disabled dynamically under prefers-reduced-motion
 */
function initHomeHeroParallax() {
  const hero = document.querySelector('.home-hero');
  const heroBg = document.querySelector('.home-hero-bg');
  if (!hero || !heroBg) return;

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let isReducedMotion = reducedMotionQuery.matches;

  reducedMotionQuery.addEventListener('change', (e) => {
    isReducedMotion = e.matches;
    if (isReducedMotion) {
      heroBg.style.transform = 'none';
    }
  });

  if (isReducedMotion) return;

  let rafScheduled = false;

  function updateHeroParallax() {
    rafScheduled = false;
    if (isReducedMotion) {
      heroBg.style.transform = 'none';
      return;
    }

    const rect = hero.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < window.innerHeight) {
      const scrolled = -rect.top;
      // Clamped gentle drift
      const offset = (scrolled * 0.28).toFixed(1);
      heroBg.style.transform = `translate3d(0, ${offset}px, 0) scale(1.08)`;
    }
  }

  window.addEventListener(
    'scroll',
    () => {
      if (!rafScheduled) {
        rafScheduled = true;
        requestAnimationFrame(updateHeroParallax);
      }
    },
    { passive: true }
  );

  updateHeroParallax();
}

// Global Application Initialization on DOMContentLoaded
document.addEventListener('DOMContentLoaded', () => {
  initHeaderScroll();
  initMobileDrawer();
  initHomeHeroParallax();
  initCopyButtons();
  initCalculator();
  initTiltHero();
  initContactForm();
  initLightbox();
  initReviews();
  initFloorplans();
});
