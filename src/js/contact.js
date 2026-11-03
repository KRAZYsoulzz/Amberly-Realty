/**
 * Contact Form, Listing Inquiry & Clipboard Toast Service
 *
 * Provides client-side validation, formatted mailto generation,
 * one-click clipboard copying with confirmation toasts, and
 * verified Supabase lead capture into Amberly CRM (`crm` schema).
 *
 * HONESTY GUARANTEE:
 * Success is shown ONLY when `res.persistedRemote === true` (confirmed saved to Supabase).
 * If Supabase is unreachable or unconfigured, a friendly error banner is shown with
 * direct one-tap fallbacks to Amberly's phone/SMS `(682) 803-9296` and email `amberlyplyler@judgefite.com`.
 */

import { captureWebsiteLead } from './crm/lead-bridge.js';
import { escapeHtml } from './crm/models.js';

const EMAIL_FORMAT_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function showToast(message = 'Copied to clipboard!') {
  let toast = document.getElementById('app-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }

  toast.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
    <span>${escapeHtml(message)}</span>
  `;

  toast.classList.add('show');

  if (toast._timer) clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3400);
}

export function copyToClipboard(text, successMessage = 'Copied to clipboard!') {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast(successMessage);
      })
      .catch(() => {
        fallbackCopy(text, successMessage);
      });
  } else {
    fallbackCopy(text, successMessage);
  }
}

function fallbackCopy(text, successMessage) {
  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.position = 'fixed';
  textArea.style.left = '-9999px';
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();
  try {
    document.execCommand('copy');
    showToast(successMessage);
  } catch (err) {
    console.error('Fallback copy failed:', err);
    showToast('Failed to copy. Please select and copy manually.');
  }
  document.body.removeChild(textArea);
}

export function initCopyButtons(root = document) {
  const buttons = root.querySelectorAll('[data-copy-text]');
  buttons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const text = btn.getAttribute('data-copy-text') || '';
      const msg = btn.getAttribute('data-copy-label') || 'Copied to clipboard!';
      copyToClipboard(text, msg);
    });
  });
}

function formatFormattedInquiry(data) {
  let body = `Hello Amberly,\n\n`;
  body += `I would like to inquire about real estate services in Parker County.\n\n`;
  body += `Inquiry Type: ${data.inqType || 'Property Inquiry'}\n`;
  if (data.property) body += `Property: ${data.property}\n`;
  body += `Name: ${data.name}\n`;
  if (data.email) body += `Email: ${data.email}\n`;
  if (data.phone) body += `Phone: ${data.phone}\n`;
  if (data.message) {
    body += `\nMessage:\n${data.message}\n`;
  }
  body += `\nThank you!`;
  return body;
}

function buildMailtoHref(data) {
  const subject = encodeURIComponent(
    `Real Estate Inquiry from ${data.name}${data.property ? ' - ' + data.property : ''}`,
  );
  const body = encodeURIComponent(formatFormattedInquiry(data));
  return `mailto:amberlyplyler@judgefite.com?subject=${subject}&body=${body}`;
}

/**
 * Render an honest, friendly fallback box with direct phone/text/email links when remote lead persistence fails.
 */
function renderHonestFallbackError(container, reasonMessage, data) {
  if (!container) return;
  const mailtoHref = buildMailtoHref(data);
  const smsBody = encodeURIComponent(
    `Hi Amberly! This is ${data.name}${data.property ? ` asking about ${data.property}` : ''}. ${data.message || "I'd love to connect!"}`,
  );
  container.style.display = 'block';
  container.innerHTML = `
    <div class="inq-honest-error" data-inq-error="1" style="padding:0.85rem 1rem; border-radius:var(--radius-sm); background-color:#FFF6F2; border:1px solid var(--color-accent-warm); color:var(--color-ink); font-weight:500; line-height:1.5;">
      <div style="font-weight:700; color:var(--color-accent-warm); margin-bottom:0.3rem;">
        ${escapeHtml(reasonMessage || "We couldn't send your inquiry online right now.")}
      </div>
      <div style="font-size:0.84rem; color:var(--color-ink); margin-bottom:0.6rem;">
        Your message was not lost—please reach Amberly directly using any option below:
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
        <a href="tel:16828039296" class="btn btn-primary btn-sm" style="font-size:0.78rem; padding:0.4rem 0.75rem;">
          Call (682) 803-9296
        </a>
        <a href="sms:16828039296?body=${smsBody}" class="btn btn-outline btn-sm" style="font-size:0.78rem; padding:0.4rem 0.75rem;">
          Text (682) 803-9296
        </a>
        <a href="${escapeHtml(mailtoHref)}" class="btn btn-outline btn-sm" style="font-size:0.78rem; padding:0.4rem 0.75rem;">
          Email amberlyplyler@judgefite.com
        </a>
      </div>
    </div>
  `;
}

export function initContactForm(root = document) {
  // 1. Bind main contact page form (#contact-form)
  const form = root.querySelector('#contact-form');
  if (form) {
    // Support query parameter prefill (?listing=..., ?address=..., ?type=...)
    try {
      const params = new URLSearchParams(window.location.search);
      const qAddress = params.get('address') || params.get('listing') || '';
      const qType = params.get('type') || '';
      const propInput = form.querySelector('#inq-property');
      const typeSelect = form.querySelector('#inq-type');
      if (qAddress && propInput && !propInput.value) {
        propInput.value = qAddress;
      }
      if (qType && typeSelect) {
        const matchOpt = Array.from(typeSelect.options).find(
          (o) => o.value.toLowerCase() === qType.toLowerCase(),
        );
        if (matchOpt) typeSelect.value = matchOpt.value;
      }
    } catch {
      // Ignore query parse error
    }

    const btnSubmit = form.querySelector('#btn-form-submit');
    const btnMailto = form.querySelector('#btn-form-mailto');
    const btnCopy = form.querySelector('#btn-form-copy');
    const errorContainer = form.querySelector('#form-error-msg');
    const successContainer = form.querySelector('#form-success-msg');

    function getFormData() {
      const name = form.querySelector('#inq-name')?.value.trim() || '';
      const email = form.querySelector('#inq-email')?.value.trim() || '';
      const phone = form.querySelector('#inq-phone')?.value.trim() || '';
      const inqType = form.querySelector('#inq-type')?.value || 'Buying in Parker County';
      const property = form.querySelector('#inq-property')?.value.trim() || '';
      const message = form.querySelector('#inq-message')?.value.trim() || '';
      const honeypot = form.querySelector('.inq-honeypot')?.value.trim() || '';

      return { name, email, phone, inqType, property, message, honeypot };
    }

    function validate(data) {
      if (successContainer) successContainer.style.display = 'none';
      if (!data.name) {
        if (errorContainer) errorContainer.textContent = 'Please enter your name.';
        form.querySelector('#inq-name')?.focus();
        return false;
      }
      if (!data.email && !data.phone) {
        if (errorContainer) {
          errorContainer.textContent =
            'Please provide an email or 10-digit phone number where Amberly can reach you.';
        }
        form.querySelector('#inq-email')?.focus();
        return false;
      }
      if (data.email && !EMAIL_FORMAT_REGEX.test(data.email)) {
        if (errorContainer) errorContainer.textContent = 'Please enter a valid email address.';
        form.querySelector('#inq-email')?.focus();
        return false;
      }
      if (data.phone) {
        const digits = data.phone
          .replace(/(?:ext\.?|x)\s*\d+\s*$/i, '')
          .replace(/\D/g, '')
          .replace(/^1(\d{10})$/, '$1');
        if (digits.length !== 10) {
          if (errorContainer) {
            errorContainer.textContent = 'Please enter a valid 10-digit US phone number.';
          }
          form.querySelector('#inq-phone')?.focus();
          return false;
        }
      }
      if (errorContainer) errorContainer.innerHTML = '';
      return true;
    }

    if (btnMailto) {
      btnMailto.addEventListener('click', (e) => {
        e.preventDefault();
        const data = getFormData();
        if (!validate(data)) return;
        // Fire lead capture in background while opening mail client
        captureWebsiteLead({
          name: data.name,
          email: data.email,
          phone: data.phone,
          inquiryType: data.inqType,
          property: data.property,
          sourcePage: window.location.pathname || '/contact.html',
          sourceListingId: null,
          message: data.message,
          honeypot: data.honeypot,
        });
        window.location.href = buildMailtoHref(data);
      });
    }

    if (btnCopy) {
      btnCopy.addEventListener('click', (e) => {
        e.preventDefault();
        const data = getFormData();
        if (!validate(data)) return;
        const inquiryText = formatFormattedInquiry(data);
        copyToClipboard(inquiryText, 'Inquiry copied to clipboard!');
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = getFormData();
      if (!validate(data)) return;

      const origHtml = btnSubmit ? btnSubmit.innerHTML : '';
      if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = '<span>Sending Inquiry…</span>';
      }

      try {
        const res = await captureWebsiteLead({
          name: data.name,
          email: data.email,
          phone: data.phone,
          inquiryType: data.inqType,
          property: data.property,
          sourcePage: window.location.pathname || '/contact.html',
          sourceListingId: null,
          message: data.message,
          honeypot: data.honeypot,
        });

        if (res.ok && res.persistedRemote) {
          if (errorContainer) errorContainer.innerHTML = '';
          if (successContainer) {
            successContainer.style.display = 'block';
            successContainer.classList.add('inq-success-banner');
            successContainer.setAttribute('data-inq-success', '1');
            successContainer.textContent = res.deduplicated
              ? `Thanks ${data.name}! Your inquiry has been added to your existing profile with Amberly.`
              : `Thanks ${data.name}! Your inquiry has been saved for Amberly—she will reach out shortly.`;
          }
          showToast('Inquiry sent to Amberly! She will reach out shortly.');
          form.reset();
        } else {
          if (successContainer) successContainer.style.display = 'none';
          renderHonestFallbackError(errorContainer, res.message, data);
        }
      } finally {
        if (btnSubmit) {
          btnSubmit.disabled = false;
          btnSubmit.innerHTML = origHtml;
        }
      }
    });
  }

  // 2. Bind listing detail page inline inquiry forms (.listing-inquiry-form)
  const listingForms = root.querySelectorAll('.listing-inquiry-form');
  listingForms.forEach((lForm) => {
    lForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nameInput = lForm.querySelector('.inq-name');
      const emailInput = lForm.querySelector('.inq-email');
      const phoneInput = lForm.querySelector('.inq-phone');
      const msgInput = lForm.querySelector('.inq-message');
      const honeypotInput = lForm.querySelector('.inq-honeypot');
      const submitBtn = lForm.querySelector('.btn-listing-inquire');
      const errEl = lForm.querySelector('.listing-form-error');
      const okEl = lForm.querySelector('.listing-form-success');

      const name = nameInput?.value.trim() || '';
      const email = emailInput?.value.trim() || '';
      const phone = phoneInput?.value.trim() || '';
      const message = msgInput?.value.trim() || '';
      const honeypot = honeypotInput?.value.trim() || '';

      if (okEl) okEl.style.display = 'none';

      if (!name) {
        if (errEl) errEl.textContent = 'Please enter your name.';
        nameInput?.focus();
        return;
      }
      if (!email && !phone) {
        if (errEl) errEl.textContent = 'Please enter a 10-digit phone number or email address.';
        (phoneInput || emailInput)?.focus();
        return;
      }
      if (email && !EMAIL_FORMAT_REGEX.test(email)) {
        if (errEl) errEl.textContent = 'Please enter a valid email address.';
        emailInput?.focus();
        return;
      }
      if (phone) {
        const digits = phone
          .replace(/(?:ext\.?|x)\s*\d+\s*$/i, '')
          .replace(/\D/g, '')
          .replace(/^1(\d{10})$/, '$1');
        if (digits.length !== 10) {
          if (errEl) errEl.textContent = 'Please enter a valid 10-digit US phone number.';
          phoneInput?.focus();
          return;
        }
      }
      if (errEl) errEl.innerHTML = '';

      const sourcePage =
        lForm.getAttribute('data-source-page') || window.location.pathname || '/listings.html';
      const sourceListingId = lForm.getAttribute('data-listing-id') || null;
      const listingAddress = lForm.getAttribute('data-listing-address') || '';
      const fullMessage = message || `Interested in scheduling a showing for ${listingAddress}.`;

      const origBtnHtml = submitBtn ? submitBtn.innerHTML : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span>Sending Request…</span>';
      }

      try {
        const res = await captureWebsiteLead({
          name,
          email,
          phone,
          inquiryType: 'Private Showing Request',
          property: listingAddress,
          sourcePage,
          sourceListingId,
          message: fullMessage,
          honeypot,
        });

        if (res.ok && res.persistedRemote) {
          if (errEl) errEl.innerHTML = '';
          if (okEl) {
            okEl.style.display = 'block';
            okEl.textContent = res.deduplicated
              ? `Got it, ${name}! Added ${listingAddress} to your profile with Amberly.`
              : `Showing request saved for ${listingAddress}! Amberly will reach out shortly.`;
          }
          showToast(`Showing request for ${listingAddress} sent to Amberly!`);
          lForm.reset();
        } else {
          if (okEl) okEl.style.display = 'none';
          renderHonestFallbackError(errEl, res.message, {
            name,
            email,
            phone,
            inqType: 'Private Showing Request',
            property: listingAddress,
            message: fullMessage,
          });
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = origBtnHtml;
        }
      }
    });
  });
}
