import React from 'react';
import { View, StyleSheet, ScrollView, Platform, ScrollViewProps } from 'react-native';
import { useKeyboardHandler } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export type KeyboardAwareScrollViewCompatProps = ScrollViewProps & {
  bottomOffset?: number;
};

export function KeyboardAwareScrollViewCompat({ 
  children, 
  bottomOffset = 0, 
  style, 
  contentContainerStyle,
  ...props 
}: KeyboardAwareScrollViewCompatProps) {
  // If we're on web, just use a standard ScrollView
  if (Platform.OS === 'web') {
    return (
      <ScrollView 
        style={style} 
        contentContainerStyle={contentContainerStyle}
        keyboardShouldPersistTaps="handled"
        {...props}
      >
        {children}
      </ScrollView>
    );
  }

  // On native, use keyboard-controller
  const { KeyboardAwareScrollView } = require('react-native-keyboard-controller');
  
  return (
    <KeyboardAwareScrollView
      style={style}
      contentContainerStyle={contentContainerStyle}
      bottomOffset={bottomOffset}
      keyboardShouldPersistTaps="handled"
      {...props}
    >
      {children}
    </KeyboardAwareScrollView>
  );
}
