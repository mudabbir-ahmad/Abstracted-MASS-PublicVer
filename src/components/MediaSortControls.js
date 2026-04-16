import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useTheme } from '../services/ThemeContext';

const OPTIONS = [
  { key: 'date_taken', label: 'Date taken' },
  { key: 'date_added', label: 'Date added' },
  { key: 'name', label: 'Name' },
];

const MediaSortControls = ({ value, onChange }) => {
  const { theme } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.prefix, { color: theme.textSecondary }]}>Sort</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.key}
            style={[
              styles.chip,
              {
                backgroundColor: value === opt.key ? theme.chipActiveBg : theme.chipBg,
              },
            ]}
            onPress={() => onChange(opt.key)}
          >
            <Text
              style={[
                styles.chipText,
                { color: theme.text },
                value === opt.key && { color: theme.primary, fontWeight: '600' },
              ]}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 4,
    gap: 8,
  },
  prefix: { fontSize: 12, fontWeight: '600' },
  row: { gap: 6, alignItems: 'center', paddingRight: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
  },
  chipText: { fontSize: 12, fontWeight: '500' },
});

export default MediaSortControls;
