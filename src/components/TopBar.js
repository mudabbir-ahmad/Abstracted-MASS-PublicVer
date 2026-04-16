import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../services/ThemeContext';
import SearchIcon from '../../assets/icons/search.svg';

const TopBar = ({ currentUser, onSearchPress, onProfilePress, onMenuPress }) => {
  const { theme } = useTheme();
  const profileInitial = currentUser?.username?.charAt(0)?.toUpperCase() || '?';

  return (
    <View style={[styles.topBar, { backgroundColor: theme.background }]}>
      <TouchableOpacity
        style={[styles.searchPill, { backgroundColor: theme.searchBg }]}
        onPress={onSearchPress}
      >
        <SearchIcon width={16} height={16} color={theme.textSecondary} />
        <Text style={[styles.searchText, { color: theme.textSecondary }]}>Search your photos</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.profileButton, { backgroundColor: theme.profileBg }]}
        onPress={onProfilePress}
      >
        <Text style={styles.profileInitial}>{profileInitial}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.menuButton} onPress={onMenuPress}>
        <Text style={[styles.menuDots, { color: theme.textSecondary }]}>⋮</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 48,
    paddingBottom: 8,
    gap: 8,
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  searchText: { fontSize: 14 },
  profileButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileInitial: { color: '#fff', fontSize: 14, fontWeight: '700' },
  menuButton: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
  menuDots: { fontSize: 22, fontWeight: '700' },
});

export default TopBar;

