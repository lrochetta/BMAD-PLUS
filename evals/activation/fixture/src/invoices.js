'use strict';

// Totals are kept in cents to avoid floating point drift.
function lineTotal(line) {
  return line.quantity * line.unitPriceCents;
}

function invoiceTotal(invoice) {
  const subtotal = invoice.lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const tax = Math.round(subtotal * invoice.taxRate);
  return subtotal + tax - (invoice.discountCents || 0);
}

function isOverdue(invoice, today) {
  return invoice.status !== 'paid' && invoice.dueDate < today;
}

module.exports = { lineTotal, invoiceTotal, isOverdue };
