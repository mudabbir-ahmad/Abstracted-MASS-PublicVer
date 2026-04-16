import React from 'react';
import {
  View, Text, FlatList, SectionList, TouchableOpacity, Image, Dimensions, StyleSheet,
} from 'react-native';
import { useTheme } from '../services/ThemeContext';
import MediaMetadataService from '../services/MediaMetadataService';
import ServiceGlyph from './ServiceGlyph';
import CameraIcon from '../../assets/icons/camera.svg';
import CheckIcon from '../../assets/icons/check.svg';

const { width } = Dimensions.get('window');
const GRID_GAP = 2;


const PhotoGrid = ({
  data,
  timelineSections,
  columns = 3,
  onItemPress,
  onLongPressItem,
  onToggleSelect,
  selectionMode,
  selectedKeys,
  getItemKey,
  refreshControl,
  ListHeaderComponent,
  ListEmptyComponent,
  ListFooterComponent,
  onEndReached,
}) => {
  const { theme } = useTheme();
  const itemSize = (width - GRID_GAP * (columns + 1)) / columns;

  const renderSourceBadges = (item) => {
    const sources = item.sources && item.sources.length > 0
      ? item.sources
      : [item.source_service];

    if (sources.length === 1) {
      return (
        <View style={styles.sourceBadge}>
          <ServiceGlyph serviceType={sources[0]} size={10} />
        </View>
      );
    }

    return (
      <View style={styles.multiSourceBadge}>
        {sources.map((src, i) => (
          <View key={src + i}>
            <ServiceGlyph serviceType={src} size={9} />
          </View>
        ))}
      </View>
    );
  };

  const keyOf = (item) => (getItemKey ? getItemKey(item) : MediaMetadataService.mediaFingerprint(item));

  const renderCell = (item) => {
    if (!item) {
      return (
        <View
          style={[styles.gridItem, { width: itemSize, height: itemSize, margin: GRID_GAP / 2 }]}
          pointerEvents="none"
        />
      );
    }
    const k = keyOf(item);
    const selected = selectionMode && selectedKeys?.has(k);
    return (
      <TouchableOpacity
        style={[
          styles.gridItem,
          {
            width: itemSize,
            height: itemSize,
            backgroundColor: theme.chipBg,
            borderWidth: selected ? 3 : 0,
            borderColor: theme.primary,
          },
        ]}
        onPress={() => {
          if (selectionMode) {
            onToggleSelect?.(item);
            return;
          }
          onItemPress?.(item);
        }}
        onLongPress={() => onLongPressItem?.(item)}
        delayLongPress={380}
        activeOpacity={0.8}
      >
        {item.local_path ? (
          <Image
            source={{ uri: item.local_path }}
            style={styles.gridImage}
            resizeMode="cover"
            onError={(e) => console.warn(`Image load failed [${item.source_service}]: ${item.local_path?.substring(0, 80)}`, e.nativeEvent?.error)}
          />
        ) : (
          <View style={[styles.placeholder, { backgroundColor: theme.borderLight }]}>
            <CameraIcon width={28} height={28} color="#7C7F85" />
          </View>
        )}
        {item.media_type === 'video' && (
          <View style={styles.videoOverlay}>
            <Text style={{ color: '#fff', fontSize: 20 }}>▶</Text>
          </View>
        )}
        {renderSourceBadges(item)}
        {selected && (
          <View style={[styles.checkBadge, { borderColor: theme.primary }]}>
            <CheckIcon width={11} height={11} color={theme.primary} />
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderRow = ({ item }) => {
    const row = item.row || item;
    return (
      <View style={styles.rowWrap}>
        {Array.from({ length: columns }).map((_, i) => (
          <View
            key={`c${i}-${row[i] ? keyOf(row[i]) : 'empty'}`}
            style={{ width: itemSize, marginHorizontal: GRID_GAP / 2 }}
          >
            {renderCell(row[i])}
          </View>
        ))}
      </View>
    );
  };

  if (timelineSections && timelineSections.length > 0) {
    return (
      <SectionList
        sections={timelineSections}
        keyExtractor={(item) => item.rowKey || item.row?.map((c) => (c ? keyOf(c) : '·')).join('|')}
        renderItem={renderRow}
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHeader, { backgroundColor: theme.background }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>{section.title}</Text>
          </View>
        )}
        stickySectionHeadersEnabled
        contentContainerStyle={styles.gridContent}
        refreshControl={refreshControl}
        ListHeaderComponent={ListHeaderComponent}
        ListEmptyComponent={ListEmptyComponent}
        ListFooterComponent={ListFooterComponent}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
      />
    );
  }

  return (
    <FlatList
      data={data}
      renderItem={({ item }) => renderCell(item)}
      keyExtractor={(item, i) => keyOf(item) || i.toString()}
      numColumns={columns}
      contentContainerStyle={styles.gridContent}
      refreshControl={refreshControl}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={ListEmptyComponent}
      ListFooterComponent={ListFooterComponent}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
    />
  );
};

const styles = StyleSheet.create({
  gridContent: { paddingBottom: 20 },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'flex-start',
    paddingHorizontal: GRID_GAP / 2,
    marginBottom: GRID_GAP,
  },
  sectionHeader: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  gridItem: {
    margin: GRID_GAP / 2,
    position: 'relative',
  },
  gridImage: { width: '100%', height: '100%' },
  placeholder: {
    width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center',
  },
  videoOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.25)', justifyContent: 'center', alignItems: 'center',
  },
  sourceBadge: {
    position: 'absolute', bottom: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 8, paddingHorizontal: 4, paddingVertical: 2,
  },
  multiSourceBadge: {
    position: 'absolute', bottom: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8, paddingHorizontal: 4, paddingVertical: 2,
    flexDirection: 'row', gap: 2,
  },
  checkBadge: {
    position: 'absolute', top: 4, left: 4,
    width: 24, height: 24, borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 2,
    justifyContent: 'center', alignItems: 'center',
  },
});

export default PhotoGrid;
