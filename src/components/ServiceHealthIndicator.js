import React from 'react';
import { View, StyleSheet } from 'react-native';

const COLORS = {
  inactive: '#9e9e9e',
  healthy: '#34a853',
  error: '#d93025',
  checking: '#fbbc04',
};

const ServiceHealthIndicator = ({ status = 'inactive', size = 10 }) => (
  <View
    style={[
      styles.dot,
      {
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: COLORS[status] || COLORS.inactive,
      },
    ]}
  />
);

const styles = StyleSheet.create({
  dot: {
    marginRight: 8,
  },
});

export default ServiceHealthIndicator;

