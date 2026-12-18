import React from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, Pressable } from 'react-native';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { AlertBanner } from '@/components/AlertBanner';
import { EmptyState } from '@/components/EmptyState';
import { useColors } from '@/hooks/useColors';
import { useGetSummary, getGetSummaryQueryKey } from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function DashboardScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data: summary, isLoading, isError, refetch, isRefetching } = useGetSummary({
    query: {
      queryKey: getGetSummaryQueryKey(),
    },
  });

  if (isLoading && !summary) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <EmptyState 
          icon={<Feather name="alert-triangle" size={32} color={colors.warning} />}
          title="Couldn't load dashboard"
          description="There was a problem loading your household data."
          actionTitle="Retry"
          onAction={refetch}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + 100 }]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.header}>
          <View>
            <ThemedText type="title">Household</ThemedText>
            <ThemedText color={colors.mutedForeground}>Command Center</ThemedText>
          </View>
          <Pressable
            onPress={() => router.push("/(app)/settings")}
            style={[styles.iconButton, { backgroundColor: colors.secondary }]}
          >
            <Feather name="settings" size={20} color={colors.secondaryForeground} />
          </Pressable>
        </View>

        <View style={styles.statsContainer}>
          <ThemedView variant="card" style={styles.statCard}>
            <ThemedText type="title" color={colors.primary}>{summary?.totalStockEntries || 0}</ThemedText>
            <ThemedText type="caption" color={colors.mutedForeground}>Items in Stock</ThemedText>
          </ThemedView>
          <ThemedView variant="card" style={styles.statCard}>
            <ThemedText type="title" color={colors.accent}>{summary?.shoppingListCount || 0}</ThemedText>
            <ThemedText type="caption" color={colors.mutedForeground}>On Shopping List</ThemedText>
          </ThemedView>
        </View>

        <View style={styles.quickLinks}>
          <Pressable
            onPress={() => router.push("/(app)/places")}
            style={[styles.quickLink, { backgroundColor: colors.secondary }]}
          >
            <Feather name="home" size={16} color={colors.secondaryForeground} />
            <ThemedText type="caption" color={colors.secondaryForeground} style={{ marginLeft: 8 }}>Houses & Locations</ThemedText>
          </Pressable>
          <Pressable
            onPress={() => router.push("/(app)/catalog")}
            style={[styles.quickLink, { backgroundColor: colors.secondary }]}
          >
            <Feather name="list" size={16} color={colors.secondaryForeground} />
            <ThemedText type="caption" color={colors.secondaryForeground} style={{ marginLeft: 8 }}>Item Catalog</ThemedText>
          </Pressable>
        </View>

        {summary?.alerts && summary.alerts.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>Alerts</ThemedText>
            {summary.alerts.map((alert) => (
              <AlertBanner
                key={alert.id}
                type={alert.severity === 'urgent' ? 'destructive' : alert.severity === 'warning' ? 'warning' : 'info'}
                title={alert.itemName ? alert.itemName : undefined}
                message={alert.message}
              />
            ))}
          </View>
        )}

        {summary?.estimates && summary.estimates.length > 0 && (
          <View style={styles.section}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>Estimates</ThemedText>
            {summary.estimates.map((est) => (
              <ThemedView key={`${est.itemId}-${est.locationName}`} variant="card" style={styles.estimateCard}>
                <View style={styles.estimateRow}>
                  <View style={{ flex: 1 }}>
                    <ThemedText type="defaultSemiBold">{est.itemName}</ThemedText>
                    <ThemedText type="caption" color={colors.mutedForeground}>{est.locationName}</ThemedText>
                  </View>
                  <View style={{ alignItems: 'flex-end', flexShrink: 0, marginLeft: 12 }}>
                    <ThemedText type="defaultSemiBold" numberOfLines={1} color={est.daysRemaining && est.daysRemaining < 3 ? colors.destructive : colors.text}>
                      {est.daysRemaining !== null ? `${est.daysRemaining} days left` : 'Unknown'}
                    </ThemedText>
                    <ThemedText type="caption" numberOfLines={1} color={colors.mutedForeground}>
                      {est.quantity} {est.unit} {est.dailyUsage ? `(~${est.dailyUsage}/day)` : ''}
                    </ThemedText>
                  </View>
                </View>
              </ThemedView>
            ))}
          </View>
        )}

        {(!summary?.alerts?.length && !summary?.estimates?.length) && (
          <View style={styles.emptySection}>
            <Feather name="check-circle" size={48} color={colors.success} style={{ marginBottom: 16 }} />
            <ThemedText type="subtitle">All good!</ThemedText>
            <ThemedText color={colors.mutedForeground} align="center" style={{ marginTop: 8 }}>
              No alerts or running-low estimates at the moment.
            </ThemedText>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  quickLinks: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 32,
  },
  quickLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    borderRadius: 20,
  },
  statCard: {
    flex: 1,
    padding: 16,
    alignItems: 'center',
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    marginBottom: 16,
  },
  estimateCard: {
    padding: 16,
    marginBottom: 12,
  },
  estimateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  emptySection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  }
});
