import { AuthServiceBase } from './AuthServiceBase';

class IOSAUTH extends AuthServiceBase {
  constructor() {
    super();
    this.accessToken = null;
  }

  async authenticate() {
    this.accessToken = 'icloud_placeholder_' + Date.now();
    return { success: true, accessToken: this.accessToken, message: 'iCloud placeholder — full integration pending' };
  }

  async getAccessToken() {
    if (this.accessToken) return this.accessToken;
    throw new Error('Not authenticated with iCloud');
  }

  async refreshToken() { return this.authenticate(); }

  async revokeAccess() {
    this.accessToken = null;
    return { success: true };
  }

  async getUserInfo() { return { id: 'icloud_placeholder', name: 'iCloud User' }; }
  async getPhotos() { return { mediaItems: [], nextPageToken: null }; }
  async getAlbums() { return { albums: [], nextPageToken: null }; }
}

export default IOSAUTH;

