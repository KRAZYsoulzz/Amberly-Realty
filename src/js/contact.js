/**
 * Contact Form & Clipboard Toast Service
 *
 * Provides client-side validation, formatted mailto generation,
 * and reliable one-click clipboard copying with visual confirmation toasts.
 * Operates with 100% zero backend dependencies.
 */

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
    <span>${message}</span>
  `;

  toast.classList.add('show');

  if (toast._timer) clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3200);
}

export function copyToClipboard(text, successMessage = 'Copied to clipboard!') {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => {
      showToast(successMessage);
    }).catch(() => {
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
  buttons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const text = btn.getAttribute('data-copy-text') || '';
      const msg = btn.getAttribute('data-copy-label') || 'Copied to clipboard!';
      copyToClipboard(text, msg);
    });
  });
}

export function initContactForm(root = document) {
  const form = root.querySelector('#contact-form');
  if (!form) return;

  const btnMailto = form.querySelector('#btn-form-mailto');
  const btnCopy = form.querySelector('#btn-form-copy');

  function getFormData() {
    const name = form.querySelector('#inq-name')?.value.trim() || '';
    const email = form.querySelector('#inq-email')?.value.trim() || '';
    const phone = form.querySelector('#inq-phone')?.value.trim() || '';
    const inqType = form.querySelector('#inq-type')?.value || 'Buying';
    const property = form.querySelector('#inq-property')?.value || '';
    const message = form.querySelector('#inq-message')?.value.trim() || '';

    return { name, email, phone, inqType, property, message };
  }

  function validate(data) {
    const errorContainer = form.querySelector('#form-error-msg');
    if (!data.name) {
      if (errorContainer) errorContainer.textContent = 'Please enter your name.';
      form.querySelector('#inq-name')?.focus();
      return false;
    }
    if (!data.email && !data.phone) {
      if (errorContainer) errorContainer.textContent = 'Please provide an email or phone number where Amberly can reach you.';
      form.querySelector('#inq-email')?.focus();
      return false;
    }
    if (errorContainer) errorContainer.textContent = '';
    return true;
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

  if (btnMailto) {
    btnMailto.addEventListener('click', (e) => {
      e.preventDefault();
      const data = getFormData();
      if (!validate(data)) return;

      const subject = encodeURIComponent(`Real Estate Inquiry from ${data.name}${data.property ? ' - ' + data.property : ''}`);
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

      const inquiryText = formatFormattedInquiry(data);
      copyToClipboard(inquiryText, 'Inquiry copied! Paste it into your preferred email app.');
    });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (btnMailto) btnMailto.click();
  });
}
