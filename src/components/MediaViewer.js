import React, { useRef, useState, useEffect } from 'react';
import {
  Modal, View, Text, TouchableOpacity, Image, StyleSheet,
  Dimensions, FlatList,
} from 'react-native';
import { useTheme } from '../services/ThemeContext';
import MediaDetailDrawer from './MediaDetailDrawer';
import RenameMediaModal from './RenameMediaModal';
import CameraIcon from '../../assets/icons/camera.svg';

const DRAWER_PEEK = 124;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const THUMB_SIZE = 60;
const THUMB_GAP = 4;
const MediaViewer = ({
  visible,
  media,
  allMedia,
  onClose,
  resolveNasMetadata,
  onRenameMedia,
  renaming,
}) => {
  const { theme } = useTheme();
  const mainListRef = useRef(null);
  const thumbListRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [currentMedia, setCurrentMedia] = useState(media);
  const [renameVisible, setRenameVisible] = useState(false);

  const mediaList = allMedia && allMedia.length > 0 ? allMedia : (media ? [media] : []);
  const hasCarousel = mediaList.length > 1;

  useEffect(() => {
    if (!visible || !media || mediaList.length === 0) return;

    const idx = mediaList.findIndex(
      (m) => (m.source_id || m.id) === (media.source_id || media.id)
    );
    const newIndex = idx >= 0 ? idx : 0;
    setActiveIndex(newIndex);
    setCurrentMedia(mediaList[newIndex]);

    setTimeout(() => {
      if (mainListRef.current && newIndex >= 0) {
        mainListRef.current.scrollToOffset({ offset: newIndex * SCREEN_WIDTH, animated: false });
      }
      if (thumbListRef.current && newIndex >= 0) {
        try {
          thumbListRef.current.scrollToIndex({ index: newIndex, animated: false, viewPosition: 0.5 });
        } catch (e) {}
      }
    }, 100);
  }, [visible, media]);

  useEffect(() => {
    if (!visible) setRenameVisible(false);
  }, [visible]);

  const activeIndexRef = useRef(0);

  const onMainScroll = (event) => {
    const offsetX = event.nativeEvent.contentOffset.x;
    const idx = Math.round(offsetX / SCREEN_WIDTH);
    if (idx >= 0 && idx < mediaList.length && idx !== activeIndexRef.current) {
      activeIndexRef.current = idx;
      setActiveIndex(idx);
      setCurrentMedia(mediaList[idx]);
      if (thumbListRef.current) {
        try {
          thumbListRef.current.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
        } catch (_) {}
      }
    }
  };

  const onThumbPress = (index) => {
    setActiveIndex(index);
    setCurrentMedia(mediaList[index]);
    if (mainListRef.current) {
      mainListRef.current.scrollToOffset({ offset: index * SCREEN_WIDTH, animated: true });
    }
  };

  const renderImageOrPlaceholder = (item, placeholderSize) => {
    if (item.local_path) {
      return <Image source={{ uri: item.local_path }} style={styles.fullImage} resizeMode="contain" />;
    }
    return (
      <View style={styles.fullPlaceholder}>
        <CameraIcon width={placeholderSize} height={placeholderSize} color="#7C7F85" />
      </View>
    );
  };

  const renderMainItem = ({ item }) => (
    <View style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT, paddingBottom: DRAWER_PEEK }}>
      {renderImageOrPlaceholder(item, 64)}
    </View>
  );

  const renderThumb = ({ item, index }) => (
    <TouchableOpacity
      style={[
        styles.thumbItem,
        index === activeIndex && { borderColor: '#fff', borderWidth: 2 },
      ]}
      onPress={() => onThumbPress(index)}
      activeOpacity={0.8}
    >
      {item.local_path ? (
        <Image source={{ uri: item.local_path }} style={styles.thumbImage} resizeMode="cover" />
      ) : (
        <View style={styles.thumbPlaceholder}>
          <CameraIcon width={20} height={20} color="#7C7F85" />
        </View>
      )}
    </TouchableOpacity>
  );

  const displayMedia = currentMedia || media;
  const canRename = !!displayMedia && typeof onRenameMedia === 'function';

  if (!media) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: theme.modalBg }]}>
        {hasCarousel ? (
          <FlatList
            ref={mainListRef}
            data={mediaList}
            renderItem={renderMainItem}
            keyExtractor={(item, i) => item.source_id || item.id?.toString() || i.toString()}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onMainScroll}
            getItemLayout={(_, index) => ({
              length: SCREEN_WIDTH,
              offset: SCREEN_WIDTH * index,
              index,
            })}
            style={styles.mainList}
          />
        ) : (
          <View style={{ flex: 1, paddingBottom: DRAWER_PEEK }}>
            {renderImageOrPlaceholder(displayMedia, 64)}
          </View>
        )}

        {hasCarousel && (
          <View style={[styles.thumbCarousel, { bottom: DRAWER_PEEK + 8 }]}>
            <FlatList
              ref={thumbListRef}
              data={mediaList}
              renderItem={renderThumb}
              keyExtractor={(item, i) => 'thumb_' + (item.source_id || item.id?.toString() || i)}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbContent}
              getItemLayout={(_, index) => ({
                length: THUMB_SIZE + THUMB_GAP,
                offset: (THUMB_SIZE + THUMB_GAP) * index,
                index,
              })}
            />
          </View>
        )}

        <View style={styles.drawerLayer} pointerEvents="box-none">
          <MediaDetailDrawer
            theme={theme}
            displayMedia={displayMedia}
            resolveNasMetadata={resolveNasMetadata}
          />
        </View>

        <View style={styles.topControls} pointerEvents="box-none">
          {canRename && (
            <TouchableOpacity style={styles.renameButton} onPress={() => setRenameVisible(true)}>
              <Text style={styles.renameText}>Rename</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>

          {hasCarousel && (
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {activeIndex + 1} / {mediaList.length}
              </Text>
            </View>
          )}
        </View>

        <RenameMediaModal
          visible={renameVisible}
          initialName={displayMedia?.title || ''}
          saving={!!renaming}
          onClose={() => setRenameVisible(false)}
          onSave={async (nextName) => {
            const ok = await onRenameMedia?.(displayMedia, nextName);
            if (ok) setRenameVisible(false);
          }}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  drawerLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 50,
    elevation: 50,
    justifyContent: 'flex-end',
  },
  topControls: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 120,
    elevation: 120,
  },
  closeButton: {
    position: 'absolute', top: 44, right: 16, zIndex: 20,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center', alignItems: 'center',
  },
  renameButton: {
    position: 'absolute', top: 44, right: 62, zIndex: 20,
    height: 36, borderRadius: 18, paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center', alignItems: 'center',
  },
  renameText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  closeText: { color: '#fff', fontSize: 20, fontWeight: '600' },
  counter: {
    position: 'absolute', top: 48, left: 0, right: 0, zIndex: 20,
    alignItems: 'center',
  },
  counterText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  mainList: { flex: 1 },
  fullImage: { flex: 1, width: '100%' },
  fullPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  thumbCarousel: {
    position: 'absolute', left: 0, right: 0,
    /* Below MediaDetailDrawer (drawer zIndex 50) so expanded metadata sits on top. */
    zIndex: 8,
    elevation: 8,
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingVertical: 8,
  },
  thumbContent: { paddingHorizontal: 12, gap: THUMB_GAP },
  thumbItem: {
    width: THUMB_SIZE, height: THUMB_SIZE, borderRadius: 6,
    overflow: 'hidden', borderWidth: 2, borderColor: 'transparent',
  },
  thumbImage: { width: '100%', height: '100%' },
  thumbPlaceholder: {
    width: '100%', height: '100%', backgroundColor: '#333',
    justifyContent: 'center', alignItems: 'center',
  },
});

export default MediaViewer;

