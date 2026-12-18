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
  useListItems, 
  useListLocations,
  useAddStock,
  getListItemsQueryKey,
  getListLocationsQueryKey,
  getListStockQueryKey,
  getGetSummaryQueryKey,
  getListAlertsQueryKey
} from '@workspace/api-client-react';

function addToToday(days: number, months: number = 0): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const EXPIRY_PRESETS = [
  { label: '1 week', date: addToToday(7) },
  { label: '1 month', date: addToToday(0, 1) },
  { label: '3 months', date: addToToday(0, 3) },
  { label: '6 months', date: addToToday(0, 6) },
  { label: '1 year', date: addToToday(0, 12) },
];

function isValidDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s).getTime());
}

export default function AddStockScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [itemId, setItemId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [isCaseMode, setIsCaseMode] = useState(false);
  const [expiresAt, setExpiresAt] = useState(''); // simplified date entry
  const [expiresDays, setExpiresDays] = useState('');

  const handleDaysChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setExpiresDays(cleaned);
    setExpiresAt(cleaned ? addToToday(parseInt(cleaned, 10)) : '');
  };

  const handleDateChange = (text: string) => {
    setExpiresAt(text);
    setExpiresDays('');
  };

  const { data: items, isLoading: itemsLoading } = useListItems({ query: { queryKey: getListItemsQueryKey() } });
  const { data: locations, isLoading: locationsLoading } = useListLocations({}, { query: { queryKey: getListLocationsQueryKey() } });
  
  const selectedItem = items?.find(i => i.id === itemId);
  const unitsPerCase = selectedItem?.unitsPerCase;

  const addStock = useAddStock({
    mutation: {
      onError: (err) => {
        console.error('Add stock failed:', err);
      },
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStockQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/(app)/(tabs)/inventory');
        }
      }
    }
  });

  const saveDisabled =
    !itemId || !locationId || !quantity || (!!expiresAt && !isValidDate(expiresAt));

  const handleSave = () => {
    if (!itemId || !locationId || !quantity) return;
    if (expiresAt && !isValidDate(expiresAt)) return;
    
    let submitQuantity = parseFloat(quantity);
    if (isCaseMode && unitsPerCase) {
      submitQuantity = submitQuantity * unitsPerCase;
    }
    
    addStock.mutate({
      data: {
        itemId,
        locationId,
        quantity: submitQuantity,
        purchasedAt: new Date().toISOString(),
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
      }
    });
  };

  if (itemsLoading || locationsLoading) {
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
      <View style={{ marginBottom: 24 }}>
        <ThemedText type="label" style={{ marginBottom: 8 }}>Item</ThemedText>
        <View style={styles.pickerContainer}>
          {items?.map(i => (
            <Button
              key={i.id}
              title={i.name}
              variant={itemId === i.id ? 'primary' : 'secondary'}
              onPress={() => {
                setItemId(i.id);
                if (!i.unitsPerCase) setIsCaseMode(false);
              }}
              style={styles.chip}
              size="sm"
            />
          ))}
        </View>
      </View>

      <View style={{ marginBottom: 24 }}>
        <ThemedText type="label" style={{ marginBottom: 8 }}>Location</ThemedText>
        <View style={styles.pickerContainer}>
          {locations?.map(l => (
            <Button
              key={l.id}
              title={l.name}
              variant={locationId === l.id ? 'primary' : 'secondary'}
              onPress={() => setLocationId(l.id)}
              style={styles.chip}
              size="sm"
            />
          ))}
        </View>
      </View>

      {unitsPerCase ? (
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 16 }}>
          <Button
            title="Single units"
            variant={!isCaseMode ? 'primary' : 'secondary'}
            onPress={() => setIsCaseMode(false)}
            style={{ flex: 1 }}
            size="sm"
          />
          <Button
            title="Cases"
            variant={isCaseMode ? 'primary' : 'secondary'}
            onPress={() => setIsCaseMode(true)}
            style={{ flex: 1 }}
            size="sm"
          />
        </View>
      ) : null}

      <Input
        label={isCaseMode ? "Quantity (Cases)" : "Quantity"}
        value={quantity}
        onChangeText={setQuantity}
        placeholder="0"
        keyboardType="numeric"
      />
      {isCaseMode && unitsPerCase && quantity ? (
        <ThemedText type="caption" color={colors.mutedForeground} style={{ marginTop: -12, marginBottom: 16, marginLeft: 4 }}>
          {quantity} case{quantity !== '1' ? 's' : ''} = {parseFloat(quantity) * unitsPerCase} {selectedItem?.unit || 'units'}
        </ThemedText>
      ) : null}
      
      <View style={{ marginBottom: 8 }}>
        <ThemedText type="label" style={{ marginBottom: 8 }}>Expiration Date (Optional)</ThemedText>
        <View style={[styles.pickerContainer, { marginBottom: 12 }]}>
          {EXPIRY_PRESETS.map(p => (
            <Button
              key={p.label}
              title={p.label}
              variant={expiresAt === p.date ? 'primary' : 'secondary'}
              onPress={() => {
                setExpiresDays('');
                setExpiresAt(expiresAt === p.date ? '' : p.date);
              }}
              style={styles.chip}
              size="sm"
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Input
            value={expiresDays}
            onChangeText={handleDaysChange}
            placeholder="Days (e.g. 45)"
            keyboardType="numeric"
            wrapperStyle={{ flex: 1, width: 'auto' }}
          />
          <Input
            value={expiresDays ? '' : expiresAt}
            onChangeText={handleDateChange}
            placeholder="Date: YYYY-MM-DD"
            wrapperStyle={{ flex: 2, width: 'auto' }}
          />
        </View>
        {expiresAt ? (
          <ThemedText type="caption" color={isValidDate(expiresAt) ? colors.mutedForeground : colors.destructive} style={{ marginTop: -12, marginLeft: 4 }}>
            {isValidDate(expiresAt)
              ? `Expires ${new Date(expiresAt + 'T12:00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}`
              : 'Enter a valid date as YYYY-MM-DD'}
          </ThemedText>
        ) : null}
      </View>

      <Button
        title="Add to Inventory"
        onPress={handleSave}
        disabled={saveDisabled}
        loading={addStock.isPending}
        fullWidth
        style={{ marginTop: 24 }}
      />
      {addStock.isError ? (
        <ThemedText type="caption" color={colors.destructive} style={{ marginTop: 8, marginLeft: 4 }}>
          Couldn't save: {addStock.error instanceof Error ? addStock.error.message : 'unknown error'}. Please try again.
        </ThemedText>
      ) : null}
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
