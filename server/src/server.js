require("dotenv").config();
const { createApp } = require("./app");
const { connectToDatabase } = require("./config/db");

const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI;

async function start() {
  try {
    await connectToDatabase(MONGO_URI);
    console.log("Connected to MongoDB");
    const app = createApp();
    app.listen(PORT, () => {
      console.log(`API listening on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server", err);
    process.exit(1);
  }
}

start();
