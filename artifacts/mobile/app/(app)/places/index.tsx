import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, Alert, Platform } from 'react-native';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useColors } from '@/hooks/useColors';
import { 
  useListHouses, 
  useCreateHouse,
  useDeleteHouse,
  useListLocations,
  useCreateLocation,
  useDeleteLocation,
  getListHousesQueryKey,
  getListLocationsQueryKey,
  getListStockQueryKey,
  getGetSummaryQueryKey,
  getListAlertsQueryKey
} from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';

export default function PlacesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const { data: houses, isLoading: housesLoading } = useListHouses({ query: { queryKey: getListHousesQueryKey() } });
  const { data: locations, isLoading: locationsLoading } = useListLocations({}, { query: { queryKey: getListLocationsQueryKey() } });

  const [newHouseName, setNewHouseName] = useState('');
  const [newLocName, setNewLocName] = useState('');
  const [newLocHouseId, setNewLocHouseId] = useState('');
  const [newLocKind, setNewLocKind] = useState<'storage' | 'final'>('storage');
  
  const createHouse = useCreateHouse({
    mutation: {
      onSuccess: () => {
        setNewHouseName('');
        queryClient.invalidateQueries({ queryKey: getListHousesQueryKey() });
      }
    }
  });

  const deleteHouse = useDeleteHouse({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListHousesQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListLocationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListStockQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
      }
    }
  });

  const createLocation = useCreateLocation({
    mutation: {
      onSuccess: () => {
        setNewLocName('');
        setNewLocHouseId('');
        queryClient.invalidateQueries({ queryKey: getListLocationsQueryKey() });
      }
    }
  });

  const deleteLocation = useDeleteLocation({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListLocationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListStockQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListAlertsQueryKey() });
      }
    }
  });

  const handleCreateHouse = () => {
    if (newHouseName.trim()) {
      createHouse.mutate({ data: { name: newHouseName.trim() } });
    }
  };

  const handleCreateLocation = () => {
    if (newLocName.trim() && newLocHouseId) {
      createLocation.mutate({ data: { name: newLocName.trim(), houseId: newLocHouseId, kind: newLocKind } });
    }
  };

  if (housesLoading || locationsLoading) {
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
        <ThemedText type="label" style={styles.label}>Houses</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          {houses?.map((house, idx) => (
            <View key={house.id}>
              <View style={styles.row}>
                <Feather name="home" size={20} color={colors.primary} style={{ marginRight: 16 }} />
                <ThemedText type="defaultSemiBold" style={{ flex: 1 }}>{house.name}</ThemedText>
                <Button 
                  variant="ghost" 
                  icon={<Feather name="trash-2" size={20} color={colors.destructive} />}
                  onPress={() => deleteHouse.mutate({ id: house.id })}
                />
              </View>
              {idx < houses.length - 1 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
            </View>
          ))}
          
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          
          <View style={styles.addRow}>
            <Input
              placeholder="New house name"
              value={newHouseName}
              onChangeText={setNewHouseName}
              wrapperStyle={{ flex: 1, width: 'auto', marginBottom: 0 }}
              containerStyle={{ height: 44 }}
            />
            <Button
              title="Add"
              onPress={handleCreateHouse}
              disabled={!newHouseName}
              loading={createHouse.isPending}
              style={{ marginLeft: 12, height: 44 }}
            />
          </View>
        </ThemedView>
      </View>

      <View style={styles.section}>
        <ThemedText type="label" style={styles.label}>Storage Locations</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          {locations?.map((loc, idx) => {
            const house = houses?.find(h => h.id === loc.houseId);
            return (
              <View key={loc.id}>
                <View style={styles.row}>
                  <Feather name="map-pin" size={20} color={colors.primary} style={{ marginRight: 16 }} />
                  <View style={{ flex: 1 }}>
                    <ThemedText type="defaultSemiBold">{loc.name}</ThemedText>
                    <ThemedText type="caption" color={colors.mutedForeground}>{house?.name} • {loc.kind}</ThemedText>
                  </View>
                  <Button 
                    variant="ghost" 
                    icon={<Feather name="trash-2" size={20} color={colors.destructive} />}
                    onPress={() => deleteLocation.mutate({ id: loc.id })}
                  />
                </View>
                {idx < locations.length - 1 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
              </View>
            );
          })}
          
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          
          <View style={{ padding: 16 }}>
            <Input
              placeholder="New location name"
              value={newLocName}
              onChangeText={setNewLocName}
            />
            <View style={styles.pickerContainer}>
              {houses?.map(h => (
                <Button
                  key={h.id}
                  title={h.name}
                  variant={newLocHouseId === h.id ? 'primary' : 'secondary'}
                  onPress={() => setNewLocHouseId(h.id)}
                  style={styles.chip}
                  size="sm"
                />
              ))}
            </View>
            
            <ThemedText type="caption" style={{ marginTop: 12, marginBottom: 8, marginLeft: 4 }}>Location type</ThemedText>
            <View style={styles.pickerContainer}>
               <Button
                  title="Backstock"
                  variant={newLocKind === 'storage' ? 'primary' : 'secondary'}
                  onPress={() => setNewLocKind('storage')}
                  style={styles.chip}
                  size="sm"
                />
                 <Button
                  title="Everyday use"
                  variant={newLocKind === 'final' ? 'primary' : 'secondary'}
                  onPress={() => setNewLocKind('final')}
                  style={styles.chip}
                  size="sm"
                />
            </View>
            <ThemedText type="caption" color={colors.mutedForeground} style={{ marginTop: 8, marginLeft: 4 }}>
              {newLocKind === 'storage'
                ? 'Backstock (freezer, storage room): warns you when supplies run low.'
                : 'Everyday use (pantry, kitchen fridge): estimates when things will run out based on how fast you use them.'}
            </ThemedText>

            <Button
              title="Add Location"
              onPress={handleCreateLocation}
              disabled={!newLocName || !newLocHouseId}
              loading={createLocation.isPending}
              fullWidth
              style={{ marginTop: 16 }}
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
  },
  pickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderRadius: 20,
  }
});
