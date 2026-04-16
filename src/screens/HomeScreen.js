import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet, View, Text, ActivityIndicator, ScrollView, RefreshControl, Alert, TouchableOpacity,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../services/ThemeContext';
import DatabaseService from '../services/DatabaseService';
import DeviceMediaService from '../services/DeviceMediaService';
import GoogleAUTH from '../AUTH/GoogleAUTH';
import NASAUTH from '../AUTH/NASAUTH';
import { File } from 'expo-file-system';
import CenteredState from '../components/CenteredState';
import MediaSortControls from '../components/MediaSortControls';
import ServiceGlyph from '../components/ServiceGlyph';
import TopBar from '../components/TopBar';
import PhotoGrid from '../components/PhotoGrid';
import MediaViewer from '../components/MediaViewer';
import SelectionToolbar from '../components/SelectionToolbar';
import AlbumPickerModal from '../components/AlbumPickerModal';
import MediaMetadataService from '../services/MediaMetadataService';
import { logError } from '../services/ErrorHandler';
import CameraIcon from '../../assets/icons/camera.svg';
import EmptyPhotoIcon from '../../assets/icons/empty-photo.svg';

const SERVICE_NAMES = { DEVICE: 'On Device', GOOGLE_PHOTOS: 'Google Photos', ICLOUD_PHOTOS: 'iCloud', NAS: 'NAS' };

/** Keeps device library timestamps and aligns `created_date` with resolved capture time after merges. */
const mergeCaptureFields = (target, donor) => {
  if (donor.source_service === 'DEVICE' && donor.creationTime != null) {
    target.creationTime = donor.creationTime ?? target.creationTime;
  }
  if (target.creationTime == null && donor.creationTime != null) {
    target.creationTime = donor.creationTime;
  }
  if (donor.modifyTime != null) target.modifyTime = donor.modifyTime ?? target.modifyTime;
  const iso = MediaMetadataService.resolveCreatedDateIsoForStorage(target);
  if (iso) target.created_date = iso;
};

const mergeMediaAcrossServices = (items) => {
  const byFilename = new Map();
  const noFilename = [];

  for (const item of items) {
    const key = item.title?.toLowerCase().trim();
    if (!key || key === 'untitled') {
      noFilename.push({ ...item, sources: [item.source_service] });
      continue;
    }

    if (byFilename.has(key)) {
      const existing = byFilename.get(key);
      if (!existing.sources.includes(item.source_service)) {
        existing.sources.push(item.source_service);
      }
      if (item.source_service === 'DEVICE' && item.local_path) {
        existing.local_path = item.local_path;
      }
      if (!existing.local_path && item.local_path) {
        existing.local_path = item.local_path;
      }
      existing.width = existing.width || item.width;
      existing.height = existing.height || item.height;
      if (item.metadata_json) {
        existing.metadata_json = MediaMetadataService.mergeMetadataJson(
          existing.metadata_json,
          item.metadata_json
        );
      }
      mergeCaptureFields(existing, item);
    } else {
      byFilename.set(key, { ...item, sources: [item.source_service] });
    }
  }
  const bySourceId = new Map();
  for (const item of [...byFilename.values(), ...noFilename]) {
    const key = item.source_id || item.id || item.local_path || Math.random().toString();
    if (bySourceId.has(key)) {
      const existing = bySourceId.get(key);
      for (const src of (item.sources || [])) {
        if (!existing.sources.includes(src)) existing.sources.push(src);
      }
      if (!existing.local_path && item.local_path) existing.local_path = item.local_path;
      existing.width = existing.width || item.width;
      existing.height = existing.height || item.height;
      if (item.metadata_json) {
        existing.metadata_json = MediaMetadataService.mergeMetadataJson(
          existing.metadata_json,
          item.metadata_json
        );
      }
      mergeCaptureFields(existing, item);
    } else {
      bySourceId.set(key, item);
    }
  }

  return Array.from(bySourceId.values()).map((row) => {
    mergeCaptureFields(row, row);
    return row;
  });
};

const buildSourceKey = (item) => `${item?.source_service || ''}:${item?.source_id || ''}`;

const applyPersistedTitleOverrides = (items, persistedRows) => {
  const bySource = new Map();
  for (const row of persistedRows || []) {
    if (row?.source_id && row?.source_service && row?.title) {
      bySource.set(buildSourceKey(row), row.title);
    }
  }
  return (items || []).map((item) => {
    const override = bySource.get(buildSourceKey(item));
    return override ? { ...item, title: override } : item;
  });
};

