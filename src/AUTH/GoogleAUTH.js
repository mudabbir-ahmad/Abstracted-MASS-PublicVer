import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import * as Application from 'expo-application';
import { File, Directory, Paths } from 'expo-file-system';
import { AuthServiceBase } from './AuthServiceBase';
import MediaMetadataService from '../services/MediaMetadataService';
import { logError } from '../services/ErrorHandler';
import { Platform, Linking } from 'react-native';

WebBrowser.maybeCompleteAuthSession();

const ANDROID_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || '').trim();
const IOS_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '').trim();
const ACTIVE_CLIENT_ID = Platform.select({
  android: ANDROID_CLIENT_ID,
  ios: IOS_CLIENT_ID || ANDROID_CLIENT_ID,
  default: ANDROID_CLIENT_ID || IOS_CLIENT_ID,
});
// Prefer Expo's redirect builder so the OAuth callback works in app builds.
const REDIRECT_URI = AuthSession.makeRedirectUri({
  path: 'oauthredirect',
  native: `${Application.applicationId}:/oauthredirect`,
});

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

const SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
];

const PICKER_API = 'https://photospicker.googleapis.com/v1';

const CACHE_DIR = new Directory(Paths.cache, 'google_photos');

const EMPTY_PICK_RESULT = { mediaItems: [], nextPageToken: null, sessionId: null };

class GoogleAUTH extends AuthServiceBase {
  constructor() {
    super();
    this.accessToken = null;
    this.refreshToken = null;
    this.expiresAt = null;
    this.email = null;
  }

  _setTokenState(tokenData) {
    this.accessToken = tokenData.access_token;
    this.refreshToken = tokenData.refresh_token || this.refreshToken || null;
    this.expiresAt = Date.now() + (tokenData.expires_in || 3600) * 1000;
  }

  _buildPickerError(code, message, sessionId = null) {
    return {
      ...EMPTY_PICK_RESULT,
      sessionId,
      error: { code, message },
    };
  }

  async authenticate() {
    if (!ACTIVE_CLIENT_ID) {
      const err = new Error(
        'Google OAuth client ID missing. Set EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID in .env and restart Expo.'
      );
      logError('Google Auth', err);
      throw err;
    }

    console.log('OAuth redirect URI:', REDIRECT_URI);
    console.log('Google client ID loaded from env:', `${ACTIVE_CLIENT_ID.slice(0, 14)}...`);
    console.log('Requesting scopes:', SCOPES.join(' '));

    const authRequest = new AuthSession.AuthRequest({
      clientId: ACTIVE_CLIENT_ID,
      scopes: SCOPES,
      redirectUri: REDIRECT_URI,
      responseType: AuthSession.ResponseType.Code,
      usePKCE: true,
      extraParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    });

    const result = await authRequest.promptAsync(GOOGLE_DISCOVERY, { useProxy: false });

    if (result.type !== 'success') {
      const err = new Error(
        result?.params?.error_description
          || result?.params?.error
          || result?.error?.message
          || `Google authentication failed: ${result.type}`
      );
      logError('Google Auth', err);
      throw err;
    }

    const tokenBody = new URLSearchParams({
      client_id: ACTIVE_CLIENT_ID,
      code: result.params.code,
      code_verifier: authRequest.codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT_URI,
    });

    const tokenResponse = await fetch(GOOGLE_DISCOVERY.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
    });

    const tokenData = await tokenResponse.json();

    if (tokenData.error) {
      const err = new Error(tokenData.error_description || tokenData.error);
      logError('Google Token Exchange', err);
      throw err;
    }

    this._setTokenState(tokenData);

    console.log('Google token granted scopes:', tokenData.scope || '(none returned)');

    const userInfo = await this.fetchUserInfo();
    this.email = userInfo?.email || 'google-user';

