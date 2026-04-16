import * as MediaLibrary from 'expo-media-library';

export const mediaFingerprint = (item) => {
  const svc = item.source_service || item.sourceService || 'UNKNOWN';
  const sid = item.source_id || item.sourceId;
  if (sid) return `${svc}:${sid}`;
  const lp = item.local_path || item.localPath;
  if (lp) return `${svc}:${lp}`;
  const id = item.id != null ? String(item.id) : '';
  const title = item.title || '';
  return `${svc}:${id || title || 'item'}`;
};

const numDim = (v) => {
  if (v == null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
};

/**
 * Parses EXIF-style "YYYY:MM:DD HH:mm:ss", ISO strings, epoch seconds/ms, and Date.parse fallbacks.
 */
export const parseFlexibleDateToMs = (value) => {
  if (value == null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value > 1e10 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : ms;
  }
  const s = String(value).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    const ms = n > 1e12 ? n : n > 1e10 ? n : n * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : ms;
  }
  const exif = s.match(/^(\d{4}):(\d{2}):(\d{2})[\sT](\d{2}):(\d{2}):(\d{2})/);
  if (exif) {
    const iso = `${exif[1]}-${exif[2]}-${exif[3]}T${exif[4]}:${exif[5]}:${exif[6]}`;
    const t = Date.parse(iso);
    return Number.isNaN(t) ? null : t;
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
};

export const dateTakenMsToIso = (ms) => {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms).toISOString();
};

/** Single ISO string for DB `created_date` (capture time), never import clock unless no signal. */
export const resolveCreatedDateIsoForStorage = (item) => {
  const meta = parseMetadata(item);
  const chain = [
    meta.dateTaken,
    meta.DateTimeOriginal,
    meta.dateTimeDigitized,
    meta.CreateDate,
    meta.ModifyDate,
    item.creationTime,
    item.modifyTime,
    item.created_date,
  ];
  for (const v of chain) {
    const ms = parseFlexibleDateToMs(v);
    if (ms != null && ms > 0) return new Date(ms).toISOString();
  }
  return null;
};

export const parseMetadata = (itemOrJson) => {
  if (!itemOrJson) return {};
  if (typeof itemOrJson === 'object') {
    let m = {};
    if (itemOrJson.metadata_json && typeof itemOrJson.metadata_json === 'string') {
      try {
        m = JSON.parse(itemOrJson.metadata_json);
      } catch {
        m = {};
      }
    } else if (itemOrJson.metadata && typeof itemOrJson.metadata === 'object') {
      m = { ...itemOrJson.metadata };
    }
    const w = numDim(m.width) ?? numDim(itemOrJson.width);
    const h = numDim(m.height) ?? numDim(itemOrJson.height);
    if (w) m.width = w;
    if (h) m.height = h;
    return m;
  }
  const raw = typeof itemOrJson === 'string' ? itemOrJson : null;
  if (!raw || typeof raw !== 'string') return {};
  try {
    const m = JSON.parse(raw);
    const w = numDim(m.width);
    const h = numDim(m.height);
    if (w) m.width = w;
    if (h) m.height = h;
    return m;
  } catch {
    return {};
  }
};

export const inferCaptureKind = (meta = {}, filename = '') => {
  const name = (filename || meta.filename || meta.title || '').toLowerCase();
  if (/screenshot|screen[_-]?shot|screencap|screen ?recording/i.test(name)) return 'screenshot';
  if (meta.isScreenshot) return 'screenshot';
  const make = `${meta.cameraMake || meta.make || ''}`.toLowerCase();
  const model = `${meta.cameraModel || meta.model || ''}`.toLowerCase();
  if (make || model) {
    if (/iphone|ipad|pixel|galaxy|nikon|canon|sony|olympus|fujifilm|dsc-|dsc/i.test(`${make} ${model}`)) {
      return 'camera';
    }
    return 'camera';
  }
  if (/^img_|^mvimg_|^dsc|^photo_\d|^p\d{6,}/i.test(name)) return 'camera';
  return 'unknown';
};

export const buildSearchText = (item, metadataJsonString) => {
  let meta = {};
  try {
    meta = metadataJsonString ? JSON.parse(metadataJsonString) : {};
  } catch {
    meta = {};
  }
  const parts = [
    item.title,
    item.description,
    item.source_service,
    meta.cameraMake,
    meta.cameraModel,
    meta.make,
    meta.model,
    meta.captureKind,
    meta.mimeType,
    meta.dateTaken,
    item.remote_path,
    item.local_path,
  ];
  return parts.filter((p) => p != null && String(p).length > 0).join(' ').toLowerCase();
};

