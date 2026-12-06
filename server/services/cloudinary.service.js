import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import cloudinary, { isCloudinaryConfigured } from '../config/cloudinary.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, '../uploads');

const sanitizeFilename = (name) =>
  path
    .basename(name || 'document')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);

const uploadToCloudinaryBuffer = (file, folder) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'auto',
        use_filename: true,
        unique_filename: true
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(file.buffer);
  });

export const uploadDocument = async (file, label = 'document', folder = 'sahulat/providers') => {
  if (!file) return null;

  if (isCloudinaryConfigured()) {
    const result = await uploadToCloudinaryBuffer(file, folder);
    return {
      label,
      originalName: file.originalname,
      url: result.secure_url,
      publicId: result.public_id,
      storageType: 'cloudinary',
      mimeType: file.mimetype,
      sizeBytes: file.size,
      uploadedAt: new Date()
    };
  }

  // Local disk fallback when Cloudinary credentials are absent
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const uniquePrefix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const safeName = sanitizeFilename(file.originalname);
  const storedName = `${uniquePrefix}-${safeName}`;
  const fullPath = path.join(UPLOADS_DIR, storedName);

  await fs.writeFile(fullPath, file.buffer);

  return {
    label,
    originalName: file.originalname,
    url: `/uploads/${storedName}`,
    publicId: storedName,
    storageType: 'local',
    mimeType: file.mimetype,
    sizeBytes: file.size,
    uploadedAt: new Date()
  };
};

export const uploadProviderDocs = async (files = [], fallbackLabel = 'document') => {
  if (!Array.isArray(files) || files.length === 0) return [];
  return Promise.all(
    files.map((file) => {
      const label = file.fieldname && file.fieldname !== 'documents' ? file.fieldname : fallbackLabel;
      return uploadDocument(file, label, 'sahulat/providers');
    })
  );
};
