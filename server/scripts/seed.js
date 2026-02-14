const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const { connectToDatabase } = require("../src/config/db");
const Invoice = require("../src/models/Invoice");
const InvoiceLine = require("../src/models/InvoiceLine");
const Payment = require("../src/models/Payment");
const Sequence = require("../src/models/Sequence");
const { recalculateInvoice } = require("../src/utils/recalculateInvoice");

async function seed() {
  await connectToDatabase(process.env.MONGO_URI);

  await Promise.all([
    Invoice.deleteMany({}),
    InvoiceLine.deleteMany({}),
    Payment.deleteMany({}),
    Sequence.deleteMany({}),
  ]);

  const invoice = await Invoice.create({
    invoiceNumber: "INV-1001",
    customerName: "Acme Corp",
    issueDate: new Date(),
    dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    status: "DRAFT",
  });

  await InvoiceLine.insertMany([
    {
      invoiceId: invoice._id,
      description: "Design work",
      quantity: 10,
      unitPrice: 50,
    },
    {
      invoiceId: invoice._id,
      description: "Development",
      quantity: 15,
      unitPrice: 80,
    },
  ]);

  await Payment.create({
    invoiceId: invoice._id,
    amount: 400,
    paymentDate: new Date(),
  });

  await recalculateInvoice(invoice._id);

  // Advance sequence so future auto numbers continue after the seeded invoice
  await Sequence.findOneAndUpdate(
    { name: "invoice" },
    { $set: { value: 1001 } },
    { upsert: true, setDefaultsOnInsert: true },
  );

  console.log("Seeded sample invoice data");
  await mongoose.connection.close();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