export const mergeMetadataJson = (existingJson, incomingJson) => {
  let a = {};
  let b = {};
  try {
    if (existingJson) a = JSON.parse(existingJson);
  } catch {
    a = {};
  }
  try {
    if (incomingJson) b = typeof incomingJson === 'string' ? JSON.parse(incomingJson) : incomingJson;
  } catch {
    b = {};
  }
  return JSON.stringify({ ...a, ...b });
};


export const getDateTakenMs = (item) => {
  if (!item) return 0;
  const meta = parseMetadata(item);
  const chain = [
    meta.dateTaken,
    meta.DateTimeOriginal,
    meta.CreateDate,
    meta.ModifyDate,
    meta.dateTimeDigitized,
    item.creationTime,
    item.modifyTime,
    item.created_date,
  ];
  for (const v of chain) {
    const ms = parseFlexibleDateToMs(v);
    if (ms != null && ms > 0) return ms;
  }
  return 0;
};

export const getDateAddedMs = (item) => {
  const raw = item.created_at || item.indexed_at;
  const ms = parseFlexibleDateToMs(raw);
  if (ms != null && ms > 0) return ms;
  return getDateTakenMs(item);
};

export const sortMediaItems = (items, mode) => {
  const copy = [...items];
  if (mode === 'name') {
    copy.sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }));
    return copy;
  }
  if (mode === 'date_added') {
    copy.sort((a, b) => getDateAddedMs(b) - getDateAddedMs(a));
    return copy;
  }
  copy.sort((a, b) => getDateTakenMs(b) - getDateTakenMs(a));
  return copy;
};

const mapBasicAsset = (asset) => ({
  source_service: 'DEVICE',
  source_id: asset.id,
  title: asset.filename || 'Untitled',
  description: '',
  local_path: asset.uri,
  remote_path: '',
  media_type: asset.mediaType === 'video' ? 'video' : 'photo',
  created_date: (() => {
    const ms = parseFlexibleDateToMs(asset.creationTime);
    return ms != null && ms > 0 ? new Date(ms).toISOString() : null;
  })(),
  width: asset.width,
  height: asset.height,
  duration: asset.duration || 0,
});

export const deviceAssetToMediaItem = async (asset) => {
  const base = mapBasicAsset(asset);
  let exif = {};
  try {
    const info = await MediaLibrary.getAssetInfoAsync(asset);
    if (info?.exif && typeof info.exif === 'object') exif = info.exif;
    if (info?.width) base.width = info.width;
    if (info?.height) base.height = info.height;
  } catch {
    /* optional enrichment */
  }

  const meta = {
    width: numDim(exif.ImageWidth) || numDim(exif.PixelXDimension) || numDim(base.width),
    height: numDim(exif.ImageHeight) || numDim(exif.PixelYDimension) || numDim(base.height),
    cameraMake: exif.Make || exif.LensMake,
    cameraModel: exif.Model || exif.LensModel,
    orientation: exif.Orientation,
    mimeType: exif.MIMEType || (base.media_type === 'video' ? 'video/mp4' : 'image/jpeg'),
  };

  const takenMs = parseFlexibleDateToMs(asset.creationTime);
  if (takenMs != null && takenMs > 0) {
    meta.dateTaken = new Date(takenMs).toISOString();
  }

  meta.captureKind = inferCaptureKind({ ...meta, filename: asset.filename, title: base.title });
  const metadata_json = JSON.stringify(meta);
  return {
    ...base,
    creationTime: asset.creationTime,
    created_date: meta.dateTaken || base.created_date,
    metadata_json,
    search_text: buildSearchText({ ...base, metadata_json }, metadata_json),
  };
};

export const enrichGooglePickerItem = (item) => {
  const meta = parseMetadata(item.metadata_json || '{}');
  const width = numDim(item.width) ?? numDim(meta.width);
  const height = numDim(item.height) ?? numDim(meta.height);
  const takenMs = parseFlexibleDateToMs(item.created_date) ?? parseFlexibleDateToMs(meta.dateTaken);
  const dateTakenIso = takenMs != null && takenMs > 0 ? new Date(takenMs).toISOString() : meta.dateTaken;
  const merged = {
    ...meta,
    width,
    height,
    mimeType: item.mime_type || meta.mimeType,
    dateTaken: dateTakenIso,
    captureKind: inferCaptureKind({ ...meta, filename: item.title, title: item.title }),
  };
  const metadata_json = JSON.stringify(merged);
  const createdIso = dateTakenIso || item.created_date;
  return {
    ...item,
    created_date: createdIso,
    metadata_json,
    search_text: buildSearchText({ ...item, metadata_json }, metadata_json),
  };
};

