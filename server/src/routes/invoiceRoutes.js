const express = require("express");
const {
  createInvoice,
  listInvoices,
  getInvoiceDetails,
  addPayment,
  archiveInvoice,
  restoreInvoice,
  getInvoicePdf,
} = require("../controllers/invoiceController");

const router = express.Router();

router.post("/invoices", createInvoice);
router.get("/invoices", listInvoices);
router.get("/invoices/:id", getInvoiceDetails);
router.get("/invoices/:id/pdf", getInvoicePdf);
router.post("/invoices/:id/payments", addPayment);
router.post("/invoices/archive", archiveInvoice);
router.post("/invoices/restore", restoreInvoice);

module.exports = router;
