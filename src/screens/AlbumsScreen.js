import React, { useState, useCallback } from 'react';
import {
  StyleSheet, View, Text, SectionList, FlatList, TouchableOpacity,
  Dimensions, Image, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../services/ThemeContext';
import DatabaseService from '../services/DatabaseService';
import MediaMetadataService from '../services/MediaMetadataService';
import CenteredState from '../components/CenteredState';
import MediaViewer from '../components/MediaViewer';
import ServiceGlyph from '../components/ServiceGlyph';
import CameraIcon from '../../assets/icons/camera.svg';
import EmptyPhotoIcon from '../../assets/icons/empty-photo.svg';
import FolderIcon from '../../assets/icons/folder.svg';
import FolderOpenIcon from '../../assets/icons/folder-open.svg';
import HiddenIcon from '../../assets/icons/hidden.svg';
import DuplicatesIcon from '../../assets/icons/duplicates.svg';
import TrashIcon from '../../assets/icons/trash.svg';
import EmptyMailIcon from '../../assets/icons/empty-mail.svg';

const { width } = Dimensions.get('window');
const ALBUM_COLUMNS = 2;
const ALBUM_GAP = 12;
const albumSize = (width - ALBUM_GAP * (ALBUM_COLUMNS + 1)) / ALBUM_COLUMNS;
const SERVICE_NAMES = { DEVICE: 'On Device', GOOGLE_PHOTOS: 'Google Photos', ICLOUD_PHOTOS: 'iCloud Photos', NAS: 'NAS Storage' };

const UtilityGlyph = ({ name, size = 20, color = '#8B949E' }) => {
  if (name === 'hidden') return <HiddenIcon width={size} height={size} color={color} />;
  if (name === 'duplicates') return <DuplicatesIcon width={size} height={size} color={color} />;
  if (name === 'trash') return <TrashIcon width={size} height={size} color={color} />;
  if (name === 'emptyMail') return <EmptyMailIcon width={size} height={size} color={color} />;
  return <FolderIcon width={size} height={size} color={color} />;
};

const CollectionsScreen = ({ route }) => {
  const userId = route?.params?.userId;
  const { theme } = useTheme();
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAlbum, setSelectedAlbum] = useState(null);
  const [albumMedia, setAlbumMedia] = useState([]);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [viewerVisible, setViewerVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (userId) loadCollections();
    }, [userId])
  );

  const getServiceName = (type) => SERVICE_NAMES[type] || type;

  const refreshCollections = () => {
    setRefreshing(true);
    loadCollections();
  };

  const loadCollections = async () => {
    try {
      const accounts = await DatabaseService.getLinkedAccounts(userId);
      const allMedia = await DatabaseService.getMediaByUser(userId);
      const sectionList = [];

      const userAlbumRows = await DatabaseService.getUserAlbums(userId);
      const myAlbums = [];
      for (const al of userAlbumRows) {
        const entries = await DatabaseService.getAlbumEntries(userId, al.id);
        const resolved = MediaMetadataService.resolveAlbumEntriesToMediaItems(entries, allMedia);
        myAlbums.push({
          name: al.name,
          iconType: 'folder',
          count: resolved.length,
          coverImage: resolved[0]?.local_path || null,
          media: resolved,
          type: 'user_album',
        });
      }
      if (myAlbums.length > 0) {
        sectionList.push({
          title: 'My albums',
          iconType: 'folderOpen',
          data: [{ albums: myAlbums }],
        });
      }

      const utilityAlbums = [
        { name: 'All Photos', iconType: 'allPhotos', count: allMedia.length, media: allMedia, type: 'utility' },
        { name: 'Hidden', iconType: 'hidden', count: 0, media: [], type: 'utility' },
        { name: 'Duplicates', iconType: 'duplicates', count: 0, media: [], type: 'utility' },
        { name: 'Recently Deleted', iconType: 'trash', count: 0, media: [], type: 'utility' },
      ];
      sectionList.push({ title: '', data: [{ albums: utilityAlbums }] });

      for (const acc of accounts) {
        const media = await DatabaseService.getMediaByService(userId, acc.service_type);
        const serviceAlbums = [
          {
            name: `All ${getServiceName(acc.service_type)}`,
            serviceType: acc.service_type,
            count: media.length,
            coverImage: media.length > 0 ? media[0].local_path : null,
            media,
            type: acc.service_type,
          },
        ];
        sectionList.push({
          title: getServiceName(acc.service_type),
          serviceType: acc.service_type,
          data: [{ albums: serviceAlbums }],
        });
      }

      setSections(sectionList);
    } catch (err) {
      console.error('Error loading collections:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  if (selectedAlbum) {
    const gridItemSize = (width - 6) / 3;
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={[styles.albumHeader, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => { setSelectedAlbum(null); setAlbumMedia([]); }}>
            <Text style={[styles.backArrow, { color: theme.text }]}>←</Text>
          </TouchableOpacity>
          <View style={styles.albumHeaderInfo}>
            <Text style={[styles.albumHeaderTitle, { color: theme.text }]}>{selectedAlbum.name}</Text>
            <Text style={[styles.albumHeaderCount, { color: theme.textSecondary }]}>
              {selectedAlbum.count} item{selectedAlbum.count !== 1 ? 's' : ''}
            </Text>
          </View>
        </View>
        {albumMedia.length === 0 ? (
          <CenteredState
            icon={<UtilityGlyph name="emptyMail" size={48} />}
            title="No items in this collection"
          />
        ) : (
          <FlatList
            data={albumMedia}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.gridItem, { width: gridItemSize, height: gridItemSize, backgroundColor: theme.chipBg }]}
                onPress={() => { setSelectedMedia(item); setViewerVisible(true); }}
                activeOpacity={0.8}
              >
                {item.local_path ? (
                  <Image source={{ uri: item.local_path }} style={styles.gridImage} resizeMode="cover" />
                ) : (
                  <View style={[styles.gridPlaceholder, { backgroundColor: theme.borderLight }]}>
                    <CameraIcon width={24} height={24} color="#7C7F85" />
                  </View>
                )}
              </TouchableOpacity>
            )}
            keyExtractor={(item, i) => item.id?.toString() || i.toString()}
            numColumns={3}
            contentContainerStyle={styles.gridContent}
          />
        )}
        <MediaViewer visible={viewerVisible} media={selectedMedia} allMedia={albumMedia} onClose={() => setViewerVisible(false)} />
      </View>
    );
  }

  if (loading) {
    return (
      <CenteredState loading title="Loading collections…" containerStyle={{ backgroundColor: theme.background }} />
    );
  }

  const renderAlbumRow = ({ item }) => (
    <View style={styles.albumRow}>
      {item.albums.map((album, idx) => (
        <TouchableOpacity
          key={album.name + idx}
          style={[styles.albumCard, { width: albumSize }]}
          onPress={() => { setSelectedAlbum(album); setAlbumMedia(album.media); }}
          activeOpacity={0.8}
        >
          <View style={[styles.albumCover, { width: albumSize, height: albumSize, backgroundColor: theme.chipBg }]}>
            {album.coverImage ? (
              <Image source={{ uri: album.coverImage }} style={styles.albumCoverImage} resizeMode="cover" />
            ) : (
              <View style={[styles.albumCoverPlaceholder, { backgroundColor: theme.borderLight }]}>
                {album.serviceType ? (
                  <ServiceGlyph serviceType={album.serviceType} size={34} />
                ) : album.iconType === 'folder' ? (
                  <FolderIcon width={34} height={34} color="#8B949E" />
                ) : album.iconType === 'allPhotos' ? (
                  <EmptyPhotoIcon width={34} height={34} color="#9CA3AF" />
                ) : (
                  <UtilityGlyph name={album.iconType} size={34} />
                )}
              </View>
            )}
          </View>
          <Text style={[styles.albumName, { color: theme.text }]} numberOfLines={1}>{album.name}</Text>
          <Text style={[styles.albumCount, { color: theme.textSecondary }]}>
            {album.count} item{album.count !== 1 ? 's' : ''}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderSectionHeader = ({ section }) => {
    if (!section.title) return null;
    return (
      <View style={styles.sectionHeader}>
        {section.serviceType ? (
          <ServiceGlyph serviceType={section.serviceType} size={20} />
        ) : (
          <FolderOpenIcon width={20} height={20} color="#8B949E" />
        )}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{section.title}</Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { backgroundColor: theme.background }]}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Collections</Text>
      </View>

      {sections.length === 0
        || !sections.some((sec) => sec.data?.[0]?.albums?.some((a) => (a.count || 0) > 0)) ? (
        <CenteredState
          icon={<FolderIcon width={48} height={48} color="#8B949E" />}
          title="No Collections"
          description="Collections from your connected services will appear here"
        />
      ) : (
        <SectionList
          sections={sections}
          renderItem={renderAlbumRow}
          renderSectionHeader={renderSectionHeader}
          keyExtractor={(item, i) => i.toString()}
          contentContainerStyle={styles.listContent}
          stickySectionHeadersEnabled={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refreshCollections} />
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 52, paddingBottom: 12 },
  headerTitle: { fontSize: 24, fontWeight: '700' },
  listContent: { paddingHorizontal: ALBUM_GAP, paddingBottom: 20 },
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 8,
  },
  sectionIcon: { fontSize: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  albumRow: { flexDirection: 'row', gap: ALBUM_GAP, marginBottom: ALBUM_GAP },
  albumCard: {},
  albumCover: { borderRadius: 12, overflow: 'hidden', marginBottom: 8 },
  albumCoverImage: { width: '100%', height: '100%' },
  albumCoverPlaceholder: {
    width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center',
  },
  albumName: { fontSize: 14, fontWeight: '600', paddingHorizontal: 2 },
  albumCount: { fontSize: 12, paddingHorizontal: 2, marginTop: 2 },
  albumHeader: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16,
    paddingTop: 52, paddingBottom: 12, gap: 12, borderBottomWidth: 1,
  },
  backArrow: { fontSize: 24 },
  albumHeaderInfo: { flex: 1 },
  albumHeaderTitle: { fontSize: 20, fontWeight: '700' },
  albumHeaderCount: { fontSize: 12 },
  gridContent: { paddingBottom: 20 },
  gridItem: { margin: 1 },
  gridImage: { width: '100%', height: '100%' },
  gridPlaceholder: { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' },
});

export default CollectionsScreen;