export const enrichNasItem = (item, serverMeta = {}) => {
  const fromServerMs = parseFlexibleDateToMs(serverMeta.DateTimeOriginal)
    ?? parseFlexibleDateToMs(serverMeta.dateTaken)
    ?? parseFlexibleDateToMs(serverMeta.CreateDate);
  const dateTakenIso = fromServerMs != null && fromServerMs > 0
    ? new Date(fromServerMs).toISOString()
    : (parseMetadata(item.metadata_json).dateTaken || item.created_date);
  const meta = {
    ...parseMetadata(item.metadata_json),
    width: numDim(serverMeta.width) ?? numDim(serverMeta.ExifImageWidth) ?? numDim(item.width),
    height: numDim(serverMeta.height) ?? numDim(serverMeta.ExifImageHeight) ?? numDim(item.height),
    cameraMake: serverMeta.Make || serverMeta.make,
    cameraModel: serverMeta.Model || serverMeta.model,
    dateTaken: dateTakenIso,
    fileSize: serverMeta.fileSize ?? item.size,
    mimeType: serverMeta.MIMEType || serverMeta.mimeType,
  };
  if (!meta.captureKind) {
    meta.captureKind = inferCaptureKind({ ...meta, filename: item.title });
  }
  const metadata_json = JSON.stringify(meta);
  const createdIso = parseFlexibleDateToMs(dateTakenIso) ? dateTakenIso : item.created_date;
  return {
    ...item,
    created_date: createdIso,
    metadata_json,
    search_text: buildSearchText({ ...item, metadata_json }, metadata_json),
  };
};

export const chunkIntoRows = (items, columns = 3) => {
  const rows = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }
  return rows;
};

const localDateKeyFromMs = (ms) => {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const humanDaySectionTitle = (dateKey) => {
  const d = new Date(`${dateKey}T12:00:00`);
  const now = new Date();
  const todayKey = localDateKeyFromMs(now.getTime());
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  const yestKey = localDateKeyFromMs(y.getTime());
  const longFmt = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  if (dateKey === todayKey) return `Today · ${longFmt}`;
  if (dateKey === yestKey) return `Yesterday · ${longFmt}`;
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
};

const UNKNOWN_DAY = '_unknown';

/** Google Photos–style sections: newest calendar day first; each section’s rows are `columns`-wide grid strips. */
export const groupMediaByDayForTimeline = (items, columns = 3) => {
  const sorted = sortMediaItems([...items], 'date_taken');
  const byDay = new Map();
  for (const item of sorted) {
    const ms = getDateTakenMs(item);
    const key = ms > 0 ? localDateKeyFromMs(ms) : UNKNOWN_DAY;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(item);
  }
  const datedKeys = [...byDay.keys()].filter((k) => k !== UNKNOWN_DAY).sort((a, b) => b.localeCompare(a));
  const keys = byDay.has(UNKNOWN_DAY) ? [...datedKeys, UNKNOWN_DAY] : datedKeys;
  return keys.map((dateKey) => {
    const rows = chunkIntoRows(byDay.get(dateKey), columns);
    const data = rows.map((row, ri) => ({
      row,
      rowKey: `${dateKey}-${ri}-${row.map((c) => (c ? mediaFingerprint(c) : '·')).join('|')}`,
    }));
    return {
      dateKey,
      title: dateKey === UNKNOWN_DAY ? 'No capture date' : humanDaySectionTitle(dateKey),
      data,
    };
  });
};

/** For UI labels (drawer, etc.) */
export const formatDateTakenForDisplay = (item) => {
  const ms = getDateTakenMs(item);
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return '—';
  }
};

export const resolveAlbumEntriesToMediaItems = (entries, dbMedia) => {
  const byFp = new Map((dbMedia || []).map((m) => [mediaFingerprint(m), m]));
  return (entries || []).map((e) => {
    const hit = byFp.get(e.media_fingerprint);
    if (hit) return { ...hit };
    return {
      source_service: e.source_service || 'DEVICE',
      title: e.title_snapshot || 'Photo',
      local_path: e.local_path,
      remote_path: e.remote_path,
      metadata_json: e.metadata_json,
    };
  });
};

export default {
  mediaFingerprint,
  parseMetadata,
  inferCaptureKind,
  buildSearchText,
  mergeMetadataJson,
  parseFlexibleDateToMs,
  dateTakenMsToIso,
  resolveCreatedDateIsoForStorage,
  getDateTakenMs,
  getDateAddedMs,
  sortMediaItems,
  deviceAssetToMediaItem,
  enrichGooglePickerItem,
  enrichNasItem,
  resolveAlbumEntriesToMediaItems,
  chunkIntoRows,
  groupMediaByDayForTimeline,
  formatDateTakenForDisplay,
};