    return {
      success: true,
      accessToken: this.accessToken,
      refreshToken: this.refreshToken,
      email: this.email,
    };
  }

  async fetchUserInfo() {
    try {
      const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${this.accessToken}` },
      });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  async getAccessToken() {
    if (this.accessToken && this.expiresAt > Date.now()) return this.accessToken;
    if (this.refreshToken) return await this.refreshAccessToken();
    throw new Error('No valid Google access token');
  }

  async refreshAccessToken() {
    const body = new URLSearchParams({
      client_id: ACTIVE_CLIENT_ID,
      refresh_token: this.refreshToken,
      grant_type: 'refresh_token',
    });

    const response = await fetch(GOOGLE_DISCOVERY.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const data = await response.json();
    if (data.error) {
      const err = new Error(data.error_description || data.error);
      logError('Token Refresh', err);
      throw err;
    }

    this._setTokenState(data);
    return this.accessToken;
  }

  async revokeAccess() {
    try {
      if (this.accessToken) {
        await fetch(`${GOOGLE_DISCOVERY.revocationEndpoint}?token=${this.accessToken}`, {
          method: 'POST',
        });
      }
    } catch (err) {
      logError('Revoke', err);
    }
    this.accessToken = null;
    this.refreshToken = null;
    this.expiresAt = null;
    this.email = null;
    return { success: true };
  }

  async getUserInfo() {
    const info = await this.fetchUserInfo();
    return info || { id: 'google_user', email: this.email || 'unknown', name: 'Google User' };
  }

  async _createPickerSession() {
    const token = await this.getAccessToken();
    const res = await fetch(`${PICKER_API}/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    if (!res.ok) {
      const body = await res.text();
      logError('Picker Session Create', `${res.status}: ${body}`);
      return { error: { code: res.status, message: body } };
    }

    return await res.json();
  }

  _parseFileExtension(item) {
    if (item.mime_type?.includes('png')) return '.png';
    if (item.mime_type?.includes('gif')) return '.gif';
    if (item.mime_type?.includes('webp')) return '.webp';
    return '.jpg';
  }

  async _waitForSession(sessionId) {
    const token = await this.getAccessToken();
    const maxAttempts = 20;
    const delayMs = 1500;

    for (let i = 0; i < maxAttempts; i++) {
      const res = await fetch(`${PICKER_API}/sessions/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        logError('Picker Session Poll', `${res.status}: ${await res.text()}`);
        return null;
      }

      const session = await res.json();
      if (session.mediaItemsSet) return session;

      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    console.warn('Picker session timed out waiting for user selection');
    return null;
  }

  async _fetchPickerMediaItems(sessionId, pageSize = 100, pageToken = null) {
    const token = await this.getAccessToken();
    const params = new URLSearchParams({
      sessionId,
      pageSize: String(pageSize),
    });
    if (pageToken) params.append('pageToken', pageToken);

    const res = await fetch(`${PICKER_API}/mediaItems?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const body = await res.text();
      logError('Picker MediaItems', `${res.status}: ${body}`);
      return { mediaItems: [], nextPageToken: null };
    }

    return await res.json();
  }

  _normalisePickerItems(items) {
    if (!items?.length) return [];

    return items.map((item, idx) => {
      const file = item.mediaFile || item;
      const baseUrl = file.baseUrl || item.baseUrl || null;
      const filename = file.filename || item.filename || 'Untitled';
      const mimeType = file.mimeType || item.mimeType || null;
      const isVideo = mimeType?.startsWith('video');
      const creationTime = file.mediaFileMetadata?.creationTime
        || item.mediaFileMetadata?.creationTime
        || null;
      const mw = file.mediaFileMetadata?.width ?? item.mediaFileMetadata?.width;
      const mh = file.mediaFileMetadata?.height ?? item.mediaFileMetadata?.height;

      if (idx === 0) {
        console.log(`Normalising item[0]: id=${item.id}, baseUrl=${baseUrl?.substring(0, 60)}…, filename=${filename}, mime=${mimeType}`);
      }

      return {
        source_service: 'GOOGLE_PHOTOS',
        source_id: item.id || file.id || `picker_${Date.now()}_${idx}`,
        title: filename,
        description: '',
        local_path: null,
        remote_path: baseUrl || '',
        picker_base_url: baseUrl,
        media_type: isVideo ? 'video' : 'photo',
        mime_type: mimeType,
        created_date: creationTime,
        width: mw,
        height: mh,
      };
    }).map((m) => MediaMetadataService.enrichGooglePickerItem(m));
  }

  async downloadPickerPhotos(items) {
    const token = await this.getAccessToken();

    if (!CACHE_DIR.exists) {
      CACHE_DIR.create({ intermediates: true });
    } else {
      try {
        const entries = CACHE_DIR.list();
        for (const entry of entries) {
          if (entry instanceof File && entry.size < 1024) {
            entry.delete();
          }
        }
      } catch (_) {}
    }

    const results = [];
    for (const item of items) {
      if (!item.picker_base_url) {
        results.push(item);
        continue;
      }

      try {
        const safeId = (item.source_id || 'photo').replace(/[^a-zA-Z0-9_-]/g, '_');
        const ext = this._parseFileExtension(item);
        const destFile = new File(CACHE_DIR, `${safeId}${ext}`);

        if (destFile.exists && destFile.size > 1024) {
          results.push({ ...item, local_path: destFile.uri });
          continue;
        }

        console.log(`Downloading: ${item.title} (${item.picker_base_url.substring(0, 80)}…)`);

        const downloaded = await File.downloadFileAsync(
          item.picker_base_url,
          destFile,
          { headers: { Authorization: `Bearer ${token}` }, idempotent: true }
        );

        console.log(`  → uri=${downloaded.uri}, size=${downloaded.size}`);

        if (downloaded.exists && downloaded.size > 1024) {
          results.push({ ...item, local_path: downloaded.uri });
        } else if (downloaded.exists && downloaded.size > 0) {
          try {
            const peek = await downloaded.text();
            if (peek.startsWith('<') || peek.startsWith('{')) {
              logError('Download Picker Photo',
                `Got error page for ${item.title}: ${peek.substring(0, 150)}`);
              downloaded.delete();
              results.push(item);
            } else {
              results.push({ ...item, local_path: downloaded.uri });
            }
          } catch (_) {
            results.push({ ...item, local_path: downloaded.uri });
          }
        } else {
          logError('Download Picker Photo', `Empty file for ${item.title}`);
          if (downloaded.exists) downloaded.delete();
          results.push(item);
        }
      } catch (err) {
        logError('Download Picker Photo', err);
        results.push(item);
      }
    }

    return results;
  }

  async pickPhotos() {
    try {
      console.log('Creating Google Photos Picker session…');
      const session = await this._createPickerSession();

      if (session?.error) {
        return this._buildPickerError(session.error.code, session.error.message);
      }
      if (!session?.id || !session?.pickerUri) {
        return this._buildPickerError(0, 'Failed to create Picker session');
      }

      console.log('Picker session created:', session.id);
      console.log('Opening picker for user selection…');
      console.log('Platform:', Platform.OS);
      console.log('Picker URI:', session.pickerUri.substring(0, 100) + '...');

      let browserOpened = false;
      try {
        const result = await WebBrowser.openBrowserAsync(session.pickerUri, {
          dismissButtonStyle: 'done',
          presentationStyle: 'pageSheet',
        });
        browserOpened = true;
        console.log('WebBrowser closed with result:', result?.type);
      } catch (webBrowserErr) {
        console.warn('WebBrowser failed:', webBrowserErr.message);
        if (Platform.OS === 'android') {
          console.log('Attempting fallback with Linking.openURL...');
          try {
            const canOpen = await Linking.canOpenURL(session.pickerUri);
            console.log('Can open URL:', canOpen);
            if (canOpen) {
              await Linking.openURL(session.pickerUri);
              browserOpened = true;
            } else {
              console.warn('System cannot open picker URL');
            }
          } catch (linkErr) {
            console.warn('Linking.openURL failed:', linkErr.message);
          }
        }
      }

      if (!browserOpened) {
        return this._buildPickerError(0, 'Failed to open browser/picker. Please check your internet connection and try again.');
      }

      console.log('Browser closed — polling for selected photos…');

      const ready = await this._waitForSession(session.id);
      if (!ready) {
        return this._buildPickerError(0, 'No photos were selected or the picker was dismissed', session.id);
      }

      const result = await this._fetchPickerMediaItems(session.id, 100, null);
      let mediaItems = this._normalisePickerItems(result.mediaItems);

      console.log(`Picker returned ${mediaItems.length} selected items, downloading…`);
      mediaItems = await this.downloadPickerPhotos(mediaItems);
      console.log(`Downloaded ${mediaItems.filter((m) => m.local_path).length} photos to cache`);

      return {
        mediaItems,
        nextPageToken: result.nextPageToken || null,
        sessionId: session.id,
      };
    } catch (error) {
      logError('Pick Photos', error);
      return EMPTY_PICK_RESULT;
    }
  }

  async getMorePhotos(pageSize = 100, pageToken, sessionId) {
    try {
      if (!sessionId || !pageToken) {
        return { mediaItems: [], nextPageToken: null, sessionId };
      }

      const result = await this._fetchPickerMediaItems(sessionId, pageSize, pageToken);
      let mediaItems = this._normalisePickerItems(result.mediaItems);
      mediaItems = await this.downloadPickerPhotos(mediaItems);

      return {
        mediaItems,
        nextPageToken: result.nextPageToken || null,
        sessionId,
      };
    } catch (error) {
      logError('Get More Photos', error);
      return { mediaItems: [], nextPageToken: null, sessionId };
    }
  }
}

export default GoogleAUTH;
