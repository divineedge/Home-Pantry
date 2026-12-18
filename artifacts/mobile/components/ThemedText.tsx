import React from 'react';
import { Text, TextProps, StyleSheet } from 'react-native';
import { useColors } from '@/hooks/useColors';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'defaultSemiBold' | 'subtitle' | 'link' | 'caption' | 'label';
  color?: string;
  align?: 'auto' | 'left' | 'right' | 'center' | 'justify';
};

export function ThemedText({
  style,
  type = 'default',
  color: customColor,
  align = 'auto',
  ...rest
}: ThemedTextProps) {
  const colors = useColors();

  return (
    <Text
      style={[
        { color: customColor || colors.text, textAlign: align },
        type === 'default' ? styles.default : undefined,
        type === 'title' ? styles.title : undefined,
        type === 'defaultSemiBold' ? styles.defaultSemiBold : undefined,
        type === 'subtitle' ? styles.subtitle : undefined,
        type === 'link' ? { color: colors.primary, ...styles.link } : undefined,
        type === 'caption' ? { color: colors.mutedForeground, ...styles.caption } : undefined,
        type === 'label' ? [styles.label, { color: colors.mutedForeground }] : undefined,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: 'Inter_400Regular',
  },
  defaultSemiBold: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: 'Inter_600SemiBold',
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    lineHeight: 38,
    fontFamily: 'Inter_700Bold',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 20,
    fontWeight: 'bold',
    fontFamily: 'Inter_600SemiBold',
  },
  link: {
    lineHeight: 24,
    fontSize: 16,
    fontFamily: 'Inter_500Medium',
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: 'Inter_400Regular',
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: 'Inter_500Medium',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
