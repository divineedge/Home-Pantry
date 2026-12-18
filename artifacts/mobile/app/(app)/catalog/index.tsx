import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, Platform } from 'react-native';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useColors } from '@/hooks/useColors';
import { 
  useListItems, 
  useCreateItem,
  useUpdateItem,
  useDeleteItem,
  useListStores,
  useCreateStore,
  useDeleteStore,
  getListStoresQueryKey,
  getListItemsQueryKey,
  getListShoppingListQueryKey,
  getListStockQueryKey,
  getGetSummaryQueryKey,
  getListAlertsQueryKey
} from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';

export default function CatalogScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const { data: stores, isLoading: storesLoading } = useListStores({ query: { queryKey: getListStoresQueryKey() } });
  const { data: items, isLoading: itemsLoading } = useListItems({ query: { queryKey: getListItemsQueryKey() } });

  const [newStoreName, setNewStoreName] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemUnit, setNewItemUnit] = useState('');
  const [newItemCat, setNewItemCat] = useState('');
  const [newShelfLife, setNewShelfLife] = useState('');
  const [newStoreId, setNewStoreId] = useState('');
  const [newUnitsPerCase, setNewUnitsPerCase] = useState('');
  const [newRestockAt, setNewRestockAt] = useState('');
  const [newAlertScope, setNewAlertScope] = useState<'storage' | 'all' | 'off'>('storage');

  const ALERT_SCOPES: { value: 'storage' | 'all' | 'off'; label: string }[] = [
    { value: 'storage', label: 'Storage only' },
    { value: 'all', label: 'All locations' },
    { value: 'off', label: 'Off' },
  ];

  const SUGGESTED_CATEGORIES = ['Freezer', 'Pasta', 'Canned Meat', 'Canned Fruit', 'Bottled Fruit', 'Sauce', 'Baking', 'Snacks', 'Drinks', 'Spices'];
  const existingCategories = Array.from(new Set((items ?? []).map(i => i.category).filter((c): c is string => !!c)));
  const categoryOptions = Array.from(new Set([...existingCategories, ...SUGGESTED_CATEGORIES]));
  
  const createStore = useCreateStore({
    mutation: {
      onSuccess: () => {
        setNewStoreName('');
        queryClient.invalidateQueries({ queryKey: getListStoresQueryKey() });
      }
    }
  });

  const deleteStore = useDeleteStore({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStoresQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListShoppingListQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListItemsQueryKey() });
      }
    }
  });

  const createItem = useCreateItem({
    mutation: {
      onSuccess: () => {
        setNewItemName('');
        setNewItemCat('');
        setNewUnitsPerCase('');
        setNewRestockAt('');
        setNewAlertScope('storage');
        queryClient.invalidateQueries({ queryKey: getListItemsQueryKey() });
      }
    }
  });

  const updateItem = useUpdateItem({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListItemsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListShoppingListQueryKey() });
      }
    }
  });

  const deleteItem = useDeleteItem({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListItemsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListStockQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListShoppingListQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
      }
    }
  });

  const handleCreateStore = () => {
    if (newStoreName.trim()) {
      createStore.mutate({ data: { name: newStoreName.trim() } });
    }
  };

  const handleCreateItem = () => {
    if (newItemName.trim()) {
      createItem.mutate({ 
        data: { 
          name: newItemName.trim(), 
          unit: newItemUnit.trim() || 'count',
          category: newItemCat.trim() || undefined,
          defaultShelfLifeDays: newShelfLife ? parseInt(newShelfLife, 10) : undefined,
          preferredStoreId: newStoreId || undefined,
          unitsPerCase: newUnitsPerCase ? parseInt(newUnitsPerCase, 10) : null,
          restockThreshold: newRestockAt ? parseFloat(newRestockAt) : null,
          alertScope: newAlertScope
        } 
      });
    }
  };

  if (storesLoading || itemsLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollViewCompat 
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + 20 }]}
    >
      <View style={styles.section}>
        <ThemedText type="label" style={styles.label}>Catalog Items</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          {items?.map((item, idx) => {
            return (
              <View key={item.id}>
                <View style={styles.row}>
                  <Feather name="box" size={20} color={colors.primary} style={{ marginRight: 16 }} />
                  <View style={{ flex: 1 }}>
                    <ThemedText type="defaultSemiBold">{item.name}</ThemedText>
                    <ThemedText type="caption" color={colors.mutedForeground}>
                      {item.category || 'Uncategorized'} • Unit: {item.unit}{item.unitsPerCase ? ` • ${item.unitsPerCase}/case` : ''}
                    </ThemedText>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                      <ThemedText type="caption" color={colors.mutedForeground}>Alerts:</ThemedText>
                      {ALERT_SCOPES.map(s => (
                        <Button
                          key={s.value}
                          title={s.label}
                          size="sm"
                          variant={item.alertScope === s.value ? 'primary' : 'secondary'}
                          disabled={updateItem.isPending}
                          onPress={() => {
                            if (item.alertScope === s.value) return;
                            updateItem.mutate({
                              id: item.id,
                              data: {
                                name: item.name,
                                unit: item.unit,
                                category: item.category,
                                defaultShelfLifeDays: item.defaultShelfLifeDays,
                                preferredStoreId: item.preferredStoreId,
                                unitsPerCase: item.unitsPerCase,
                                restockThreshold: item.restockThreshold,
                                alertScope: s.value,
                              }
                            });
                          }}
                          style={{ borderRadius: 12, paddingHorizontal: 10, minHeight: 26 }}
                        />
                      ))}
                    </View>
                  </View>
                  <Button 
                    variant="ghost" 
                    icon={<Feather name="trash-2" size={20} color={colors.destructive} />}
                    onPress={() => deleteItem.mutate({ id: item.id })}
                  />
                </View>
                {idx < items.length - 1 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
              </View>
            );
          })}
          
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          
          <View style={{ padding: 16 }}>
            <Input
              placeholder="Item name (e.g. Milk, Rice)"
              value={newItemName}
              onChangeText={setNewItemName}
            />
            <Input
              placeholder="Unit (default: count)"
              value={newItemUnit}
              onChangeText={setNewItemUnit}
            />

            <View style={{ marginBottom: 16 }}>
              <ThemedText type="caption" style={{ marginBottom: 8, marginLeft: 4 }}>Category (Optional)</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                {categoryOptions.map(cat => (
                  <Button
                    key={cat}
                    title={cat}
                    variant={newItemCat === cat ? 'primary' : 'secondary'}
                    onPress={() => setNewItemCat(newItemCat === cat ? '' : cat)}
                    size="sm"
                    style={{ borderRadius: 20 }}
                  />
                ))}
              </View>
              <Input
                placeholder="Or type your own category"
                value={categoryOptions.includes(newItemCat) ? '' : newItemCat}
                onChangeText={setNewItemCat}
                containerStyle={{ height: 44 }}
              />
            </View>

            <Input
              placeholder="Shelf Life (days) - Optional"
              value={newShelfLife}
              onChangeText={setNewShelfLife}
              keyboardType="numeric"
            />

            <View style={{ marginBottom: 16 }}>
              <Input
                placeholder="Restock alert at (e.g. 2) - Optional"
                value={newRestockAt}
                onChangeText={setNewRestockAt}
                keyboardType="numeric"
                containerStyle={{ marginBottom: 4 }}
              />
              <ThemedText type="caption" color={colors.mutedForeground} style={{ marginLeft: 4 }}>
                Get an alert when your stock drops to this amount or below
              </ThemedText>
            </View>

            <View style={{ marginBottom: 16 }}>
              <ThemedText type="caption" style={{ marginBottom: 8, marginLeft: 4 }}>Count stock for alerts from</ThemedText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {ALERT_SCOPES.map(s => (
                  <Button
                    key={s.value}
                    title={s.label}
                    size="sm"
                    variant={newAlertScope === s.value ? 'primary' : 'secondary'}
                    onPress={() => setNewAlertScope(s.value)}
                    style={{ borderRadius: 20 }}
                  />
                ))}
              </View>
              <ThemedText type="caption" color={colors.mutedForeground} style={{ marginLeft: 4, marginTop: 4 }}>
                "Storage only" ignores everyday-use locations; "Off" disables low-stock alerts for this item
              </ThemedText>
            </View>
            
            <View style={{ marginBottom: 16 }}>
              <Input
                placeholder="Units per case (e.g. 24) - Optional"
                value={newUnitsPerCase}
                onChangeText={setNewUnitsPerCase}
                keyboardType="numeric"
                containerStyle={{ marginBottom: 4 }}
              />
              <ThemedText type="caption" color={colors.mutedForeground} style={{ marginLeft: 4 }}>
                For bulk buys from Costco and similar stores
              </ThemedText>
            </View>

            <View style={{ marginBottom: 16 }}>
              <ThemedText type="caption" style={{ marginBottom: 8, marginLeft: 4 }}>Preferred Store (Optional)</ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {stores?.map(s => (
                  <Button
                    key={s.id}
                    title={s.name}
                    variant={newStoreId === s.id ? 'primary' : 'secondary'}
                    onPress={() => setNewStoreId(newStoreId === s.id ? '' : s.id)}
                    size="sm"
                    style={{ borderRadius: 20 }}
                  />
                ))}
              </ScrollView>
            </View>

            <Button
              title="Add Item"
              onPress={handleCreateItem}
              disabled={!newItemName}
              loading={createItem.isPending}
              fullWidth
            />
          </View>
        </ThemedView>
      </View>

      <View style={styles.section}>
        <ThemedText type="label" style={styles.label}>Stores</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          {stores?.map((store, idx) => (
            <View key={store.id}>
              <View style={styles.row}>
                <Feather name="shopping-bag" size={20} color={colors.primary} style={{ marginRight: 16 }} />
                <ThemedText type="defaultSemiBold" style={{ flex: 1 }}>{store.name}</ThemedText>
                <Button 
                  variant="ghost" 
                  icon={<Feather name="trash-2" size={20} color={colors.destructive} />}
                  onPress={() => deleteStore.mutate({ id: store.id })}
                />
              </View>
              {idx < stores.length - 1 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
            </View>
          ))}
          
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          
          <View style={styles.addRow}>
            <Input
              placeholder="New store name"
              value={newStoreName}
              onChangeText={setNewStoreName}
              wrapperStyle={{ flex: 1, width: 'auto', marginBottom: 0 }}
              containerStyle={{ height: 44 }}
            />
            <Button
              title="Add"
              onPress={handleCreateStore}
              disabled={!newStoreName}
              loading={createStore.isPending}
              style={{ marginLeft: 12, height: 44 }}
            />
          </View>
        </ThemedView>
      </View>
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    padding: 24,
  },
  section: {
    marginBottom: 32,
  },
  label: {
    marginBottom: 12,
    marginLeft: 4,
  },
  card: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  divider: {
    height: 1,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  }
});
