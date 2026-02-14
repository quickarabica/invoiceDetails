const mongoose = require("mongoose");
const Invoice = require("../models/Invoice");
const InvoiceLine = require("../models/InvoiceLine");
const Payment = require("../models/Payment");

async function recalculateInvoice(invoiceId) {
  if (!mongoose.isValidObjectId(invoiceId)) {
    throw new Error("Invalid invoice id");
  }

  const invoice = await Invoice.findById(invoiceId);
  if (!invoice) {
    throw new Error("Invoice not found");
  }

  const [lineTotals] = await InvoiceLine.aggregate([
    { $match: { invoiceId: invoice._id } },
    { $group: { _id: null, total: { $sum: "$lineTotal" } } },
  ]);

  const [paymentTotals] = await Payment.aggregate([
    { $match: { invoiceId: invoice._id } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);

  const subtotal = Number(lineTotals?.total || 0);
  const amountPaid = Number(paymentTotals?.total || 0);
  const taxRate = Number(invoice.taxRate || 0);
  const taxAmount = Math.max(subtotal * (taxRate / 100), 0);
  const total = subtotal + taxAmount;
  const balanceDue = Math.max(total - amountPaid, 0);

  const now = new Date();
  const isOverdue =
    balanceDue > 0 &&
    invoice.dueDate &&
    new Date(invoice.dueDate) < now &&
    !invoice.isArchived;
  const daysOverdue = isOverdue
    ? Math.max(
        Math.ceil(
          (now.getTime() - new Date(invoice.dueDate).getTime()) /
            (1000 * 60 * 60 * 24),
        ),
        0,
      )
    : 0;
  let status = "DRAFT";
  if (balanceDue === 0 && total > 0) {
    status = "PAID";
  } else if (isOverdue) {
    status = "OVERDUE";
  }

  invoice.subtotal = subtotal;
  invoice.taxAmount = taxAmount;
  invoice.total = total;
  invoice.amountPaid = amountPaid;
  invoice.balanceDue = balanceDue;
  invoice.isOverdue = isOverdue;
  invoice.daysOverdue = daysOverdue;
  invoice.status = status;

  await invoice.save();
  return invoice;
}

module.exports = { recalculateInvoice };
