import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, Pressable, Platform } from 'react-native';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { useListStock, StockEntry, getListStockQueryKey, useListItems, getListItemsQueryKey } from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function InventoryScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { data: stock, isLoading, isError, refetch, isRefetching } = useListStock({}, {
    query: {
      queryKey: getListStockQueryKey(),
    }
  });

  const { data: items } = useListItems({ query: { queryKey: getListItemsQueryKey() } });

  const groupedStock = useMemo(() => {
    if (!stock) return [];
    
    const map = new Map<string, { houseName: string, locationName: string, items: (StockEntry & { unitsPerCase?: number | null })[] }>();
    
    const itemsMap = new Map();
    items?.forEach(i => itemsMap.set(i.id, i));

    stock.forEach(item => {
      const key = `${item.houseId}-${item.locationId}`;
      if (!map.has(key)) {
        map.set(key, { houseName: 'House', locationName: item.locationName, items: [] });
      }
      
      const fullItem = itemsMap.get(item.itemId);
      
      map.get(key)!.items.push({
        ...item,
        unitsPerCase: fullItem?.unitsPerCase
      });
    });
    
    return Array.from(map.values());
  }, [stock, items]);

  const formatCaseEquivalent = (quantity: number, unitsPerCase?: number | null) => {
    if (!unitsPerCase || quantity < unitsPerCase) return null;
    const cases = quantity / unitsPerCase;
    const isWhole = Number.isInteger(cases);
    return isWhole ? `(${cases} case${cases > 1 ? 's' : ''})` : `(≈${cases.toFixed(1)} cases)`;
  };

  if (isLoading && !stock) {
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
          title="Couldn't load inventory"
          description="There was a problem loading your stock."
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
          <ThemedText type="title">Inventory</ThemedText>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => router.push("/(app)/catalog")}
              style={[styles.iconButton, { backgroundColor: colors.secondary, marginRight: 8 }]}
            >
              <Feather name="list" size={20} color={colors.secondaryForeground} />
            </Pressable>
            <Pressable
              onPress={() => router.push("/(app)/places")}
              style={[styles.iconButton, { backgroundColor: colors.secondary }]}
            >
              <Feather name="map-pin" size={20} color={colors.secondaryForeground} />
            </Pressable>
          </View>
        </View>

        <Button 
          title="Add Stock" 
          icon={<Feather name="plus" size={20} color={colors.primaryForeground} />} 
          onPress={() => router.push('/(app)/inventory/add')} 
          style={{ marginBottom: 24 }}
        />

        {groupedStock.length === 0 ? (
          <EmptyState
            icon={<Feather name="box" size={32} color={colors.primary} />}
            title="Pantry is empty"
            description="You don't have any items in stock yet."
          />
        ) : (
          groupedStock.map((group, idx) => (
            <View key={idx} style={styles.locationGroup}>
              <View style={styles.locationHeader}>
                <Feather name="map-pin" size={16} color={colors.mutedForeground} style={{ marginRight: 8 }} />
                <ThemedText type="subtitle">{group.locationName}</ThemedText>
              </View>
              
              <ThemedView variant="card" style={styles.card}>
                {group.items.map((item, itemIdx) => (
                  <View key={item.id}>
                    <View style={styles.itemRow}>
                      <View style={styles.itemInfo}>
                        <ThemedText type="defaultSemiBold">{item.itemName}</ThemedText>
                        <ThemedText type="caption" color={colors.mutedForeground}>
                          Expires: {item.expiresAt ? new Date(item.expiresAt).toLocaleDateString() : 'Never'}
                          {item.daysUntilExpiry !== null && item.daysUntilExpiry <= 7 && (
                            <ThemedText type="caption" color={colors.destructive}> • Soon</ThemedText>
                          )}
                        </ThemedText>
                      </View>
                      <View style={styles.itemQuantity}>
                        <ThemedText type="subtitle" color={colors.primary}>{item.quantity}</ThemedText>
                        <ThemedText type="caption" color={colors.mutedForeground}>{item.unit}</ThemedText>
                        {formatCaseEquivalent(item.quantity, item.unitsPerCase) && (
                          <ThemedText type="caption" color={colors.mutedForeground} style={{ fontSize: 10 }}>
                            {formatCaseEquivalent(item.quantity, item.unitsPerCase)}
                          </ThemedText>
                        )}
                      </View>
                      <View style={styles.itemActions}>
                        <Pressable 
                          style={[styles.actionBtn, { backgroundColor: colors.secondary }]}
                          onPress={() => router.push(`/(app)/inventory/adjust/${item.id}`)}
                        >
                          <Feather name="edit-2" size={16} color={colors.secondaryForeground} />
                        </Pressable>
                        <Pressable 
                          style={[styles.actionBtn, { backgroundColor: colors.secondary, marginLeft: 8 }]}
                          onPress={() => router.push(`/(app)/inventory/transfer/${item.id}`)}
                        >
                          <Feather name="arrow-right" size={16} color={colors.secondaryForeground} />
                        </Pressable>
                      </View>
                    </View>
                    {itemIdx < group.items.length - 1 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
                  </View>
                ))}
              </ThemedView>
            </View>
          ))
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
    paddingTop: Platform.OS === 'web' ? 24 : 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  headerActions: {
    flexDirection: 'row',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationGroup: {
    marginBottom: 24,
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  card: {
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  itemInfo: {
    flex: 1,
  },
  itemQuantity: {
    alignItems: 'flex-end',
    minWidth: 60,
    flexShrink: 0,
    marginRight: 16,
  },
  itemActions: {
    flexDirection: 'row',
  },
  actionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: 1,
    marginLeft: 16,
  }
});
