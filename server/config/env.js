import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverEnvPath = path.resolve(__dirname, '../.env');
const rootEnvPath = path.resolve(__dirname, '../../.env');

try {
  if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(serverEnvPath);
    } catch {
      try {
        process.loadEnvFile(rootEnvPath);
      } catch {
        // Environment variables may already be provided by the runtime
      }
    }
  }
} catch {
  // Ignore env file loading errors
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/sahulat',
  jwtSecret: process.env.JWT_SECRET || 'sahulat_dev_jwt_secret_change_in_production',
  jwtExpire: process.env.JWT_EXPIRE || '7d',
  adminInviteCode: process.env.ADMIN_INVITE_CODE || '',
  clientUrl: process.env.CLIENT_URL || process.env.client_url || 'http://localhost:5173',
  publicAppUrl: process.env.PUBLIC_APP_URL || `http://localhost:${Number(process.env.PORT) || 5000}`,
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || ''
  },
  ai: {
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash'
  }
};

export default env;
