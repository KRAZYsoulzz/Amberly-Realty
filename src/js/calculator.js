/**
 * Pure PITI Mortgage Calculation Engine & Accessible Live Region Announcer
 *
 * All tax, insurance, and interest rates are customizable estimates.
 * Default assumptions: Tax 1.80%, Insurance 0.50%, Interest 6.50%.
 */

export const DEFAULT_TAX_RATE = 1.80;      // Editable regional estimate
export const DEFAULT_INSURANCE_RATE = 0.50;// Editable regional estimate
export const DEFAULT_INTEREST_RATE = 6.50; // Editable market baseline

export const formatCurrency = (val, maxDecimals = 0) => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: maxDecimals,
    maximumFractionDigits: maxDecimals
  }).format(val || 0);
};

export const formatNumber = (val) => {
  return new Intl.NumberFormat('en-US').format(Math.round(val || 0));
};

/**
 * Pure mathematical calculation of PITI monthly payment and totals.
 */
export function calculatePITI({
  homePrice = 450000,
  downPaymentPct = 20,
  interestRatePct = DEFAULT_INTEREST_RATE,
  loanTermYears = 30,
  propertyTaxRatePct = DEFAULT_TAX_RATE,
  homeInsuranceRatePct = DEFAULT_INSURANCE_RATE
}) {
  const price = Math.max(0, Number(homePrice) || 0);
  const downPct = Math.min(100, Math.max(0, Number(downPaymentPct) || 0));
  const interestRate = Math.max(0, Number(interestRatePct) || 0);
  const termYears = Math.max(1, Number(loanTermYears) || 30);
  const taxRate = Math.max(0, Number(propertyTaxRatePct) || 0);
  const insRate = Math.max(0, Number(homeInsuranceRatePct) || 0);

  const downPaymentAmount = price * (downPct / 100);
  const totalLoanAmount = Math.max(0, price - downPaymentAmount);
  const totalMonths = termYears * 12;

  let principalAndInterest = 0;

  if (totalLoanAmount === 0 || totalMonths === 0) {
    principalAndInterest = 0;
  } else if (interestRate === 0) {
    // Zero-division / zero-interest edge case: straight principal division
    principalAndInterest = totalLoanAmount / totalMonths;
  } else {
    const monthlyRate = (interestRate / 100) / 12;
    const factor = Math.pow(1 + monthlyRate, totalMonths);
    principalAndInterest = totalLoanAmount * (monthlyRate * factor) / (factor - 1);
  }

  // Monthly Ad Valorem Tax & Insurance estimates
  const monthlyTax = (price * (taxRate / 100)) / 12;
  const monthlyInsurance = (price * (insRate / 100)) / 12;

  const totalMonthlyPayment = principalAndInterest + monthlyTax + monthlyInsurance;
  const totalInterestPaid = Math.max(0, (principalAndInterest * totalMonths) - totalLoanAmount);

  return {
    homePrice: price,
    downPaymentPct: downPct,
    downPaymentAmount,
    totalLoanAmount,
    interestRatePct: interestRate,
    loanTermYears: termYears,
    propertyTaxRatePct: taxRate,
    homeInsuranceRatePct: insRate,
    principalAndInterest,
    monthlyTax,
    monthlyInsurance,
    totalMonthlyPayment,
    totalInterestPaid
  };
}

/**
 * Initializes interactive calculator bindings on the page.
 */
