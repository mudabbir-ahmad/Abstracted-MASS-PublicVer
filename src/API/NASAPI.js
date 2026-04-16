import axios from 'axios';
import { File } from 'expo-file-system';

const DEFAULT_BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'http://localhost:3001';

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return typeof btoa !== 'undefined' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

function guessMimeFromName(name = '') {
  const ext = `.${name.toLowerCase().split('.').pop()}`;
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.heic': 'image/heic',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
  };
  return map[ext] || 'application/octet-stream';
}

class NASAPI {
  constructor(backendUrl = DEFAULT_BACKEND_URL) {
    this.backendUrl = backendUrl;
    this.connectionToken = null;
    this.isConnected = false;
    this.credentials = null;
  }

  getHeaders() {
    if (!this.connectionToken) return {};
    return { Authorization: `Bearer ${this.connectionToken}` };
  }

  /**
   * Opens a REST session (vault scoped by host + username).
   */
  async connect(host, port, username, password, photoFolder = '/Photos') {
    if (!host || !username || !password) throw new Error('Host, username, and password are required');

    this.credentials = { host, port: port || 22, username, photoFolder };

    try {
      const response = await axios.post(
        `${this.backendUrl}/api/nas/sessions`,
        { host, port: port || 22, username, password },
        { timeout: 10000 }
      );
      if (response.data?.success && response.data.connectionToken) {
        this.connectionToken = response.data.connectionToken;
        this.isConnected = true;
        return { success: true, message: `Connected to NAS REST API (${host})` };
      }
    } catch (_) {
      console.log('NAS backend not available, credentials stored locally only');
    }

    this.isConnected = true;
    return {
      success: true,
      message: `NAS configured: ${host} (backend session pending)`,
      connectionData: this.credentials,
    };
  }

  /** List — GET /api/nas/media */
  async listMedia({ offset = 0, limit = 100, include = 'metadata' } = {}) {
    if (!this.connectionToken) return { items: [], total: 0 };
    const response = await axios.get(`${this.backendUrl}/api/nas/media`, {
      headers: this.getHeaders(),
      params: { offset, limit, include },
      timeout: 120000,
    });
    return response.data;
  }

  /** Read — GET /api/nas/media/:id */
  async getMedia(id, { include = 'metadata' } = {}) {
    if (!this.connectionToken) throw new Error('Backend not connected');
    const response = await axios.get(`${this.backendUrl}/api/nas/media/${encodeURIComponent(id)}`, {
      headers: this.getHeaders(),
      params: { include },
      timeout: 120000,
    });
    return response.data;
  }

  /** Create — POST /api/nas/media */
  async createMedia({ filename, mimeType, base64, metadata = {} }) {
    if (!this.connectionToken) throw new Error('Backend not connected');
    const response = await axios.post(
      `${this.backendUrl}/api/nas/media`,
      { filename, mimeType, base64, metadata },
      { headers: { ...this.getHeaders(), 'Content-Type': 'application/json' }, timeout: 120000 }
    );
    return response.data;
  }

  /** Update — PUT /api/nas/media/:id */
  async updateMedia(id, payload) {
    if (!this.connectionToken) throw new Error('Backend not connected');
    const response = await axios.put(
      `${this.backendUrl}/api/nas/media/${encodeURIComponent(id)}`,
      payload,
      { headers: { ...this.getHeaders(), 'Content-Type': 'application/json' }, timeout: 120000 }
    );
    return response.data;
  }

  /** Delete — DELETE /api/nas/media/:id */
  async deleteMedia(id) {
    if (!this.connectionToken) throw new Error('Backend not connected');
    await axios.delete(`${this.backendUrl}/api/nas/media/${encodeURIComponent(id)}`, {
      headers: this.getHeaders(),
      timeout: 30000,
    });
    return { success: true };
  }

