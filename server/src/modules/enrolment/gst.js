// All money is integer paise (₹1 = 100 paise), so there are no rounding errors.
// GST on the school's own fees is 18%: 9% CGST + 9% SGST, because the school
// and the learner are both in Maharashtra (intra-state supply).
export const GST_RATE = 18;
export const SAC = '9992'; // education services heading; confirm the 6-digit code with the CA

export function splitGst(amountPaise, pricesIncludeGst) {
  if (pricesIncludeGst) {
    // ₹7,500 inclusive -> taxable ₹6,355.93 + CGST ₹572.03 + SGST ₹572.04
    const taxable = Math.round((amountPaise * 100) / (100 + GST_RATE));
    const tax = amountPaise - taxable;
    const cgst = Math.floor(tax / 2);
    return { taxable, cgst, sgst: tax - cgst, total: amountPaise };
  }
  // ₹7,500 exclusive -> ₹7,500 + ₹675 + ₹675 = ₹8,850
  const cgst = Math.round((amountPaise * GST_RATE) / 2 / 100);
  return { taxable: amountPaise, cgst, sgst: cgst, total: amountPaise + 2 * cgst };
}

const yearMonthIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' });

// Indian financial year runs April to March: Dec 2026 -> "26-27".
export function financialYear(date = new Date()) {
  const [y, m] = yearMonthIST.format(date).split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}
