import * as SQLite from 'expo-sqlite';
import Fuse from 'fuse.js';
import CredentialEncryption from './CredentialEncryption';
import MediaMetadataService from './MediaMetadataService';
import { logError } from './ErrorHandler';

let db = null;
let initPromise = null;
let writeQueue = Promise.resolve();
const MEDIA_INSERT_SQL = `INSERT INTO media (user_id, source_service, source_id, title, description, local_path, remote_path, media_type, created_date, metadata_json, search_text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
const EMPTY_PAGE = { mediaItems: [], endCursor: null, hasNextPage: false };
const MEDIA_FUZZY_OPTIONS = {
  includeScore: true,
  shouldSort: true,
  ignoreLocation: true,
  threshold: 0.34,
  minMatchCharLength: 2,
  keys: [
    { name: 'title', weight: 0.45 },
    { name: '__fuzzyText', weight: 0.55 },
  ],
};

const hasValue = (value) => value || value === 0;
const withDecryptedAccount = (row) => ({ ...row, account_data: CredentialEncryption.decrypt(row.account_data) });
const toNullable = (value) => value || null;
const normalizeMetaString = (itemOrParams) => {
  if (!itemOrParams) return null;
  if (itemOrParams.metadata && typeof itemOrParams.metadata === 'object') {
    return JSON.stringify(itemOrParams.metadata);
  }
  if (itemOrParams.metadata_json != null && typeof itemOrParams.metadata_json === 'object') {
    return JSON.stringify(itemOrParams.metadata_json);
  }
  return toNullable(itemOrParams.metadata_json);
};
const parseJsonSafe = (value, fallback = {}) => {
  if (!value || typeof value !== 'string') return { ...fallback };
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : { ...fallback };
  } catch {
    return { ...fallback };
  }
};
const createdDateMs = (row) => {
  const t = Date.parse(row?.created_date || '');
  return Number.isNaN(t) ? 0 : t;
};
const enrichRowForFuzzySearch = (row) => ({
  ...row,
  __fuzzyText: [
    row.title,
    row.description,
    row.search_text,
    row.metadata_json,
    row.source_service,
    row.source_id,
    row.remote_path,
    row.local_path,
  ]
    .filter((part) => part != null && String(part).length > 0)
    .join(' ')
    .toLowerCase(),
});
const runFuzzyMediaSearch = (rows, query) => {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const searchableRows = rows.map(enrichRowForFuzzySearch);
  const fuse = new Fuse(searchableRows, MEDIA_FUZZY_OPTIONS);
  return fuse
    .search(query)
    .sort((a, b) => {
      const scoreDelta = (a.score ?? 1) - (b.score ?? 1);
      if (Math.abs(scoreDelta) > 0.0001) return scoreDelta;
      return createdDateMs(b.item) - createdDateMs(a.item);
    })
    .map(({ item }) => {
      const { __fuzzyText, ...clean } = item;
      return clean;
    });
};
const enqueueDbWrite = async (operation) => {
  const run = async () => operation();
  const next = writeQueue.then(run, run);
  writeQueue = next.catch(() => {});
  return next;
};
const buildMediaInsertParams = (itemOrParams) => {
  const metaStr = normalizeMetaString(itemOrParams);
  const searchText =
    itemOrParams.search_text ||
    MediaMetadataService.buildSearchText(
      {
        title: itemOrParams.title,
        description: itemOrParams.description,
        source_service: itemOrParams.sourceService || itemOrParams.source_service,
        local_path: itemOrParams.localPath || itemOrParams.local_path,
        remote_path: itemOrParams.remotePath || itemOrParams.remote_path,
      },
      metaStr
    );
  return [
    itemOrParams.userId,
    itemOrParams.sourceService || itemOrParams.source_service,
    toNullable(itemOrParams.sourceId || itemOrParams.source_id),
    toNullable(itemOrParams.title),
    toNullable(itemOrParams.description),
    toNullable(itemOrParams.localPath || itemOrParams.local_path),
    toNullable(itemOrParams.remotePath || itemOrParams.remote_path),
    toNullable(itemOrParams.mediaType || itemOrParams.media_type),
    toNullable(itemOrParams.createdDate || itemOrParams.created_date),
    metaStr,
    searchText,
  ];
};

const DatabaseService = {
  initDatabase: async () => {
    if (initPromise) return initPromise;

    initPromise = (async () => {
      try {
        if (db) return true;

        if (typeof SQLite.openDatabaseAsync !== 'function') {
          logError('DB Init', 'SQLite openDatabaseAsync API not available');
          return false;
        }

        db = await SQLite.openDatabaseAsync('PhotosApp.db');
        if (!db) {
          logError('DB Init', 'SQLite openDatabaseAsync returned null');
          return false;
        }

        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );
          CREATE TABLE IF NOT EXISTS linked_accounts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            service_type TEXT NOT NULL,
            account_data TEXT NOT NULL,
            is_enabled INTEGER DEFAULT 1,
            is_default INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
          );
          CREATE TABLE IF NOT EXISTS media (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            source_service TEXT NOT NULL,
            source_id TEXT,
            title TEXT,
            description TEXT,
            local_path TEXT,
            remote_path TEXT,
            media_type TEXT,
            created_date DATETIME,
            synced INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
          );
        `);

        try { await db.execAsync("ALTER TABLE users ADD COLUMN auto_backup_services TEXT DEFAULT '[]'"); } catch (_) {}
        try { await db.execAsync("ALTER TABLE users ADD COLUMN theme_preference TEXT DEFAULT 'light'"); } catch (_) {}
        try { await db.execAsync('ALTER TABLE media ADD COLUMN metadata_json TEXT'); } catch (_) {}
        try { await db.execAsync('ALTER TABLE media ADD COLUMN search_text TEXT'); } catch (_) {}

        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS user_albums (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
          );
          CREATE TABLE IF NOT EXISTS album_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            album_id INTEGER NOT NULL,
            media_fingerprint TEXT NOT NULL,
            source_service TEXT,
            title_snapshot TEXT,
            local_path TEXT,
            remote_path TEXT,
            metadata_json TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(album_id) REFERENCES user_albums(id) ON DELETE CASCADE,
            UNIQUE(album_id, media_fingerprint)
          );
        `);

        console.log('Database initialized successfully');
        return true;
      } catch (error) {
        logError('DB Init', error);
        db = null;
        initPromise = null;
        return false;
      }
    })();

    return initPromise;
  },

  ensureDb: async () => {
    await DatabaseService.initDatabase();
    if (!db) {
      logError('DB', 'Database not initialized');
      return false;
    }
    return true;
  },

  runMediaInsert: async (params) => {
    const result = await db.runAsync(MEDIA_INSERT_SQL, buildMediaInsertParams(params));
    return result.lastInsertRowId;
  },

  createUser: async (username, email, password) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      const hashedPassword = await CredentialEncryption.hashPassword(password);
      const result = await db.runAsync(
        'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
        [username, email, hashedPassword]
      );
      return result.lastInsertRowId;
    } catch (error) {
      logError('Create User', error);
      return null;
    }
  },

  loginUser: async (identifier, password) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      const row = await db.getFirstAsync(
        'SELECT * FROM users WHERE username = ? OR email = ?',
        [identifier, identifier]
      );
      if (!row) return null;
      const valid = await CredentialEncryption.verifyPassword(password, row.password);
      return valid ? row : null;
    } catch (error) {
      logError('Login User', error);
      return null;
    }
  },

  userExists: async (username, email) => {
    try {
      if (!(await DatabaseService.ensureDb())) return false;
      const row = await db.getFirstAsync(
        'SELECT id FROM users WHERE username = ? OR email = ?',
        [username, email]
      );
      return !!row;
    } catch (error) {
      logError('User Exists', error);
      return false;
    }
  },

  getUserById: async (userId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      if (!hasValue(userId)) {
        logError('Get User', 'User ID is required');
        return null;
      }
      return (await db.getFirstAsync('SELECT * FROM users WHERE id = ?', [userId])) || null;
    } catch (error) {
      logError('Get User', error);
      return null;
    }
  },

  linkAccount: async (userId, serviceType, accountData, isDefault = false) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      if (!userId || !serviceType || !accountData || typeof accountData !== 'object') {
        logError('Link Account', 'userId, serviceType, and accountData object are required');
        return null;
      }

      const encryptedData = CredentialEncryption.encrypt(accountData);
      if (!encryptedData) {
        logError('Link Account', 'Encryption returned empty data');
        return null;
      }

      await db.runAsync(
        'DELETE FROM linked_accounts WHERE user_id = ? AND service_type = ?',
        [userId, serviceType]
      );
      const result = await db.runAsync(
        'INSERT INTO linked_accounts (user_id, service_type, account_data, is_default) VALUES (?, ?, ?, ?)',
        [userId, serviceType, encryptedData, isDefault ? 1 : 0]
      );
      return result.lastInsertRowId;
    } catch (error) {
      logError('Link Account', error);
      return null;
    }
  },

  getLinkedAccounts: async (userId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      if (!hasValue(userId)) {
        logError('Get Linked Accounts', 'User ID is required');
        return [];
      }
      const rows = await db.getAllAsync(
        'SELECT * FROM linked_accounts WHERE user_id = ? AND is_enabled = 1',
        [userId]
      );
      return rows.map(withDecryptedAccount);
    } catch (error) {
      logError('Get Linked Accounts', error);
      return [];
    }
  },

  getLinkedAccountByService: async (userId, serviceType) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      const row = await db.getFirstAsync(
        'SELECT * FROM linked_accounts WHERE user_id = ? AND service_type = ? AND is_enabled = 1',
        [userId, serviceType]
      );
      if (!row) return null;
      return withDecryptedAccount(row);
    } catch (error) {
      logError('Get Linked Account By Service', error);
      return null;
    }
  },

  setDefaultService: async (userId, accountId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return;
      await db.runAsync('UPDATE linked_accounts SET is_default = 0 WHERE user_id = ?', [userId]);
      await db.runAsync('UPDATE linked_accounts SET is_default = 1 WHERE id = ? AND user_id = ?', [accountId, userId]);
    } catch (error) {
      logError('Set Default Service', error);
    }
  },

  getDefaultService: async (userId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      const row = await db.getFirstAsync(
        'SELECT * FROM linked_accounts WHERE user_id = ? AND is_default = 1',
        [userId]
      );
      if (!row) return null;
      return withDecryptedAccount(row);
    } catch (error) {
      logError('Get Default Service', error);
      return null;
    }
  },

  toggleAccountEnabled: async (accountId, enabled) => {
    try {
      if (!(await DatabaseService.ensureDb())) return;
      await db.runAsync(
        'UPDATE linked_accounts SET is_enabled = ? WHERE id = ?',
        [enabled ? 1 : 0, accountId]
      );
    } catch (error) {
      logError('Toggle Account', error);
    }
  },

  removeLinkedAccount: async (accountId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return;
      await db.runAsync('DELETE FROM linked_accounts WHERE id = ?', [accountId]);
    } catch (error) {
      logError('Remove Account', error);
    }
  },

  getAllLinkedAccounts: async (userId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      const rows = await db.getAllAsync(
        'SELECT * FROM linked_accounts WHERE user_id = ?',
        [userId]
      );
      return rows.map(withDecryptedAccount);
    } catch (error) {
      logError('Get All Linked Accounts', error);
      return [];
    }
  },

  addMedia: async (userId, sourceService, sourceId, title, description, localPath, remotePath, mediaType, createdDate) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      if (!userId || !sourceService) {
        logError('Add Media', 'userId and sourceService are required');
        return null;
      }
      return await DatabaseService.runMediaInsert({
        userId,
        sourceService,
        sourceId,
        title,
        description,
        localPath,
        remotePath,
        mediaType,
        createdDate,
      });
    } catch (error) {
      logError('Add Media', error);
      return null;
    }
  },

  saveMediaItem: async (userId, item) => {
    return enqueueDbWrite(async () => {
      try {
        if (!(await DatabaseService.ensureDb())) return null;
        if (!userId || !item?.source_service)
          return null;

        const incomingMeta = normalizeMetaString(item);
        const mergedFromIncoming = incomingMeta
          ? MediaMetadataService.mergeMetadataJson('{}', incomingMeta)
          : null;

        if (item.source_id && item.source_service) {
          const existing = await db.getFirstAsync(
            'SELECT * FROM media WHERE user_id = ? AND source_service = ? AND source_id = ?',
            [userId, item.source_service, item.source_id]
          );
          if (existing) {
            const existingMetaObj = parseJsonSafe(existing.metadata_json);
            const keepManualTitle = existingMetaObj.renameLocked === true;
            const mergedMeta = incomingMeta
              ? MediaMetadataService.mergeMetadataJson(existing.metadata_json, incomingMeta)
              : existing.metadata_json;
            const effectiveTitle = keepManualTitle ? existing.title : (item.title || existing.title);
            const searchText = MediaMetadataService.buildSearchText(
              { ...existing, ...item, title: effectiveTitle },
              mergedMeta
            );
            const rowForCapture = {
              ...existing,
              ...item,
              title: effectiveTitle,
              metadata_json: mergedMeta,
              creationTime: item.creationTime ?? existing.creationTime,
              modifyTime: item.modifyTime ?? existing.modifyTime,
            };
            const createdForDb =
              MediaMetadataService.resolveCreatedDateIsoForStorage(rowForCapture)
              ?? toNullable(item.created_date)
              ?? toNullable(existing.created_date);
            await db.runAsync(
              `UPDATE media SET metadata_json = ?, search_text = ?,
               local_path = COALESCE(?, local_path), remote_path = COALESCE(?, remote_path),
               title = COALESCE(?, title), created_date = ?
               WHERE id = ?`,
              [
                mergedMeta,
                searchText,
                toNullable(item.local_path),
                toNullable(item.remote_path),
                keepManualTitle ? toNullable(existing.title) : toNullable(item.title),
                createdForDb,
                existing.id,
              ]
            );
            return existing.id;
          }
        }

        const insertRow = { ...item, userId, metadata_json: mergedFromIncoming };
        const resolvedInsert = MediaMetadataService.resolveCreatedDateIsoForStorage(insertRow);
        if (resolvedInsert) insertRow.created_date = resolvedInsert;
        return await DatabaseService.runMediaInsert(insertRow);
      } catch (error) {
        logError('Save Media Item', error);
        return null;
      }
    });
  },

  getMediaByUser: async (userId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      if (!hasValue(userId)) {
        logError('Get Media', 'User ID is required');
        return [];
      }
      return await db.getAllAsync(
        'SELECT * FROM media WHERE user_id = ? ORDER BY datetime(created_date) DESC',
        [userId]
      );
    } catch (error) {
      logError('Get Media', error);
      return [];
    }
  },

  getMediaByService: async (userId, serviceType) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      return await db.getAllAsync(
        'SELECT * FROM media WHERE user_id = ? AND source_service = ? ORDER BY created_date DESC',
        [userId, serviceType]
      );
    } catch (error) {
      logError('Get Media By Service', error);
      return [];
    }
  },

  renameMediaTitle: async (userId, item, newTitle) => {
    try {
      if (!(await DatabaseService.ensureDb())) return false;
      const trimmed = (newTitle || '').trim();
      if (!userId || !item || !trimmed) return false;

      let row = null;
      if (item.source_id) {
        row = await db.getFirstAsync(
          'SELECT * FROM media WHERE user_id = ? AND source_service = ? AND source_id = ?',
          [userId, item.source_service, item.source_id]
        );
      }
      if (!row && hasValue(item.id)) {
        row = await db.getFirstAsync(
          'SELECT * FROM media WHERE id = ? AND user_id = ?',
          [item.id, userId]
        );
      }
      if (!row) return false;

      const currentMeta = parseJsonSafe(row.metadata_json);
      const metadata_json = JSON.stringify({
        ...currentMeta,
        renameLocked: true,
        originalTitle: currentMeta.originalTitle || row.title || item.title || null,
      });
      const search_text = MediaMetadataService.buildSearchText(
        { ...row, title: trimmed },
        metadata_json
      );

      await db.runAsync(
        'UPDATE media SET title = ?, metadata_json = ?, search_text = ? WHERE id = ?',
        [trimmed, metadata_json, search_text, row.id]
      );
      if (item.source_service && item.source_id) {
        await db.runAsync(
          `UPDATE album_entries
           SET title_snapshot = ?
           WHERE source_service = ? AND media_fingerprint LIKE ?`,
          [trimmed, item.source_service, `${item.source_service}:${item.source_id}%`]
        );
      }
      return true;
    } catch (error) {
      logError('Rename Media Title', error);
      return false;
    }
  },

  searchMedia: async (userId, query) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      const q = (query || '').trim();
      if (!q) return [];
      const allRows = await db.getAllAsync('SELECT * FROM media WHERE user_id = ?', [userId]);
      return runFuzzyMediaSearch(allRows, q);
    } catch (error) {
      logError('Search Media', error);
      return [];
    }
  },

  createAlbum: async (userId, name) => {
    try {
      if (!(await DatabaseService.ensureDb())) return null;
      if (!userId || !name?.trim()) return null;
      const result = await db.runAsync(
        'INSERT INTO user_albums (user_id, name) VALUES (?, ?)',
        [userId, name.trim()]
      );
      return result.lastInsertRowId;
    } catch (error) {
      logError('Create Album', error);
      return null;
    }
  },

  getUserAlbums: async (userId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      return await db.getAllAsync(
        'SELECT * FROM user_albums WHERE user_id = ? ORDER BY datetime(created_at) DESC',
        [userId]
      );
    } catch (error) {
      logError('Get User Albums', error);
      return [];
    }
  },

  getAlbumEntryCount: async (albumId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return 0;
      const row = await db.getFirstAsync(
        'SELECT COUNT(*) as c FROM album_entries WHERE album_id = ?',
        [albumId]
      );
      return row?.c ?? 0;
    } catch (error) {
      logError('Album count', error);
      return 0;
    }
  },

  addMediaToAlbum: async (userId, albumId, item) => {
    try {
      if (!(await DatabaseService.ensureDb())) return false;
      const album = await db.getFirstAsync(
        'SELECT id FROM user_albums WHERE id = ? AND user_id = ?',
        [albumId, userId]
      );
      if (!album || !item) return false;
      const fp = MediaMetadataService.mediaFingerprint(item);
      const metaStr = normalizeMetaString(item) || '{}';
      await db.runAsync(
        `INSERT OR REPLACE INTO album_entries
        (album_id, media_fingerprint, source_service, title_snapshot, local_path, remote_path, metadata_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          albumId,
          fp,
          item.source_service || null,
          item.title || null,
          item.local_path || null,
          item.remote_path || null,
          metaStr,
        ]
      );
      return true;
    } catch (error) {
      logError('Add Media To Album', error);
      return false;
    }
  },

  getAlbumEntries: async (userId, albumId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      const album = await db.getFirstAsync(
        'SELECT id FROM user_albums WHERE id = ? AND user_id = ?',
        [albumId, userId]
      );
      if (!album) return [];
      return await db.getAllAsync(
        'SELECT * FROM album_entries WHERE album_id = ? ORDER BY datetime(created_at) DESC',
        [albumId]
      );
    } catch (error) {
      logError('Get Album Entries', error);
      return [];
    }
  },

  removeAlbum: async (userId, albumId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return;
      await db.runAsync(
        'DELETE FROM user_albums WHERE id = ? AND user_id = ?',
        [albumId, userId]
      );
    } catch (error) {
      logError('Remove Album', error);
    }
  },

  getAutoBackupServices: async (userId) => {
    try {
      if (!(await DatabaseService.ensureDb())) return [];
      const row = await db.getFirstAsync(
        'SELECT auto_backup_services FROM users WHERE id = ?',
        [userId]
      );
      if (!row?.auto_backup_services) return [];
      return JSON.parse(row.auto_backup_services);
    } catch (error) {
      logError('Get Auto Backup', error);
      return [];
    }
  },

  setAutoBackupServices: async (userId, services) => {
    try {
      if (!(await DatabaseService.ensureDb())) return;
      await db.runAsync(
        'UPDATE users SET auto_backup_services = ? WHERE id = ?',
        [JSON.stringify(services), userId]
      );
    } catch (error) {
      logError('Set Auto Backup', error);
    }
  },

  closeDatabase: async () => {
    try {
      if (db?.closeAsync) await db.closeAsync();
    } catch (error) {
      logError('Close DB', error);
    } finally {
      db = null;
      initPromise = null;
    }
  },
};

export default DatabaseService;