  /**
   * Maps vault rows to app media items. `include=full` loads data URLs for thumbnails.
   */
  async getPhotos(_folder = null) {
    const targetFolder = _folder || this.credentials?.photoFolder || '/Photos';
    if (!this.connectionToken) {
      return { mediaItems: [], folder: targetFolder, message: 'Backend not connected' };
    }

    try {
      const { items = [], total = 0 } = await this.listMedia({ offset: 0, limit: 200, include: 'full' });
      const mediaItems = items.map((row) => {
        const meta = row.metadata || {};
        const dateTaken = meta.dateTaken || meta.DateTimeOriginal || meta.creationTime || row.createdAt;
        const isVideo = (row.mimeType || '').startsWith('video');
        const dateTakenIso = meta.dateTaken
          || (typeof dateTaken === 'string' ? dateTaken : null)
          || (dateTaken != null ? new Date(dateTaken).toISOString() : null);
        return {
          source_service: 'NAS',
          source_id: row.id,
          title: row.filename,
          remote_path: row.id,
          media_type: isVideo ? 'video' : 'photo',
          created_date: dateTakenIso || dateTaken,
          size: row.byteLength,
          metadata_json: JSON.stringify({
            width: meta.width,
            height: meta.height,
            cameraMake: meta.cameraMake || meta.Make,
            cameraModel: meta.cameraModel || meta.Model,
            dateTaken: dateTakenIso,
            mimeType: row.mimeType,
            ...meta,
          }),
          local_path: row.dataUrl || null,
        };
      });

      return { mediaItems, folder: targetFolder, total };
    } catch (error) {
      console.error('NAS getPhotos error:', error.message);
      return { mediaItems: [], folder: targetFolder };
    }
  }

  /** Flat shape expected by MediaMetadataService.enrichNasItem */
  async getFileMetadata(mediaId) {
    const row = await this.getMedia(mediaId, { include: 'metadata' });
    const m = row.metadata || {};
    return {
      width: m.width,
      height: m.height,
      ExifImageWidth: m.width,
      ExifImageHeight: m.height,
      Make: m.cameraMake || m.Make,
      Model: m.cameraModel || m.Model,
      DateTimeOriginal: m.dateTaken || m.DateTimeOriginal || m.CreateDate || row.createdAt,
      dateTaken: m.dateTaken,
      CreateDate: m.CreateDate,
      MIMEType: row.mimeType,
      fileSize: row.byteLength,
    };
  }

  async listDirectory(_path = '/') {
    const { items = [] } = await this.listMedia({ limit: 500, include: 'metadata' });
    return {
      path: '/',
      files: items.map((i) => ({
        name: i.filename,
        isDirectory: false,
        size: i.byteLength,
        modifyTime: i.updatedAt,
        id: i.id,
      })),
      count: items.length,
    };
  }

  async uploadFile(localPath, remotePath) {
    const file = new File(localPath);
    if (!file.exists) throw new Error('Local file not found');
    const buf = await file.arrayBuffer();
    const base64 = arrayBufferToBase64(buf);
    const name = (remotePath && remotePath.split('/').pop()) || file.name || 'upload';
    return this.createMedia({
      filename: name,
      mimeType: guessMimeFromName(name),
      base64,
      metadata: { uploadedFrom: localPath },
    });
  }

  async createDirectory(_remotePath) {
    return { success: true, message: 'REST vault has no directories; use POST /api/nas/media' };
  }

  async deleteFile(mediaId) {
    return this.deleteMedia(mediaId);
  }

  async renameMedia(mediaId, newFilename) {
    if (!mediaId || !newFilename) throw new Error('mediaId and newFilename are required');
    return this.updateMedia(mediaId, { filename: newFilename });
  }

  async disconnect() {
    if (this.connectionToken) {
      try {
        await axios.delete(`${this.backendUrl}/api/nas/sessions/current`, {
          headers: this.getHeaders(),
          timeout: 5000,
        });
      } catch (_) {
        /* session may already be invalid */
      }
    }
    this.connectionToken = null;
    this.isConnected = false;
    this.credentials = null;
    return { success: true };
  }

  getConnectionInfo() {
    return this.credentials ? { ...this.credentials, isConnected: this.isConnected } : null;
  }
}

export default NASAPI;
