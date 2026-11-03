/**
 * Contact Form, Listing Inquiry & Clipboard Toast Service
 *
 * Provides client-side validation, formatted mailto generation,
 * one-click clipboard copying with confirmation toasts, and
 * automatic lead capture + email/phone deduplication into Amberly CRM.
 */

import { captureWebsiteLead } from './crm/lead-bridge.js';
import { escapeHtml } from './crm/models.js';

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

      return { name, email, phone, inqType, property, message };
    }

    function validate(data) {
      if (!data.name) {
        if (errorContainer) errorContainer.textContent = 'Please enter your name.';
        form.querySelector('#inq-name')?.focus();
        return false;
      }
      if (!data.email && !data.phone) {
        if (errorContainer) {
          errorContainer.textContent =
            'Please provide an email or phone number where Amberly can reach you.';
        }
        form.querySelector('#inq-email')?.focus();
        return false;
      }
      if (errorContainer) errorContainer.textContent = '';
      return true;
    }

    function recordLead(data) {
      const res = captureWebsiteLead({
        name: data.name,
        email: data.email,
        phone: data.phone,
        inquiryType: data.inqType,
        property: data.property,
        sourcePage: window.location.pathname || '/contact.html',
        sourceListingId: null,
        message: data.message,
      });

      if (successContainer && res.ok) {
        successContainer.style.display = 'block';
        successContainer.textContent = res.deduplicated
          ? `Thanks ${data.name}! Your inquiry has been added to your existing profile with Amberly.`
          : `Thanks ${data.name}! Your inquiry has been saved for Amberly—she will reach out shortly.`;
      }
      return res;
    }

    function formatFormattedInquiry(data) {
      let body = `Hello Amberly,\n\n`;
      body += `I would like to inquire about real estate services in Parker County.\n\n`;
      body += `Inquiry Type: ${data.inqType}\n`;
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

    if (btnSubmit) {
      btnSubmit.addEventListener('click', (e) => {
        e.preventDefault();
        const data = getFormData();
        if (!validate(data)) return;
        recordLead(data);
        showToast('Inquiry sent to Amberly! She will reach out shortly.');
        form.reset();
      });
    }

    if (btnMailto) {
      btnMailto.addEventListener('click', (e) => {
        e.preventDefault();
        const data = getFormData();
        if (!validate(data)) return;
        recordLead(data);

        const subject = encodeURIComponent(
          `Real Estate Inquiry from ${data.name}${data.property ? ' - ' + data.property : ''}`,
        );
        const body = encodeURIComponent(formatFormattedInquiry(data));
        const mailtoUrl = `mailto:amberlyplyler@judgefite.com?subject=${subject}&body=${body}`;

        window.location.href = mailtoUrl;
      });
    }

    if (btnCopy) {
      btnCopy.addEventListener('click', (e) => {
        e.preventDefault();
        const data = getFormData();
        if (!validate(data)) return;
        recordLead(data);

        const inquiryText = formatFormattedInquiry(data);
        copyToClipboard(inquiryText, 'Inquiry saved & copied to clipboard!');
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = getFormData();
      if (!validate(data)) return;
      recordLead(data);
      showToast('Inquiry sent to Amberly! She will reach out shortly.');
      form.reset();
    });
  }

  // 2. Bind listing detail page inline inquiry forms (.listing-inquiry-form)
  const listingForms = root.querySelectorAll('.listing-inquiry-form');
  listingForms.forEach((lForm) => {
    lForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = lForm.querySelector('.inq-name');
      const emailInput = lForm.querySelector('.inq-email');
      const phoneInput = lForm.querySelector('.inq-phone');
      const msgInput = lForm.querySelector('.inq-message');
      const errEl = lForm.querySelector('.listing-form-error');
      const okEl = lForm.querySelector('.listing-form-success');

      const name = nameInput?.value.trim() || '';
      const email = emailInput?.value.trim() || '';
      const phone = phoneInput?.value.trim() || '';
      const message = msgInput?.value.trim() || '';

      if (!name) {
        if (errEl) errEl.textContent = 'Please enter your name.';
        nameInput?.focus();
        return;
      }
      if (!email && !phone) {
        if (errEl) errEl.textContent = 'Please enter a phone number or email address.';
        (phoneInput || emailInput)?.focus();
        return;
      }
      if (errEl) errEl.textContent = '';

      const sourcePage =
        lForm.getAttribute('data-source-page') || window.location.pathname || '/listings.html';
      const sourceListingId = lForm.getAttribute('data-listing-id') || null;
      const listingAddress = lForm.getAttribute('data-listing-address') || '';

      const res = captureWebsiteLead({
        name,
        email,
        phone,
        inquiryType: 'Private Showing Request',
        property: listingAddress,
        sourcePage,
        sourceListingId,
        message: message || `Interested in scheduling a showing for ${listingAddress}.`,
      });

      if (okEl && res.ok) {
        okEl.style.display = 'block';
        okEl.textContent = res.deduplicated
          ? `Got it, ${name}! Added ${listingAddress} to your profile with Amberly.`
          : `Showing request saved for ${listingAddress}! Amberly will reach out shortly.`;
      }
      showToast(`Showing request for ${listingAddress} sent to Amberly!`);
      lForm.reset();
    });
  });
}
