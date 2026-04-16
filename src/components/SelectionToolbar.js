import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../services/ThemeContext';

const SelectionToolbar = ({
  visible,
  selectedCount,
  onAddToAlbum,
  onClear,
}) => {
  const { theme } = useTheme();
  if (!visible || selectedCount < 1) return null;

  return (
    <View style={[styles.bar, { backgroundColor: theme.card, borderBottomColor: theme.border }]}>
      <Text style={[styles.count, { color: theme.text }]}>
        {selectedCount} selected
      </Text>
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: theme.primary }]}
          onPress={onAddToAlbum}
          activeOpacity={0.85}
        >
          <Text style={styles.btnText}>Add to album</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onClear} style={styles.clearBtn} hitSlop={12}>
          <Text style={[styles.clearText, { color: theme.textSecondary }]}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 50,
    elevation: 6,
  },
  count: { fontSize: 14, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  btnText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  clearBtn: { paddingVertical: 6, paddingHorizontal: 4 },
  clearText: { fontSize: 14, fontWeight: '500' },
});

export default SelectionToolbar;
