import React from 'react';
import { View, StyleSheet } from 'react-native';
import { ThemedText } from './ThemedText';
import { Button } from './Button';
import { useColors } from '@/hooks/useColors';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionTitle?: string;
  onAction?: () => void;
}

export function EmptyState({ icon, title, description, actionTitle, onAction }: EmptyStateProps) {
  const colors = useColors();

  return (
    <View style={styles.container}>
      {icon && <View style={[styles.iconContainer, { backgroundColor: colors.secondary }]}>{icon}</View>}
      <ThemedText type="subtitle" style={styles.title} align="center">
        {title}
      </ThemedText>
      {description && (
        <ThemedText type="default" color={colors.mutedForeground} style={styles.description} align="center">
          {description}
        </ThemedText>
      )}
      {actionTitle && onAction && (
        <Button title={actionTitle} onPress={onAction} variant="outline" style={styles.button} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    minHeight: 300,
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: {
    marginBottom: 8,
  },
  description: {
    marginBottom: 24,
    maxWidth: '80%',
  },
  button: {
    minWidth: 160,
  },
});
