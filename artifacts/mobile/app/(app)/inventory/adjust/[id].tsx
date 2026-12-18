import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { 
  useListStock,
  useUpdateStock,
  useDeleteStock,
  getListStockQueryKey,
  getGetSummaryQueryKey,
  getListAlertsQueryKey
} from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';

export default function AdjustStockScreen() {
  const { id } = useLocalSearchParams();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: stockList, isLoading } = useListStock({}, { query: { queryKey: getListStockQueryKey() } });
  const stock = stockList?.find(s => s.id === id);

  const [quantity, setQuantity] = useState('');

  useEffect(() => {
    if (stock) {
      setQuantity(stock.quantity.toString());
    }
  }, [stock]);

  const updateStock = useUpdateStock({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStockQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
        router.back();
      }
    }
  });

  const deleteStock = useDeleteStock({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStockQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
        router.back();
      }
    }
  });

  const handleSave = () => {
    if (!id || !quantity) return;
    
    updateStock.mutate({
      id: id as string,
      data: {
        quantity: parseFloat(quantity)
      }
    });
  };

  const handleDelete = () => {
    if (!id) return;
    deleteStock.mutate({ id: id as string });
  };

  if (isLoading || !stock) {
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
        label={`Update Quantity for ${stock.itemName} in ${stock.locationName}`}
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="numeric"
      />

      <Button
        title="Save Changes"
        onPress={handleSave}
        disabled={!quantity || updateStock.isPending}
        loading={updateStock.isPending}
        fullWidth
        style={{ marginTop: 24, marginBottom: 16 }}
      />

      <Button
        title="Delete Stock Entry"
        variant="destructive"
        icon={<Feather name="trash-2" size={20} color={colors.destructiveForeground} />}
        onPress={handleDelete}
        loading={deleteStock.isPending}
        fullWidth
      />
    </KeyboardAwareScrollViewCompat>
  );
}
