import React, { useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { 
  useListStock,
  useListLocations,
  useTransferStock,
  getListStockQueryKey,
  getListLocationsQueryKey,
  getGetSummaryQueryKey,
  getListAlertsQueryKey
} from '@workspace/api-client-react';

export default function TransferStockScreen() {
  const { id } = useLocalSearchParams();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: stockList, isLoading: stockLoading } = useListStock({}, { query: { queryKey: getListStockQueryKey() } });
  const stock = stockList?.find(s => s.id === id);

  const { data: locations, isLoading: locationsLoading } = useListLocations({}, { query: { queryKey: getListLocationsQueryKey() } });

  const [toLocationId, setToLocationId] = useState('');
  const [quantity, setQuantity] = useState('');

  const transferStock = useTransferStock({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStockQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
        router.back();
      }
    }
  });

  const handleTransfer = () => {
    if (!id || !toLocationId || !quantity) return;
    
    transferStock.mutate({
      id: id as string,
      data: {
        toLocationId,
        quantity: parseFloat(quantity)
      }
    });
  };

  if (stockLoading || locationsLoading || !stock) {
    return (
      <View style={[{ flex: 1, justifyContent: 'center', alignItems: 'center' }, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const otherLocations = locations?.filter(l => l.id !== stock.locationId) || [];

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: 24,
        paddingBottom: insets.bottom + 24,
      }}
      bottomOffset={20}
    >
      <ThemedText style={{ marginBottom: 24 }}>
        Transferring <ThemedText type="defaultSemiBold">{stock.itemName}</ThemedText> from <ThemedText type="defaultSemiBold">{stock.locationName}</ThemedText>.
      </ThemedText>

      <View style={{ marginBottom: 24 }}>
        <ThemedText type="label" style={{ marginBottom: 8 }}>To Location</ThemedText>
        <View style={styles.pickerContainer}>
          {otherLocations.map(l => (
            <Button
              key={l.id}
              title={l.name}
              variant={toLocationId === l.id ? 'primary' : 'secondary'}
              onPress={() => setToLocationId(l.id)}
              style={styles.chip}
              size="sm"
            />
          ))}
        </View>
      </View>

      <Input
        label={`Quantity (Max: ${stock.quantity})`}
        value={quantity}
        onChangeText={setQuantity}
        keyboardType="numeric"
      />

      <Button
        title="Transfer"
        onPress={handleTransfer}
        disabled={!toLocationId || !quantity || parseFloat(quantity) > stock.quantity}
        loading={transferStock.isPending}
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
