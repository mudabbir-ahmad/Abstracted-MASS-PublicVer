import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../services/ThemeContext';

const CenteredState = ({
  loading = false,
  icon = null,
  title,
  description,
  actionLabel,
  onAction,
  containerStyle,
  iconStyle,
  titleStyle,
  descriptionStyle,
  actionStyle,
  actionTextStyle,
}) => {
  const { theme } = useTheme();

  return (
    <View style={[styles.container, containerStyle]}>
      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} />
      ) : (
        icon ? <View style={[styles.iconWrap, iconStyle]}>{icon}</View> : null
      )}
      {title ? <Text style={[styles.title, { color: theme.text }, titleStyle]}>{title}</Text> : null}
      {description ? (
        <Text style={[styles.description, { color: theme.textSecondary }, descriptionStyle]}>
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <TouchableOpacity style={[styles.action, { backgroundColor: theme.primary }, actionStyle]} onPress={onAction}>
          <Text style={[styles.actionText, actionTextStyle]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  iconWrap: { marginBottom: 16 },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 6, textAlign: 'center' },
  description: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  action: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
  },
  actionText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});

export default CenteredState;

