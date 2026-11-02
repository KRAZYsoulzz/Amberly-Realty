/**
 * Client reviews: clamp long reviews to ~6 lines with an accessible "Read more" toggle.
 * Clamping only applies once this script adds .reviews-js, so no-JS visitors see full text.
 */
export function initReviews() {
  const cards = document.querySelectorAll('.review-card[data-review-clamp]');
  if (!cards.length) return;
  document.documentElement.classList.add('reviews-js');

  const measure = () => {
    cards.forEach((card) => {
      const text = card.querySelector('.review-text');
      const btn = card.querySelector('.review-toggle');
      if (!text || !btn) return;
      if (card.classList.contains('is-expanded')) { btn.hidden = false; return; }
      btn.hidden = !(text.scrollHeight > text.clientHeight + 2);
    });
  };

  cards.forEach((card) => {
    const btn = card.querySelector('.review-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const open = card.classList.toggle('is-expanded');
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'Show less' : 'Read more';
    });
  });

  measure();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  let t;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(measure, 120); });
}
