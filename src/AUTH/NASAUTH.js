import { AuthServiceBase } from './AuthServiceBase';
import NASAPI from '../API/NASAPI';

class NASAUTH extends AuthServiceBase {
  constructor() {
    super();
    this.nasAPI = new NASAPI();
    this.host = null;
    this.port = 22;
    this.username = null;
    this.password = null;
    this.photoFolder = null;
    this.isConnected = false;
  }

  ensureConnected() {
    if (!this.isConnected) throw new Error('Not connected to NAS');
  }

  async authenticate(host, port = 22, username, password, photoFolder = '/Photos') {
    try {
      if (!host || !username || !password) throw new Error('Host, username, and password are required');

      this.host = host;
      this.port = port || 22;
      this.username = username;
      this.password = password;
      this.photoFolder = photoFolder;

      await this.nasAPI.connect(host, this.port, username, password, photoFolder);
      this.isConnected = true;

      return { success: true, message: `NAS configured: ${host}`, host: this.host, username: this.username };
    } catch (error) {
      console.error('NAS authentication error:', error.message);
      this.isConnected = false;
      throw new Error(`Failed to connect to NAS: ${error.message}`);
    }
  }

  async getAccessToken() {
    this.ensureConnected();
    return { host: this.host, username: this.username, isConnected: this.isConnected };
  }

  async refreshToken() {
    if (this.host && this.username && this.password) {
      return await this.authenticate(this.host, this.port, this.username, this.password, this.photoFolder);
    }
    throw new Error('No NAS credentials available for reconnection');
  }

  async revokeAccess() {
    try {
      await this.nasAPI.disconnect();
    } catch (error) {
      console.error('Disconnect error:', error.message);
    }
    this.isConnected = false;
    this.host = null;
    this.username = null;
    this.password = null;
    this.photoFolder = null;
    return { success: true, message: 'NAS connection closed' };
  }

  async getUserInfo() {
    this.ensureConnected();
    return {
      host: this.host,
      username: this.username,
      port: this.port,
      photoFolder: this.photoFolder,
      connectedAt: new Date().toISOString(),
      serverType: 'NAS REST (CRUDL)',
    };
  }

  async listDirectory(remotePath = '/') {
    this.ensureConnected();
    return await this.nasAPI.listDirectory(remotePath);
  }

  async uploadFile(localPath, remotePath) {
    this.ensureConnected();
    return await this.nasAPI.uploadFile(localPath, remotePath);
  }

  async getPhotos(photoFolder = null) {
    this.ensureConnected();
    return await this.nasAPI.getPhotos(photoFolder || this.photoFolder || '/Photos');
  }

  /** Fetches EXIF/size metadata for a remote file via the REST backend (see ServerFiles/server.js). */
  async fetchFileMetadata(remotePath) {
    this.ensureConnected();
    return await this.nasAPI.getFileMetadata(remotePath);
  }

  async createDirectory(remotePath) {
    this.ensureConnected();
    return await this.nasAPI.createDirectory(remotePath);
  }

  async deleteFile(remotePath) {
    this.ensureConnected();
    return await this.nasAPI.deleteFile(remotePath);
  }

  async renameMedia(mediaId, newFilename) {
    this.ensureConnected();
    return await this.nasAPI.renameMedia(mediaId, newFilename);
  }
}

export default NASAUTH;
