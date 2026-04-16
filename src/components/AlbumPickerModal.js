import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../services/ThemeContext';
import ModalShell from './ModalShell';

const AlbumPickerModal = ({
  visible,
  onClose,
  albums,
  onPickAlbum,
  onCreateAlbum,
}) => {
  const { theme } = useTheme();
  const [name, setName] = useState('');

  useEffect(() => {
    if (!visible) setName('');
  }, [visible]);

  const create = () => {
    const n = name.trim();
    if (!n) return;
    onCreateAlbum?.(n);
    setName('');
  };

  return (
    <ModalShell visible={visible} onClose={onClose} cardStyle={{ backgroundColor: theme.card, maxHeight: '72%' }}>
      <Text style={[styles.title, { color: theme.text }]}>Add to album</Text>
      <Text style={[styles.hint, { color: theme.textSecondary }]}>
        Choose an album or create a new one
      </Text>

      <FlatList
        data={albums}
        keyExtractor={(a) => String(a.id)}
        style={styles.list}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.albumRow, { borderColor: theme.border }]}
            onPress={() => onPickAlbum?.(item.id)}
          >
            <Text style={[styles.albumName, { color: theme.text }]}>{item.name}</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: theme.textSecondary }]}>No albums yet — create one below.</Text>
        }
      />

      <Text style={[styles.label, { color: theme.textSecondary }]}>New album name</Text>
      <TextInput
        style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
        placeholder="e.g. Holiday 2026"
        placeholderTextColor={theme.textTertiary}
        value={name}
        onChangeText={setName}
        onSubmitEditing={create}
      />
      <View style={styles.row}>
        <TouchableOpacity style={[styles.secondary, { borderColor: theme.border }]} onPress={onClose}>
          <Text style={{ color: theme.textSecondary }}>Close</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.primary, { backgroundColor: theme.primary }]}
          onPress={create}
          disabled={!name.trim()}
        >
          <Text style={styles.primaryText}>Create & add</Text>
        </TouchableOpacity>
      </View>
    </ModalShell>
  );
};

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  hint: { fontSize: 13, marginBottom: 12 },
  list: { maxHeight: 200, marginBottom: 12 },
  albumRow: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
  },
  albumName: { fontSize: 15, fontWeight: '600' },
  empty: { fontSize: 13, paddingVertical: 8 },
  label: { fontSize: 12, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 14,
  },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  secondary: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
  },
  primary: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  primaryText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});

export default AlbumPickerModal;
