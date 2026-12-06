import dns from 'node:dns/promises';
import mongoose from 'mongoose';
import { env } from './env.js';

try {
  dns.setServers(['1.1.1.1', '8.8.8.8']);
} catch {
  // Non-fatal on restricted environments
}

let listenersAttached = false;

const attachListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    console.log(`MongoDB connected: ${mongoose.connection.name}`);
  });

  mongoose.connection.on('error', (err) => {
    console.error(`MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected.');
  });
};

export const connectDB = async (customUri) => {
  attachListeners();
  const uri = customUri || env.mongoUri;

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000
    });
    return conn;
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    return null;
  }
};

/**
 * Checks whether the current MongoDB topology supports multi-document transactions
 * (replica set or mongos).
 */
export const supportsTransactions = async () => {
  try {
    if (mongoose.connection.readyState !== 1) return false;
    const admin = mongoose.connection.db.admin();
    const hello = await admin.command({ hello: 1 });
    return Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    return false;
  }
};

export default connectDB;
