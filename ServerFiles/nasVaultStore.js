/**
 * Per-vault JSON persistence for NAS REST CRUDL.
 * Each media row: id, filename, mimeType, metadata (object), base64 (full file), timestamps.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data', 'nas_vaults');

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function vaultPath(vaultKey) {
  const safe = String(vaultKey).replace(/[^a-f0-9_-]/gi, '');
  return path.join(DATA_DIR, `${safe}.json`);
}

function readVault(vaultKey) {
  ensureDir();
  const p = vaultPath(vaultKey);
  if (!fs.existsSync(p)) return { items: [] };
  try {
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(data.items) ? data : { items: [] };
  } catch {
    return { items: [] };
  }
}

function writeVault(vaultKey, data) {
  ensureDir();
  fs.writeFileSync(vaultPath(vaultKey), JSON.stringify(data, null, 0), 'utf8');
}

function byteLengthFromBase64(b64) {
  if (!b64 || typeof b64 !== 'string') return 0;
  try {
    return Buffer.from(b64, 'base64').length;
  } catch {
    return 0;
  }
}

function shapeRow(row, include) {
  const byteLength = row.byteLength || byteLengthFromBase64(row.base64);
  const base = {
    id: row.id,
    filename: row.filename,
    mimeType: row.mimeType,
    metadata: row.metadata && typeof row.metadata === 'object' ? { ...row.metadata } : {},
    byteLength,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
  if (include === 'full') {
    return {
      ...base,
      base64: row.base64,
      dataUrl: row.mimeType && row.base64 ? `data:${row.mimeType};base64,${row.base64}` : null,
    };
  }
  return base;
}

function list(vaultKey, { offset = 0, limit = 100, include = 'metadata' } = {}) {
  const { items } = readVault(vaultKey);
  const slice = items.slice(offset, offset + limit).map((row) => shapeRow(row, include));
  return { items: slice, total: items.length };
}

function getById(vaultKey, id) {
  const { items } = readVault(vaultKey);
  return items.find((r) => r.id === id) || null;
}

function create(vaultKey, { filename, mimeType, base64, metadata = {} }) {
  if (!base64 || typeof base64 !== 'string') {
    throw new Error('base64 body required');
  }
  const vault = readVault(vaultKey);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const row = {
    id,
    filename: filename || 'upload.bin',
    mimeType: mimeType || 'application/octet-stream',
    metadata: metadata && typeof metadata === 'object' ? { ...metadata } : {},
    base64: base64.replace(/\s/g, ''),
    byteLength: byteLengthFromBase64(base64),
    createdAt: now,
    updatedAt: now,
  };
  vault.items.push(row);
  writeVault(vaultKey, vault);
  return shapeRow(row, 'metadata');
}

function update(vaultKey, id, { filename, mimeType, base64, metadata } = {}) {
  const vault = readVault(vaultKey);
  const idx = vault.items.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const row = vault.items[idx];
  if (filename != null) row.filename = String(filename);
  if (mimeType != null) row.mimeType = String(mimeType);
  if (metadata != null && typeof metadata === 'object') {
    row.metadata = { ...row.metadata, ...metadata };
  }
  if (base64 != null && typeof base64 === 'string') {
    row.base64 = base64.replace(/\s/g, '');
    row.byteLength = byteLengthFromBase64(row.base64);
  }
  row.updatedAt = new Date().toISOString();
  vault.items[idx] = row;
  writeVault(vaultKey, vault);
  return shapeRow(row, 'metadata');
}

function remove(vaultKey, id) {
  const vault = readVault(vaultKey);
  const before = vault.items.length;
  vault.items = vault.items.filter((r) => r.id !== id);
  if (vault.items.length === before) return false;
  writeVault(vaultKey, vault);
  return true;
}

function vaultKeyFromCredentials(host, username) {
  const h = String(host || '').trim();
  const u = String(username || '').trim();
  return crypto.createHash('sha256').update(`${h}|${u}`).digest('hex');
}

module.exports = {
  list,
  getById,
  create,
  update,
  remove,
  shapeRow,
  vaultKeyFromCredentials,
  readVault,
};
