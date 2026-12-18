import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, ActivityIndicator, Pressable, Platform, Share, Linking, Alert } from 'react-native';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { 
  useListShoppingList, 
  useUpdateShoppingListEntry, 
  useGenerateShoppingList,
  useDeleteShoppingListEntry,
  ShoppingListEntry,
  getListShoppingListQueryKey,
  getGetSummaryQueryKey,
  useListItems,
  getListItemsQueryKey,
  useListStores,
  getListStoresQueryKey,
  useGetShoppingIntegrations,
  getGetShoppingIntegrationsQueryKey,
  useCreateInstacartShoppingList,
} from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { buildShoppingListShareText, getStoreProductSearchUrl } from '@/lib/storeLinks';

export default function ShoppingScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: list, isLoading, isError, refetch, isRefetching } = useListShoppingList({}, {
    query: {
      queryKey: getListShoppingListQueryKey(),
    }
  });

  const { data: items } = useListItems({ query: { queryKey: getListItemsQueryKey() } });
  const { data: stores } = useListStores({ query: { queryKey: getListStoresQueryKey() } });
  const { data: integrations } = useGetShoppingIntegrations({
    query: { queryKey: getGetShoppingIntegrationsQueryKey() },
  });

  const updateEntry = useUpdateShoppingListEntry({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListShoppingListQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
      }
    }
  });

  const deleteEntry = useDeleteShoppingListEntry({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListShoppingListQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
      }
    }
  });

  const generateList = useGenerateShoppingList({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListShoppingListQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
      }
    }
  });

  const instacartLink = useCreateInstacartShoppingList({
    mutation: {
      onSuccess: async (result) => {
        if (result.status === 'created' && result.productsLinkUrl) {
          await Linking.openURL(result.productsLinkUrl);
          return;
        }
        Alert.alert(
          result.status === 'setup_required' ? 'Instacart setup required' : 'Instacart link unavailable',
          result.message,
        );
      },
      onError: () => {
        Alert.alert(
          'Instacart link unavailable',
          'No cart was created. Use a product-search link below or try again later.',
        );
      },
    },
  });

  const groupedList = useMemo(() => {
    if (!list) return [];
    
    const itemsMap = new Map();
    items?.forEach(i => itemsMap.set(i.id, i));
    const storesMap = new Map();
    stores?.forEach(store => storesMap.set(store.id, store.name));

    const map = new Map<string, {
      storeId: string | null;
      storeName: string;
      items: (ShoppingListEntry & { unitsPerCase?: number | null })[];
    }>();
    list.forEach(item => {
      const fullItem = itemsMap.get(item.itemId);
      // Catalog items without an explicit list store inherit their preferred
      // store so monthly and alert suggestions stay grouped consistently.
      const effectiveStoreId = item.storeId ?? fullItem?.preferredStoreId ?? null;
      const key = effectiveStoreId || 'none';
      if (!map.has(key)) {
        map.set(key, {
          storeId: effectiveStoreId,
          storeName: item.storeName || storesMap.get(effectiveStoreId) || 'Anywhere',
          items: [],
        });
      }
      
      map.get(key)!.items.push({
        ...item,
        unitsPerCase: fullItem?.unitsPerCase
      });
    });
    
    return Array.from(map.values());
  }, [list, items, stores]);

  const togglePurchased = (id: string, purchased: boolean) => {
    Haptics.selectionAsync();
    updateEntry.mutate({ id, data: { purchased: !purchased } });
  };

  const handleGenerate = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    generateList.mutate();
  };

  const shareGroup = async (group: {
    storeName: string;
    items: (ShoppingListEntry & { unitsPerCase?: number | null })[];
  }) => {
    const unpurchasedItems = group.items.filter(item => !item.purchased);
    if (!unpurchasedItems.length) return;
    const message = buildShoppingListShareText(group.storeName, unpurchasedItems);

    try {
      if (Platform.OS === 'web') {
        const webNavigator = (globalThis as typeof globalThis & {
          navigator?: {
            share?: (data: { title: string; text: string }) => Promise<void>;
            clipboard?: { writeText: (text: string) => Promise<void> };
          };
        }).navigator;
        if (webNavigator?.share) {
          await webNavigator.share({ title: `${group.storeName} shopping list`, text: message });
        } else if (webNavigator?.clipboard) {
          await webNavigator.clipboard.writeText(message);
          Alert.alert('Shopping list copied', 'The unpurchased items are ready to paste.');
        } else {
          Alert.alert('Sharing unavailable', 'Copy the unpurchased items manually from this list.');
        }
        return;
      }
      await Share.share({ title: `${group.storeName} shopping list`, message });
    } catch {
      // Dismissed native share sheets are not an error. Other failures get a
      // small, explicit fallback message without changing list state.
      Alert.alert('Sharing unavailable', 'The shopping list was not changed.');
    }
  };

  const openProductSearch = async (storeName: string, productName: string) => {
    try {
      await Linking.openURL(getStoreProductSearchUrl(storeName, productName));
    } catch {
      Alert.alert('Search unavailable', 'This product-search link could not be opened.');
    }
  };

  const openInstacartForGroup = (storeId: string | null) => {
    instacartLink.mutate({ data: { storeId } });
  };

  if (isLoading && !list) {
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
          title="Couldn't load shopping list"
          description="There was a problem loading your list."
          actionTitle="Retry"
          onAction={refetch}
        />
      </View>
    );
  }

  const hasItems = groupedList.length > 0;
  const allPurchased = hasItems && list?.every(i => i.purchased);
  const instacartIsAvailable = integrations?.instacart.status === 'available';

  const formatCaseEquivalent = (quantity: number, unitsPerCase?: number | null) => {
    if (!unitsPerCase || quantity < unitsPerCase) return null;
    const cases = quantity / unitsPerCase;
    const isWhole = Number.isInteger(cases);
    return isWhole ? `(${cases} case${cases > 1 ? 's' : ''})` : `(≈${cases.toFixed(1)} cases)`;
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: (Platform.OS === 'web' ? 34 : insets.bottom) + 100 },
        ]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View style={styles.header}>
          <ThemedText type="title">Shopping</ThemedText>
        </View>

        <View style={styles.actions}>
          <Button 
            title="Suggest for Month" 
            variant="secondary"
            icon={<Feather name="zap" size={20} color={colors.secondaryForeground} />} 
            onPress={handleGenerate} 
            loading={generateList.isPending}
            style={{ flex: 1, marginRight: 12 }}
          />
          <Button 
            title="" 
            icon={<Feather name="plus" size={20} color={colors.primaryForeground} />} 
            onPress={() => router.push('/(app)/shopping/add')}
            size="icon"
          />
        </View>

        <ThemedView variant="card" style={styles.integrationCard}>
          <View style={styles.integrationHeader}>
            <Feather name="shopping-bag" size={18} color={colors.primary} />
            <ThemedText type="subtitle" style={{ marginLeft: 8 }}>
              Grocery connections
            </ThemedText>
          </View>
          <ThemedText type="defaultSemiBold">Instacart shoppable list</ThemedText>
          <ThemedText type="caption" color={colors.mutedForeground} style={styles.integrationMessage}>
            {integrations?.instacart.message ??
              'Instacart setup required: configure a server-only API key before creating a shoppable list.'}
          </ThemedText>
          <ThemedText type="caption" color={colors.mutedForeground} style={styles.integrationMessage}>
            {instacartIsAvailable
              ? 'Use the external-link icon beside a store to create a link from its unpurchased items.'
              : 'Instacart actions stay disabled until setup is complete; no cart success is assumed.'}
          </ThemedText>
          <ThemedText type="defaultSemiBold" style={{ marginTop: 12 }}>
            Kroger direct cart
          </ThemedText>
          <ThemedText type="caption" color={colors.mutedForeground} style={styles.integrationMessage}>
            {integrations?.kroger.message ??
              'Direct cart is unavailable until Kroger OAuth and product matching are set up. Product search links remain available.'}
          </ThemedText>
        </ThemedView>

        {!hasItems ? (
          <EmptyState
            icon={<Feather name="shopping-cart" size={32} color={colors.primary} />}
            title="List is empty"
            description="Generate a list or add items manually."
          />
        ) : allPurchased ? (
           <EmptyState
            icon={<Feather name="check-circle" size={32} color={colors.success} />}
            title="All caught up"
            description="You've purchased everything on your list."
          />
        ) : (
          groupedList.map((group, idx) => (
            <View key={`${group.storeId || 'none'}-${idx}`} style={styles.storeGroup}>
              <View style={styles.storeHeader}>
                <Feather name="shopping-bag" size={16} color={colors.mutedForeground} style={{ marginRight: 8 }} />
                <ThemedText type="subtitle">{group.storeName}</ThemedText>
                <View style={styles.storeHeaderActions}>
                  {group.items.some(item => !item.purchased) && (
                    <>
                      <Pressable
                        accessibilityLabel={`Share ${group.storeName} shopping list`}
                        testID={`share-shopping-list-${group.storeId || 'none'}`}
                        onPress={() => shareGroup(group)}
                        style={styles.headerIcon}
                      >
                        <Feather name="share-2" size={18} color={colors.primary} />
                      </Pressable>
                      <Pressable
                        accessibilityLabel={`Create Instacart list for ${group.storeName}`}
                        testID={`instacart-shopping-list-${group.storeId || 'none'}`}
                        onPress={() => openInstacartForGroup(group.storeId)}
                        disabled={!instacartIsAvailable || instacartLink.isPending}
                        style={[
                          styles.headerIcon,
                          (!instacartIsAvailable || instacartLink.isPending) && { opacity: 0.4 },
                        ]}
                      >
                        <Feather name="external-link" size={18} color={colors.primary} />
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
              
              <ThemedView variant="card" style={styles.card}>
                {group.items.map((item, itemIdx) => (
                  <View key={item.id}>
                    <View style={[styles.itemRow, item.purchased && { opacity: 0.5 }]}>
                      <Pressable 
                        style={styles.checkbox} 
                        onPress={() => togglePurchased(item.id, item.purchased)}
                      >
                        <View style={[
                          styles.checkInner, 
                          { borderColor: colors.primary },
                          item.purchased && { backgroundColor: colors.primary }
                        ]}>
                          {item.purchased && <Feather name="check" size={14} color={colors.primaryForeground} />}
                        </View>
                      </Pressable>
                      <View style={styles.itemInfo}>
                        <ThemedText 
                          type="defaultSemiBold" 
                          style={item.purchased ? { textDecorationLine: 'line-through' } : {}}
                        >
                          {item.name}
                        </ThemedText>
                        {(item.quantity || item.reason) && (
                          <ThemedText type="caption" color={colors.mutedForeground}>
                            {item.quantity ? `Qty: ${item.quantity} ` : ''}
                            {item.quantity && item.unitsPerCase && item.quantity >= item.unitsPerCase ? `${formatCaseEquivalent(item.quantity, item.unitsPerCase)} ` : ''}
                            {item.reason ? `• ${item.reason}` : ''}
                          </ThemedText>
                        )}
                      </View>
                      {!item.purchased && (
                        <Pressable
                          accessibilityLabel={`Search for ${item.name} at ${group.storeName}`}
                          testID={`search-shopping-item-${item.id}`}
                          style={styles.headerIcon}
                          onPress={() => openProductSearch(group.storeName, item.name)}
                        >
                          <Feather name="search" size={18} color={colors.primary} />
                        </Pressable>
                      )}
                      <Pressable 
                        style={{ padding: 8 }}
                        onPress={() => deleteEntry.mutate({ id: item.id })}
                      >
                        <Feather name="trash-2" size={18} color={colors.mutedForeground} />
                      </Pressable>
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
    paddingTop: Platform.OS === 'web' ? 67 : 16,
  },
  header: {
    marginBottom: 24,
  },
  actions: {
    flexDirection: 'row',
    marginBottom: 32,
  },
  storeGroup: {
    marginBottom: 24,
  },
  storeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  storeHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 'auto',
  },
  headerIcon: {
    padding: 8,
  },
  integrationCard: {
    padding: 16,
    marginBottom: 24,
  },
  integrationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  integrationMessage: {
    marginTop: 4,
    lineHeight: 20,
  },
  card: {
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  checkbox: {
    padding: 4,
    marginRight: 12,
  },
  checkInner: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInfo: {
    flex: 1,
  },
  divider: {
    height: 1,
    marginLeft: 56, // Align with text
  }
});
