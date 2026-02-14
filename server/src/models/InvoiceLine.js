const mongoose = require("mongoose");

const InvoiceLineSchema = new mongoose.Schema(
  {
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Invoice",
      required: true,
      index: true,
    },
    description: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0, default: 0 },
  },
  { timestamps: true },
);

InvoiceLineSchema.pre("validate", function computeLineTotal(next) {
  this.lineTotal = Number(this.quantity || 0) * Number(this.unitPrice || 0);
  next();
});

module.exports = mongoose.model("InvoiceLine", InvoiceLineSchema);
