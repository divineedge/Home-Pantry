import { View, StyleSheet } from 'react-native';
import { ThemedText } from './ThemedText';
import { useColors, useRadius } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';

interface AlertBannerProps {
  type: 'info' | 'warning' | 'urgent' | 'success' | 'destructive';
  title?: string;
  message: string;
}

export function AlertBanner({ type, title, message }: AlertBannerProps) {
  const colors = useColors();
  const radius = useRadius();

  const getStyles = () => {
    switch (type) {
      case 'warning':
        return {
          bg: colors.warning + '20',
          border: colors.warning + '50',
          icon: colors.warning,
          iconName: 'alert-triangle' as const,
        };
      case 'urgent':
      case 'destructive':
        return {
          bg: colors.destructive + '20',
          border: colors.destructive + '50',
          icon: colors.destructive,
          iconName: 'alert-circle' as const,
        };
      case 'success':
        return {
          bg: colors.success + '20',
          border: colors.success + '50',
          icon: colors.success,
          iconName: 'check-circle' as const,
        };
      case 'info':
      default:
        return {
          bg: colors.primary + '20',
          border: colors.primary + '50',
          icon: colors.primary,
          iconName: 'info' as const,
        };
    }
  };

  const styleConfig = getStyles();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: styleConfig.bg,
          borderColor: styleConfig.border,
          borderRadius: radius,
        },
      ]}
    >
      <Feather name={styleConfig.iconName} size={20} color={styleConfig.icon} style={styles.icon} />
      <View style={styles.content}>
        {title && (
          <ThemedText type="defaultSemiBold" style={{ color: styleConfig.icon, marginBottom: 2 }}>
            {title}
          </ThemedText>
        )}
        <ThemedText style={{ color: colors.text }}>{message}</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    padding: 16,
    borderWidth: 1,
    marginBottom: 16,
    alignItems: 'flex-start',
  },
  icon: {
    marginRight: 12,
    marginTop: 2,
  },
  content: {
    flex: 1,
  },
});
