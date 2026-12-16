const mongoose = require('mongoose');

let lastDbError = '';

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri || uri.includes('<username>') || uri.includes('<password>')) {
    lastDbError = 'MONGODB_URI is not configured with real Atlas credentials in .env.';
    console.warn(`[DB] ${lastDbError}`);
    return false;
  }

  try {
    const conn = await mongoose.connect(uri, {
      dbName: 'BooksData',
      serverSelectionTimeoutMS: 8000,
    });
    lastDbError = '';
    console.log(`[DB] MongoDB Atlas connected: ${conn.connection.host} (DB: ${conn.connection.name})`);
    return true;
  } catch (err) {
    lastDbError = err.message;
    console.error(`[DB] Connection failed: ${err.message}`);
    throw err;
  }
}

function getLastDbError() {
  return lastDbError;
}

module.exports = connectDB;
module.exports.getLastDbError = getLastDbError;
