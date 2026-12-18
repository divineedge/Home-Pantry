import React from 'react';
import { View, ViewProps, StyleSheet } from 'react-native';
import { useColors, useRadius } from '@/hooks/useColors';

export type ThemedViewProps = ViewProps & {
  variant?: 'default' | 'card' | 'secondary' | 'surface';
};

export function ThemedView({ style, variant = 'default', ...rest }: ThemedViewProps) {
  const colors = useColors();
  const radius = useRadius();

  return (
    <View
      style={[
        variant === 'default' && { backgroundColor: colors.background },
        variant === 'card' && { backgroundColor: colors.card, borderRadius: radius, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 },
        variant === 'secondary' && { backgroundColor: colors.secondary, borderRadius: radius },
        variant === 'surface' && { backgroundColor: colors.card },
        style,
      ]}
      {...rest}
    />
  );
}
