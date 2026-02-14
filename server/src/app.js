const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const invoiceRoutes = require("./routes/invoiceRoutes");
const { authMiddleware } = require("./middleware/auth");
const { login } = require("./controllers/authController");
const { errorHandler } = require("./middleware/errorHandler");

function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use(morgan("dev"));

  app.post("/api/auth/login", login);

  app.use("/api", authMiddleware, invoiceRoutes);

  app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