const preserveFileExtensionIfMissing = (oldName, nextName) => {
  const trimmed = (nextName || '').trim();
  if (!trimmed) return '';
  const oldExt = oldName && oldName.includes('.') ? oldName.slice(oldName.lastIndexOf('.')) : '';
  const hasNewExt = trimmed.includes('.');
  return !hasNewExt && oldExt ? `${trimmed}${oldExt}` : trimmed;
};

const buildGoogleAuth = (accountData = {}) => {
  const googleAuth = new GoogleAUTH();
  googleAuth.accessToken = accountData.accessToken || null;
  googleAuth.refreshToken = accountData.refreshToken || null;
  googleAuth.expiresAt = accountData.expiresAt || 0;
  return googleAuth;
};

const normalizeGoogleMedia = (items = []) =>
  items.map((item) => {
    if (!item.local_path) return item;
    try {
      const file = new File(item.local_path);
      if (!file.exists || file.size === 0) {
        return { ...item, local_path: null };
      }
      return item;
    } catch (_) {
      return { ...item, local_path: null };
    }
  });

const HomeScreen = ({ navigation, route }) => {
  const userId = route?.params?.userId;
  const { theme } = useTheme();
  const [currentUser, setCurrentUser] = useState(null);
  const [linkedAccounts, setLinkedAccounts] = useState([]);
  const [allMedia, setAllMedia] = useState([]);
  const [filteredMedia, setFilteredMedia] = useState([]);
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [deviceEndCursor, setDeviceEndCursor] = useState(null);
  const [deviceHasMore, setDeviceHasMore] = useState(false);
  const [googleNextPage, setGoogleNextPage] = useState(null);
  const [googleSessionId, setGoogleSessionId] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [sortMode, setSortMode] = useState('date_taken');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [albumModalVisible, setAlbumModalVisible] = useState(false);
  const [userAlbums, setUserAlbums] = useState([]);

  const selectedItems = useMemo(() => {
    if (!selectionMode || selectedKeys.size === 0) return [];
    return filteredMedia.filter((m) => selectedKeys.has(MediaMetadataService.mediaFingerprint(m)));
  }, [selectionMode, selectedKeys, filteredMedia]);

  const timelineSections = useMemo(() => {
    if (sortMode !== 'date_taken' || !filteredMedia.length) return null;
    return MediaMetadataService.groupMediaByDayForTimeline(filteredMedia, 3);
  }, [filteredMedia, sortMode]);

  useFocusEffect(
    useCallback(() => {
      if (userId) loadUserData();
    }, [userId])
  );

  useEffect(() => {
    if (currentUser) loadAllMedia();
  }, [currentUser, linkedAccounts]);

  useEffect(() => { filterMedia(); }, [selectedFilter, allMedia, sortMode]);

  const loadUserData = async () => {
    try {
      const user = await DatabaseService.getUserById(userId);
      setCurrentUser(user);
      const accounts = await DatabaseService.getLinkedAccounts(userId);
      setLinkedAccounts(accounts);
      const albums = await DatabaseService.getUserAlbums(userId);
      setUserAlbums(albums);
    } catch (err) {
      console.error('Error loading user data:', err);
    }
  };

  const loadAllMedia = async () => {
    if (!loading) setLoading(true);
    try {
      const newMedia = [];

      try {
        const deviceResult = await DeviceMediaService.getPhotos(100);
        if (deviceResult.mediaItems.length) {
          newMedia.push(...deviceResult.mediaItems);
          const chunk = deviceResult.mediaItems.slice(0, 50);
          void Promise.all(chunk.map((m) => DatabaseService.saveMediaItem(userId, m))).catch(() => {});
        }
        setDeviceEndCursor(deviceResult.endCursor);
        setDeviceHasMore(deviceResult.hasNextPage);
      } catch (err) {
        console.error('Device media fetch error:', err);
      }

      try {
        const googleMedia = await DatabaseService.getMediaByService(userId, 'GOOGLE_PHOTOS');
        if (googleMedia?.length) {
          newMedia.push(...normalizeGoogleMedia(googleMedia));
        }
      } catch (err) {
        console.error('DB Google media fetch error:', err);
      }

      const nasAccount = linkedAccounts.find((a) => a.service_type === 'NAS');
      if (nasAccount) {
        try {
          const nasAuth = new NASAUTH();
          const nasData = nasAccount.account_data;
          await nasAuth.authenticate(nasData.host, nasData.port, nasData.username, nasData.password, nasData.photoFolder);
          const nasPhotos = await nasAuth.getPhotos(nasData.photoFolder);
          if (nasPhotos?.mediaItems) newMedia.push(...nasPhotos.mediaItems);
          await nasAuth.revokeAccess();
        } catch (err) {
          console.error('NAS fetch error:', err);
        }
      }

      const iosAccount = linkedAccounts.find((a) => a.service_type === 'ICLOUD_PHOTOS');
      if (iosAccount) {
        console.log('iCloud: placeholder — would fetch photos here');
      }

      const persistedRows = await DatabaseService.getMediaByUser(userId);
      const merged = mergeMediaAcrossServices(applyPersistedTitleOverrides(newMedia, persistedRows));
      setAllMedia(merged);
    } catch (err) {
      console.error('Error loading media:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const refreshMedia = () => {
    setRefreshing(true);
    loadAllMedia();
  };

  const importGooglePhotos = async () => {
    const googleAccount = linkedAccounts.find((a) => a.service_type === 'GOOGLE_PHOTOS');
    if (!googleAccount) {
      console.warn('No Google account linked');
      Alert.alert('Error', 'No Google account linked. Please link your Google account in Settings.');
      return;
    }

    setImporting(true);
    try {
      const data = googleAccount.account_data || {};
      const googleAuth = buildGoogleAuth(data);

      let result = await googleAuth.pickPhotos();

      if (result?.error?.code === 401 || result?.error?.code === 403) {
        console.log('Stale or unauthorized token — re-authenticating…');
        await googleAuth.revokeAccess();
        const fresh = await googleAuth.authenticate();
        await DatabaseService.linkAccount(userId, 'GOOGLE_PHOTOS', {
          accessToken: fresh.accessToken,
          refreshToken: fresh.refreshToken || null,
          expiresAt: googleAuth.expiresAt,
          email: fresh.email || data.email || 'google-user',
        });
        result = await googleAuth.pickPhotos();
      }

      if (result?.error) {
        logError('Import Google Photos', result.error.message);
        Alert.alert(
          'Google Photos Picker Error',
          result.error.message || 'Failed to open Google Photos picker. Please try again.',
          [{ text: 'OK' }]
        );
      } else if (result?.mediaItems?.length) {
        await Promise.all(result.mediaItems.map((item) => DatabaseService.saveMediaItem(userId, item)));

        setGoogleNextPage(result.nextPageToken || null);
        setGoogleSessionId(result.sessionId || null);

        setAllMedia((prev) => mergeMediaAcrossServices([...prev, ...result.mediaItems]));

        console.log(`Imported ${result.mediaItems.length} photos from Google`);
        Alert.alert('Success', `Imported ${result.mediaItems.length} photos from Google Photos`);
      } else {
        console.log('No photos selected');
      }

      if (googleAuth.accessToken && googleAuth.accessToken !== data.accessToken) {
        await DatabaseService.linkAccount(userId, 'GOOGLE_PHOTOS', {
          accessToken: googleAuth.accessToken,
          refreshToken: googleAuth.refreshToken || data.refreshToken,
          expiresAt: googleAuth.expiresAt,
          email: data.email || 'google-user',
        });
      }
    } catch (err) {
      logError('Import Google Photos', err);
      Alert.alert(
        'Error',
        `Failed to import from Google Photos: ${err.message}`,
        [{ text: 'OK' }]
      );
    } finally {
      setImporting(false);
    }
  };

  const filterMedia = () => {
    let filtered = allMedia;
    if (selectedFilter !== 'all') {
      filtered = allMedia.filter((m) =>
        m.source_service === selectedFilter ||
        (m.sources && m.sources.includes(selectedFilter))
      );
    }
    setFilteredMedia(MediaMetadataService.sortMediaItems(filtered, sortMode));
  };

  const resolveNasMetadata = useCallback(
    async (item) => {
      const nasId = item.remote_path || item.source_id;
      if (!nasId || item.source_service !== 'NAS') return null;
      const acc = linkedAccounts.find((a) => a.service_type === 'NAS');
      if (!acc?.account_data) return null;
      const nas = new NASAUTH();
      const d = acc.account_data;
      try {
        await nas.authenticate(d.host, d.port, d.username, d.password, d.photoFolder);
        const raw = await nas.fetchFileMetadata(nasId);
        await nas.revokeAccess();
        if (!raw) return null;
        const enriched = MediaMetadataService.enrichNasItem(item, raw);
        return MediaMetadataService.parseMetadata(enriched.metadata_json);
      } catch (e) {
        console.warn('NAS metadata:', e?.message);
        try {
          await nas.revokeAccess();
        } catch {
          /* */
        }
        return null;
      }
    },
    [linkedAccounts]
  );

  const clearSelection = () => {
    setSelectionMode(false);
    setSelectedKeys(new Set());
  };

  const toggleSelect = (item) => {
    const k = MediaMetadataService.mediaFingerprint(item);
    setSelectedKeys((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  };

  const onLongPressItem = (item) => {
    setSelectionMode(true);
    setSelectedKeys((prev) => new Set(prev).add(MediaMetadataService.mediaFingerprint(item)));
  };

  const addSelectionToAlbum = async (albumId) => {
    const items = [...selectedItems];
    for (const m of items) {
      await DatabaseService.addMediaToAlbum(userId, albumId, m);
    }
    Alert.alert('Album', `Added ${items.length} item(s) to album`);
    clearSelection();
    setAlbumModalVisible(false);
    const albums = await DatabaseService.getUserAlbums(userId);
    setUserAlbums(albums);
  };

  const createAlbumAndAdd = async (name) => {
    const id = await DatabaseService.createAlbum(userId, name);
    if (!id) {
      Alert.alert('Error', 'Could not create album');
      return;
    }
    const items = [...selectedItems];
    for (const m of items) {
      await DatabaseService.addMediaToAlbum(userId, id, m);
    }
    Alert.alert('Album', `Added ${items.length} item(s) to “${name.trim()}”`);
    clearSelection();
    setAlbumModalVisible(false);
    const albums = await DatabaseService.getUserAlbums(userId);
    setUserAlbums(albums);
  };

  const loadMorePhotos = async () => {
    if (loadingMore) return;
    const canLoadDevice = deviceHasMore;
    const canLoadGoogle = !!googleNextPage && !!googleSessionId;
    if (!canLoadDevice && !canLoadGoogle) return;

    setLoadingMore(true);
    try {
      const moreMedia = [];

      if (canLoadDevice) {
        const result = await DeviceMediaService.getPhotos(100, deviceEndCursor);
        if (result.mediaItems.length) moreMedia.push(...result.mediaItems);
        setDeviceEndCursor(result.endCursor);
        setDeviceHasMore(result.hasNextPage);
      }

      if (canLoadGoogle) {
        const googleAccount = linkedAccounts.find((a) => a.service_type === 'GOOGLE_PHOTOS');
        if (googleAccount) {
          const data = googleAccount.account_data || {};
          const googleAuth = buildGoogleAuth(data);

          const photos = await googleAuth.getMorePhotos(100, googleNextPage, googleSessionId);
          if (photos?.mediaItems?.length) {
            moreMedia.push(...photos.mediaItems);
            await Promise.all(photos.mediaItems.map((item) => DatabaseService.saveMediaItem(userId, item)));
          }
          setGoogleNextPage(photos?.nextPageToken || null);
          if (photos?.sessionId) setGoogleSessionId(photos.sessionId);
        }
      }

      if (moreMedia.length) {
        setAllMedia((prev) => mergeMediaAcrossServices([...prev, ...moreMedia]));
      }
    } catch (err) {
      console.error('Error loading more photos:', err);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRenameMedia = useCallback(async (item, nextTitle) => {
    if (!item || !nextTitle?.trim()) return false;
    const titleForStore = preserveFileExtensionIfMissing(item.title, nextTitle);
    if (!titleForStore) return false;

    setRenaming(true);
    try {
      if (item.source_service === 'NAS') {
        const nasId = item.source_id || item.remote_path;
        const acc = linkedAccounts.find((a) => a.service_type === 'NAS');
        if (nasId && acc?.account_data) {
          const nas = new NASAUTH();
          const d = acc.account_data;
          await nas.authenticate(d.host, d.port, d.username, d.password, d.photoFolder);
          await nas.renameMedia(nasId, titleForStore);
          await nas.revokeAccess();
        }
      }

      let ok = await DatabaseService.renameMediaTitle(userId, item, titleForStore);
      if (!ok) {
        await DatabaseService.saveMediaItem(userId, { ...item, title: titleForStore });
        ok = await DatabaseService.renameMediaTitle(userId, item, titleForStore);
      }
      if (!ok) {
        Alert.alert('Rename failed', 'Could not persist the new title.');
        return false;
      }

      const sourceKey = buildSourceKey(item);
      setAllMedia((prev) => prev.map((m) => (buildSourceKey(m) === sourceKey ? { ...m, title: titleForStore } : m)));
      setSelectedMedia((prev) => (prev && buildSourceKey(prev) === sourceKey ? { ...prev, title: titleForStore } : prev));
      return true;
    } catch (err) {
      logError('Rename media', err);
      Alert.alert('Rename failed', err?.message || 'Unexpected error while renaming');
      return false;
    } finally {
      setRenaming(false);
    }
  }, [linkedAccounts, userId]);

  const getServiceName = (type) => SERVICE_NAMES[type] || type;

  const hasGoogleAccount = linkedAccounts.some((a) => a.service_type === 'GOOGLE_PHOTOS');

  if (loading && allMedia.length === 0) {
    return (
      <CenteredState loading title="Loading photos…" containerStyle={{ backgroundColor: theme.background }} />
    );
  }

  const sourceFilters = [
    { key: 'DEVICE', name: 'On Device' },
    ...linkedAccounts.map((acc) => ({
      key: acc.service_type,
      name: getServiceName(acc.service_type),
    })),
  ];

  const FilterChips = () => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow} style={styles.filterContainer}>
      <TouchableOpacity
        style={[styles.chip, { backgroundColor: selectedFilter === 'all' ? theme.chipActiveBg : theme.chipBg }]}
        onPress={() => setSelectedFilter('all')}
      >
        <Text style={[styles.chipText, selectedFilter === 'all' && { color: theme.primary, fontWeight: '600' }]}>All</Text>
      </TouchableOpacity>
      {sourceFilters.map((f) => (
        <TouchableOpacity
          key={f.key}
          style={[styles.chip, { backgroundColor: selectedFilter === f.key ? theme.chipActiveBg : theme.chipBg }]}
          onPress={() => setSelectedFilter(f.key)}
        >
          <ServiceGlyph serviceType={f.key} size={13} />
          <Text style={[styles.chipText, selectedFilter === f.key && { color: theme.primary, fontWeight: '600' }]}>
            {f.name}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <TopBar
        currentUser={currentUser}
        onSearchPress={() => navigation.navigate('Search', { userId })}
        onProfilePress={() => navigation.navigate('Settings', { userId })}
        onMenuPress={() => navigation.navigate('Settings', { userId })}
      />

      <MediaSortControls value={sortMode} onChange={setSortMode} />
      <FilterChips />

      <SelectionToolbar
        visible={selectionMode}
        selectedCount={selectedKeys.size}
        onAddToAlbum={() => setAlbumModalVisible(true)}
        onClear={clearSelection}
      />

      {hasGoogleAccount && (
        <TouchableOpacity
          style={[styles.importButton, { backgroundColor: theme.primary }]}
          onPress={importGooglePhotos}
          disabled={importing}
          activeOpacity={0.7}
        >
          {importing ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <>
              <CameraIcon width={16} height={16} color="#FFFFFF" />
              <Text style={styles.importText}>Import from Google Photos</Text>
            </>
          )}
        </TouchableOpacity>
      )}

      {filteredMedia.length === 0 ? (
        <CenteredState
          icon={<EmptyPhotoIcon width={56} height={56} color="#9CA3AF" />}
          title="No Photos Yet"
          description={hasGoogleAccount
            ? 'Tap "Import from Google Photos" above to select cloud photos, or grant media library permission to see on-device photos.'
            : 'Grant media library permission or take some photos to get started'}
          actionLabel="Refresh"
          onAction={refreshMedia}
          containerStyle={{ backgroundColor: theme.background }}
        />
      ) : (
        <PhotoGrid
          data={sortMode === 'date_taken' ? [] : filteredMedia}
          timelineSections={timelineSections}
          onItemPress={(item) => { setSelectedMedia(item); setViewerVisible(true); }}
          onLongPressItem={onLongPressItem}
          onToggleSelect={toggleSelect}
          selectionMode={selectionMode}
          selectedKeys={selectedKeys}
          onEndReached={loadMorePhotos}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refreshMedia} />
          }
          ListFooterComponent={loadingMore ? (
            <View style={{ padding: 16, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : null}
        />
      )}

      <AlbumPickerModal
        visible={albumModalVisible}
        onClose={() => setAlbumModalVisible(false)}
        albums={userAlbums}
        onPickAlbum={(albumId) => addSelectionToAlbum(albumId)}
        onCreateAlbum={createAlbumAndAdd}
      />

      <MediaViewer
        visible={viewerVisible}
        media={selectedMedia}
        allMedia={filteredMedia}
        onClose={() => setViewerVisible(false)}
        resolveNasMetadata={resolveNasMetadata}
        onRenameMedia={handleRenameMedia}
        renaming={renaming}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterContainer: { maxHeight: 40 },
  filterRow: { paddingHorizontal: 12, paddingVertical: 6, gap: 6, alignItems: 'center' },
  chip: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 16, gap: 4, height: 28,
  },
  chipText: { fontSize: 12, fontWeight: '500', color: '#3c4043' },
  importButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginHorizontal: 12, marginVertical: 6, paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 12, gap: 8, minHeight: 42,
  },
  importText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});

export default HomeScreen;

