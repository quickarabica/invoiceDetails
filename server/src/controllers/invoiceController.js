const mongoose = require("mongoose");
const { z } = require("zod");
const Invoice = require("../models/Invoice");
const InvoiceLine = require("../models/InvoiceLine");
const Payment = require("../models/Payment");
const Sequence = require("../models/Sequence");
const { recalculateInvoice } = require("../utils/recalculateInvoice");
const PDFDocument = require("pdfkit");

function formatCurrency(amount, currency) {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
    }).format(Number(amount || 0));
  } catch (err) {
    return `${currency || "USD"} ${Number(amount || 0).toFixed(2)}`;
  }
}

const objectIdSchema = z
  .string()
  .refine((val) => mongoose.isValidObjectId(val), "Invalid id");

const lineSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().nonnegative(),
  unitPrice: z.number().nonnegative(),
});

const createInvoiceSchema = z.object({
  customerName: z.string().min(1),
  issueDate: z.string().datetime(),
  dueDate: z.string().datetime(),
  currency: z.string().min(3).max(5).default("USD"),
  taxRate: z.number().nonnegative().default(0),
  lines: z.array(lineSchema).min(1),
});

async function nextInvoiceNumber() {
  // Ensure sequence is ahead of any existing invoice numbers
  const maxFromInvoices = await Invoice.aggregate([
    {
      $project: {
        num: {
          $toInt: {
            $replaceAll: {
              input: "$invoiceNumber",
              find: "INV-",
              replacement: "",
            },
          },
        },
      },
    },
    { $group: { _id: null, maxNum: { $max: "$num" } } },
  ])
    .then((res) => res?.[0]?.maxNum || 1000)
    .catch(() => 1000);

  const seqDoc = await Sequence.findOne({ name: "invoice" });
  const base = Math.max(seqDoc?.value || 1000, maxFromInvoices);
  const nextValue = base + 1;

  const updated = await Sequence.findOneAndUpdate(
    { name: "invoice" },
    { $set: { value: nextValue } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  return `INV-${String(updated.value).padStart(4, "0")}`;
}

async function createInvoice(req, res, next) {
  try {
    const payload = createInvoiceSchema.parse(req.body);

    const invoiceNumber = await nextInvoiceNumber();

    const invoice = await Invoice.create({
      invoiceNumber,
      customerName: payload.customerName,
      issueDate: new Date(payload.issueDate),
      dueDate: new Date(payload.dueDate),
      currency: payload.currency || "USD",
      taxRate: Number(payload.taxRate || 0),
      status: "DRAFT",
    });

    const linesToInsert = payload.lines.map((line) => ({
      invoiceId: invoice._id,
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    }));

    await InvoiceLine.insertMany(linesToInsert);
    const updatedInvoice = await recalculateInvoice(invoice._id);
    const lines = await InvoiceLine.find({ invoiceId: invoice._id }).sort({
      createdAt: 1,
    });

    res.status(201).json({ invoice: updatedInvoice, lines });
  } catch (err) {
    next(err);
  }
}

async function listInvoices(req, res, next) {
  try {
    const includeArchived = req.query.includeArchived === "true";
    const filter = includeArchived ? {} : { isArchived: false };
    const invoices = await Invoice.find(filter).sort({ createdAt: -1 });
    const recalculated = await Promise.all(
      invoices.map((inv) => recalculateInvoice(inv._id)),
    );
    res.json({ data: recalculated });
  } catch (err) {
    next(err);
  }
}

async function getInvoiceDetails(req, res, next) {
  try {
    const id = objectIdSchema.parse(req.params.id);
    const invoice = await recalculateInvoice(id);
    const [lines, payments] = await Promise.all([
      InvoiceLine.find({ invoiceId: id }).sort({ createdAt: 1 }),
      Payment.find({ invoiceId: id }).sort({ paymentDate: -1 }),
    ]);

    res.json({
      invoice,
      lines,
      payments,
      totals: {
        subtotal: invoice.subtotal,
        taxRate: invoice.taxRate,
        taxAmount: invoice.taxAmount,
        total: invoice.total,
        amountPaid: invoice.amountPaid,
        balanceDue: invoice.balanceDue,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function addPayment(req, res, next) {
  try {
    const id = objectIdSchema.parse(req.params.id);

    const schema = z.object({
      amount: z.number().positive(),
      paymentDate: z.string().datetime().optional(),
    });

    const payload = schema.parse(req.body);
    const invoice = await recalculateInvoice(id);

    if (invoice.isArchived) {
      return res
        .status(400)
        .json({ error: "Cannot add payment to an archived invoice" });
    }

    if (payload.amount > invoice.balanceDue) {
      return res.status(400).json({ error: "Overpayment is not allowed" });
    }

    await Payment.create({
      invoiceId: invoice._id,
      amount: payload.amount,
      paymentDate: payload.paymentDate
        ? new Date(payload.paymentDate)
        : new Date(),
    });

    const updatedInvoice = await recalculateInvoice(id);
    const payments = await Payment.find({ invoiceId: id }).sort({
      paymentDate: -1,
    });

    res.status(201).json({ invoice: updatedInvoice, payments });
  } catch (err) {
    next(err);
  }
}

async function archiveInvoice(req, res, next) {
  try {
    const { invoiceId } = z
      .object({ invoiceId: objectIdSchema })
      .parse(req.body);
    const invoice = await Invoice.findByIdAndUpdate(
      invoiceId,
      { isArchived: true },
      { new: true },
    );
    if (!invoice) {
      return res.status(404).json({ error: "Invoice not found" });
    }
    res.json({ invoice });
  } catch (err) {
    next(err);
  }
}

async function restoreInvoice(req, res, next) {
  try {
    const { invoiceId } = z
      .object({ invoiceId: objectIdSchema })
      .parse(req.body);
    const invoice = await Invoice.findByIdAndUpdate(
      invoiceId,
      { isArchived: false },
      { new: true },
    );
    if (!invoice) {
      return res.status(404).json({ error: "Invoice not found" });
    }
    res.json({ invoice });
  } catch (err) {
    next(err);
  }
}

async function getInvoicePdf(req, res, next) {
  try {
    const id = objectIdSchema.parse(req.params.id);
    const invoice = await recalculateInvoice(id);
    const [lines, payments] = await Promise.all([
      InvoiceLine.find({ invoiceId: id }).sort({ createdAt: 1 }),
      Payment.find({ invoiceId: id }).sort({ paymentDate: -1 }),
    ]);

    const doc = new PDFDocument({ margin: 50 });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename=${invoice.invoiceNumber}.pdf`,
    );
    doc.pipe(res);

    doc
      .fontSize(24)
      .text(`Invoice ${invoice.invoiceNumber}`, { align: "right" });
    doc.moveDown();
    doc.fontSize(12).text(`Customer: ${invoice.customerName}`);
    doc.text(`Issue Date: ${new Date(invoice.issueDate).toLocaleDateString()}`);
    doc.text(`Due Date: ${new Date(invoice.dueDate).toLocaleDateString()}`);
    doc.text(
      `Status: ${invoice.status}${invoice.isOverdue ? ` (${invoice.daysOverdue} days overdue)` : ""}`,
    );
    doc.text(`Currency: ${invoice.currency}`);
    doc.text(`Tax Rate: ${invoice.taxRate}%`);
    doc.moveDown();

    doc.fontSize(14).text("Line Items");
    doc.moveDown(0.5);

    doc.fontSize(11).text("Description", { continued: true });
    doc.text("Qty", 260, doc.y, { continued: true });
    doc.text("Unit Price", 320, doc.y, { continued: true });
    doc.text("Line Total", 430, doc.y);
    doc.moveDown(0.4);
    doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();

    lines.forEach((line) => {
      doc.moveDown(0.2);
      doc.text(line.description, 50, doc.y, { width: 200 });
      doc.text(String(line.quantity), 260, doc.y, { width: 40 });
      doc.text(formatCurrency(line.unitPrice, invoice.currency), 320, doc.y, {
        width: 90,
      });
      doc.text(formatCurrency(line.lineTotal, invoice.currency), 430, doc.y, {
        width: 120,
      });
    });

    doc.moveDown();
    doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
    doc.moveDown(0.5);

    doc
      .fontSize(12)
      .text(`Subtotal: ${formatCurrency(invoice.subtotal, invoice.currency)}`, {
        align: "right",
      });
    doc.text(
      `Tax (${invoice.taxRate}%): ${formatCurrency(invoice.taxAmount, invoice.currency)}`,
      {
        align: "right",
      },
    );
    doc.text(`Total: ${formatCurrency(invoice.total, invoice.currency)}`, {
      align: "right",
    });
    doc.text(
      `Amount Paid: ${formatCurrency(invoice.amountPaid, invoice.currency)}`,
      { align: "right" },
    );
    doc.text(
      `Balance Due: ${formatCurrency(invoice.balanceDue, invoice.currency)}`,
      { align: "right" },
    );

    if (payments.length) {
      doc.moveDown();
      doc.fontSize(14).text("Payments");
      payments.forEach((pmt) => {
        doc
          .fontSize(12)
          .text(`${new Date(pmt.paymentDate).toLocaleDateString()}`, {
            continued: true,
          })
          .text(` ${formatCurrency(pmt.amount, invoice.currency)}`, {
            align: "right",
          });
      });
    }

    doc.end();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createInvoice,
  listInvoices,
  getInvoiceDetails,
  addPayment,
  archiveInvoice,
  restoreInvoice,
  getInvoicePdf,
};
