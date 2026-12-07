import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** AES-256-GCM helpers for small secrets stored in the database. Format: base64(iv | tag | ciphertext). */
export const encryptString = (key: Buffer, plain: string): string => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
};

export const decryptString = (key: Buffer, payload: string): string => {
  const raw = Buffer.from(payload, 'base64');
  const d = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
};
