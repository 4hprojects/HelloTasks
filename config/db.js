const mongoose = require('mongoose');

/**
 * Connects Mongoose and resolves with the connection.
 * The session store reuses this connection's client, so the app holds one
 * MongoDB connection pool instead of two.
 */
async function connectDB() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB connected');
    return mongoose.connection;
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  }
}

module.exports = connectDB;
