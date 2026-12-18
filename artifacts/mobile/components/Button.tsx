import React from 'react';
import { TouchableOpacity, ActivityIndicator, StyleSheet, TouchableOpacityProps, View } from 'react-native';
import { useColors, useRadius } from '@/hooks/useColors';
import { ThemedText } from './ThemedText';

export type ButtonProps = TouchableOpacityProps & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
  icon?: React.ReactNode;
  title?: string;
  fullWidth?: boolean;
};

export function Button({
  style,
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  title,
  fullWidth = false,
  disabled,
  ...rest
}: ButtonProps) {
  const colors = useColors();
  const radius = useRadius();

  const getBackgroundColor = () => {
    if (variant === 'primary') return disabled ? colors.muted : colors.primary;
    if (variant === 'secondary') return colors.secondary;
    if (variant === 'outline') return 'transparent';
    if (variant === 'ghost') return 'transparent';
    if (variant === 'destructive') return colors.destructive;
    return colors.primary;
  };

  const getTextColor = () => {
    if (variant === 'primary') return disabled ? colors.mutedForeground : colors.primaryForeground;
    if (variant === 'secondary') return colors.secondaryForeground;
    if (variant === 'outline') return disabled ? colors.mutedForeground : colors.primary;
    if (variant === 'ghost') return disabled ? colors.mutedForeground : colors.primary;
    if (variant === 'destructive') return colors.destructiveForeground;
    return colors.primaryForeground;
  };

  const getBorderColor = () => {
    if (variant === 'outline') return disabled ? colors.muted : colors.border;
    return 'transparent';
  };

  return (
    <TouchableOpacity
      disabled={disabled || loading}
      style={[
        styles.base,
        {
          backgroundColor: getBackgroundColor(),
          borderColor: getBorderColor(),
          borderWidth: variant === 'outline' ? 1 : 0,
          borderRadius: radius,
        },
        size === 'sm' ? styles.sm : null,
        size === 'md' ? styles.md : null,
        size === 'lg' ? styles.lg : null,
        size === 'icon' ? styles.icon : null,
        fullWidth ? styles.fullWidth : null,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={getTextColor()} />
      ) : (
        <View style={styles.content}>
          {icon}
          {title && (
            <ThemedText
              type="defaultSemiBold"
              style={[
                { color: getTextColor() },
                size === 'sm' ? { fontSize: 14 } : null,
                size === 'lg' ? { fontSize: 18 } : null,
                icon && title ? { marginLeft: 8 } : null,
              ]}
            >
              {title}
            </ThemedText>
          )}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sm: {
    height: 36,
    paddingHorizontal: 16,
  },
  md: {
    height: 48,
    paddingHorizontal: 24,
  },
  lg: {
    height: 56,
    paddingHorizontal: 32,
  },
  icon: {
    height: 48,
    width: 48,
    paddingHorizontal: 0,
  },
  fullWidth: {
    width: '100%',
  },
});
