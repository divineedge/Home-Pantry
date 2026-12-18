import React, { forwardRef } from 'react';
import { TextInput, TextInputProps, StyleSheet, View, Text } from 'react-native';
import { useColors, useRadius } from '@/hooks/useColors';
import { ThemedText } from './ThemedText';

export type InputProps = TextInputProps & {
  label?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  containerStyle?: import('react-native').StyleProp<import('react-native').ViewStyle>;
  wrapperStyle?: import('react-native').StyleProp<import('react-native').ViewStyle>;
};

export const Input = forwardRef<TextInput, InputProps>(
  ({ label, error, leftIcon, rightIcon, style, containerStyle, wrapperStyle, ...rest }, ref) => {
    const colors = useColors();
    const radius = useRadius();

    return (
      <View style={[styles.container, wrapperStyle]}>
        {label && <ThemedText type="label" style={styles.label}>{label}</ThemedText>}
        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: colors.card,
              borderColor: error ? colors.destructive : colors.border,
              borderRadius: radius,
            },
            containerStyle,
          ]}
        >
          {leftIcon && <View style={styles.leftIcon}>{leftIcon}</View>}
          <TextInput
            ref={ref}
            style={[
              styles.input,
              { color: colors.text },
              leftIcon ? { paddingLeft: 8 } : null,
              rightIcon ? { paddingRight: 8 } : null,
              style,
            ]}
            placeholderTextColor={colors.mutedForeground}
            {...rest}
          />
          {rightIcon && <View style={styles.rightIcon}>{rightIcon}</View>}
        </View>
        {error && <ThemedText style={[styles.error, { color: colors.destructive }]}>{error}</ThemedText>}
      </View>
    );
  }
);

Input.displayName = 'Input';

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
    width: '100%',
  },
  label: {
    marginBottom: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    height: 52,
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
  },
  leftIcon: {
    marginRight: 8,
  },
  rightIcon: {
    marginLeft: 8,
  },
  error: {
    fontSize: 12,
    marginTop: 4,
    fontFamily: 'Inter_500Medium',
  },
});
