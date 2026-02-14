const mongoose = require("mongoose");

async function connectToDatabase(mongoUri) {
  if (!mongoUri) {
    throw new Error("Missing MONGO_URI");
  }

  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 8000,
  });

  return mongoose.connection;
}

module.exports = { connectToDatabase };