export function initCalculator(root = document) {
  const container = root.querySelector('[data-calculator-root]');
  if (!container) return;

  // Input elements
  const priceRange = container.querySelector('#calc-price-range');
  const priceText = container.querySelector('#calc-price-text');
  const downRange = container.querySelector('#calc-down-range');
  const downText = container.querySelector('#calc-down-text');
  const downDollarDisplay = container.querySelector('#calc-down-display');
  const rateRange = container.querySelector('#calc-rate-range');
  const rateText = container.querySelector('#calc-rate-text');
  const taxText = container.querySelector('#calc-tax-text');
  const insText = container.querySelector('#calc-ins-text');
  const termButtons = container.querySelectorAll('[data-term]');

  // Output elements
  const outTotal = container.querySelector('#calc-out-total');
  const outPI = container.querySelector('#calc-out-pi');
  const outTax = container.querySelector('#calc-out-tax');
  const outIns = container.querySelector('#calc-out-ins');
  const outLoan = container.querySelector('#calc-out-loan');
  const outInterest = container.querySelector('#calc-out-interest');
  const liveAnnounce = container.querySelector('#calc-live-region');

  // Breakdown bar segments
  const barPI = container.querySelector('#bar-segment-pi');
  const barTax = container.querySelector('#bar-segment-tax');
  const barIns = container.querySelector('#bar-segment-ins');

  let currentTermYears = 30;

  // Read initial price from container attribute or URL search param
  const urlParams = new URLSearchParams(window.location.search);
  const paramPrice = urlParams.get('price');
  const initialPriceAttr = container.getAttribute('data-initial-price');
  if (paramPrice && !isNaN(Number(paramPrice))) {
    const p = Math.min(2000000, Math.max(100000, Number(paramPrice)));
    if (priceRange) priceRange.value = p;
    if (priceText) priceText.value = p;
  } else if (initialPriceAttr && !isNaN(Number(initialPriceAttr))) {
    const p = Number(initialPriceAttr);
    if (priceRange) priceRange.value = p;
    if (priceText) priceText.value = p;
  }

  let announceTimer = null;

  function update() {
    const homePrice = parseFloat(priceRange ? priceRange.value : (priceText ? priceText.value : 450000)) || 450000;
    const downPct = parseFloat(downRange ? downRange.value : (downText ? downText.value : 20)) || 20;
    const rate = parseFloat(rateText ? rateText.value : (rateRange ? rateRange.value : DEFAULT_INTEREST_RATE)) || DEFAULT_INTEREST_RATE;
    const taxRate = parseFloat(taxText ? taxText.value : DEFAULT_TAX_RATE) || DEFAULT_TAX_RATE;
    const insRate = parseFloat(insText ? insText.value : DEFAULT_INSURANCE_RATE) || DEFAULT_INSURANCE_RATE;

    const res = calculatePITI({
      homePrice,
      downPaymentPct: downPct,
      interestRatePct: rate,
      loanTermYears: currentTermYears,
      propertyTaxRatePct: taxRate,
      homeInsuranceRatePct: insRate
    });

    if (downDollarDisplay) {
      downDollarDisplay.textContent = formatCurrency(res.downPaymentAmount);
    }
    if (outTotal) outTotal.textContent = formatCurrency(res.totalMonthlyPayment);
    if (outPI) outPI.textContent = formatCurrency(res.principalAndInterest);
    if (outTax) outTax.textContent = formatCurrency(res.monthlyTax);
    if (outIns) outIns.textContent = formatCurrency(res.monthlyInsurance);
    if (outLoan) outLoan.textContent = formatCurrency(res.totalLoanAmount);
    if (outInterest) outInterest.textContent = formatCurrency(res.totalInterestPaid);

    // Update visual breakdown bar
    if (res.totalMonthlyPayment > 0) {
      const piWidth = (res.principalAndInterest / res.totalMonthlyPayment) * 100;
      const taxWidth = (res.monthlyTax / res.totalMonthlyPayment) * 100;
      const insWidth = (res.monthlyInsurance / res.totalMonthlyPayment) * 100;

      if (barPI) barPI.style.width = `${piWidth.toFixed(1)}%`;
      if (barTax) barTax.style.width = `${taxWidth.toFixed(1)}%`;
      if (barIns) barIns.style.width = `${insWidth.toFixed(1)}%`;
    }

    // Debounced screen-reader announcement via aria-live
    if (liveAnnounce) {
      clearTimeout(announceTimer);
      announceTimer = setTimeout(() => {
        liveAnnounce.textContent = `Estimated total monthly payment updated to ${formatCurrency(res.totalMonthlyPayment)}. Principal and interest: ${formatCurrency(res.principalAndInterest)}. Estimated property taxes: ${formatCurrency(res.monthlyTax)}. Estimated insurance: ${formatCurrency(res.monthlyInsurance)}.`;
      }, 700);
    }
  }

  // Price synchronization
  if (priceRange && priceText) {
    priceRange.addEventListener('input', () => {
      priceText.value = priceRange.value;
      update();
    });
    priceText.addEventListener('input', () => {
      const val = parseFloat(priceText.value);
      if (!isNaN(val)) {
        priceRange.value = Math.min(2000000, Math.max(50000, val));
        update();
      }
    });
  }

  // Down payment synchronization
  if (downRange && downText) {
    downRange.addEventListener('input', () => {
      downText.value = downRange.value;
      update();
    });
    downText.addEventListener('input', () => {
      const val = parseFloat(downText.value);
      if (!isNaN(val)) {
        downRange.value = Math.min(100, Math.max(0, val));
        update();
      }
    });
  }

  // Interest rate synchronization
  if (rateRange && rateText) {
    rateRange.addEventListener('input', () => {
      rateText.value = rateRange.value;
      update();
    });
    rateText.addEventListener('input', () => {
      const val = parseFloat(rateText.value);
      if (!isNaN(val)) {
        rateRange.value = Math.min(15, Math.max(0, val));
        update();
      }
    });
  }

  // Tax and insurance text change listeners
  if (taxText) taxText.addEventListener('input', update);
  if (insText) insText.addEventListener('input', update);

  // Term button handlers
  termButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      termButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentTermYears = Number(btn.getAttribute('data-term')) || 30;
      update();
    });
  });

  // Initial calculation
  update();
}
