import React, { useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { 
  useListItems, 
  useListStores,
  useAddShoppingListEntry,
  getListItemsQueryKey,
  getListStoresQueryKey,
  getListShoppingListQueryKey,
  getGetSummaryQueryKey
} from '@workspace/api-client-react';

export default function AddShoppingItemScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [itemId, setItemId] = useState('');
  const [storeId, setStoreId] = useState('');
  const [quantity, setQuantity] = useState('');

  const { data: items, isLoading: itemsLoading } = useListItems({ query: { queryKey: getListItemsQueryKey() } });
  const { data: stores, isLoading: storesLoading } = useListStores({ query: { queryKey: getListStoresQueryKey() } });

  const addEntry = useAddShoppingListEntry({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListShoppingListQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        router.back();
      }
    }
  });

  const handleSave = () => {
    if (!name && !itemId) return;
    
    // If an itemId is selected, we use its name if name isn't provided
    const selectedItem = items?.find(i => i.id === itemId);
    const finalName = name || selectedItem?.name || '';
    
    addEntry.mutate({
      data: {
        name: finalName,
        itemId: itemId || undefined,
        storeId: storeId || undefined,
        quantity: quantity ? parseFloat(quantity) : undefined,
      }
    });
  };

  if (itemsLoading || storesLoading) {
    return (
      <View style={[{ flex: 1, justifyContent: 'center', alignItems: 'center' }, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: 24,
        paddingBottom: insets.bottom + 24,
      }}
      bottomOffset={20}
    >
      <Input
        label="Custom Name (or select catalog item below)"
        value={name}
        onChangeText={setName}
        placeholder="e.g. 2 dozen eggs"
      />

      <View style={{ marginBottom: 24 }}>
        <ThemedText type="label" style={{ marginBottom: 8 }}>Catalog Item</ThemedText>
        <View style={styles.pickerContainer}>
          {items?.map(i => (
            <Button
              key={i.id}
              title={i.name}
              variant={itemId === i.id ? 'primary' : 'secondary'}
              onPress={() => setItemId(itemId === i.id ? '' : i.id)}
              style={styles.chip}
              size="sm"
            />
          ))}
        </View>
      </View>

      <View style={{ marginBottom: 24 }}>
        <ThemedText type="label" style={{ marginBottom: 8 }}>Preferred Store</ThemedText>
        <View style={styles.pickerContainer}>
          {stores?.map(s => (
            <Button
              key={s.id}
              title={s.name}
              variant={storeId === s.id ? 'primary' : 'secondary'}
              onPress={() => setStoreId(storeId === s.id ? '' : s.id)}
              style={styles.chip}
              size="sm"
            />
          ))}
        </View>
      </View>

      <Input
        label="Quantity (Optional)"
        value={quantity}
        onChangeText={setQuantity}
        placeholder="0"
        keyboardType="numeric"
      />

      <Button
        title="Add to List"
        onPress={handleSave}
        disabled={(!name && !itemId)}
        loading={addEntry.isPending}
        fullWidth
        style={{ marginTop: 24 }}
      />
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  pickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderRadius: 20,
  }
});
