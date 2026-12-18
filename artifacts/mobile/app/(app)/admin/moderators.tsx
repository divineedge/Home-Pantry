import React, { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getListModeratorsQueryKey,
  useAddModerator,
  useListModerators,
  useRemoveModerator,
} from '@workspace/api-client-react';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage, confirmAction } from '@/lib/recipes';

export default function ModeratorsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [recipient, setRecipient] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useListModerators({
    query: { queryKey: getListModeratorsQueryKey() },
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: getListModeratorsQueryKey() });
  const add = useAddModerator({
    mutation: {
      onSuccess: () => {
        setRecipient('');
        setAddError(null);
        refresh();
      },
      onError: (e) => setAddError(apiErrorMessage(e)),
    },
  });
  const remove = useRemoveModerator({
    mutation: { onSuccess: refresh, onError: (e) => Alert.alert("Couldn't remove", apiErrorMessage(e)) },
  });

  if (isLoading) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </ThemedView>
    );
  }
  if (isError) {
    return (
      <ThemedView style={styles.flex}>
        <EmptyState
          icon={<Feather name="alert-circle" size={32} color={colors.destructive} />}
          title="Couldn't load"
          description={apiErrorMessage(error)}
          actionTitle="Try again"
          onAction={() => void refetch()}
        />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.flex}>
      <FlatList
        data={data ?? []}
        keyExtractor={(m) => m.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40, gap: 10 }}
        ListHeaderComponent={
          <View style={{ gap: 8, marginBottom: 8 }}>
            <ThemedText type="caption">
              Moderators can review reports and remove or restore recipes. Only you can ban accounts or change moderators.
            </ThemedText>
            <View style={styles.addRow}>
              <Input
                placeholder="@username or email"
                value={recipient}
                onChangeText={(t) => {
                  setRecipient(t);
                  setAddError(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                wrapperStyle={{ flex: 1, width: 'auto', marginBottom: 0 }}
                accessibilityLabel="Moderator username or email"
              />
              <Button
                title="Add"
                onPress={() => add.mutate({ data: { recipient: recipient.trim() } })}
                disabled={!recipient.trim()}
                loading={add.isPending}
                style={{ marginLeft: 12, height: 52 }}
              />
            </View>
            {addError && (
              <ThemedText type="caption" color={colors.destructive}>{addError}</ThemedText>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <ThemedView variant="card" style={styles.row}>
            <Feather name="shield" size={18} color={colors.primary} />
            <View style={styles.flex}>
              <ThemedText type="defaultSemiBold" numberOfLines={1}>{item.name}</ThemedText>
              {item.name !== item.email && (
                <ThemedText type="caption" numberOfLines={1}>{item.email}</ThemedText>
              )}
            </View>
            <Button
              title="Remove"
              size="sm"
              variant="outline"
              onPress={() =>
                confirmAction(`Remove ${item.name}?`, 'They lose access to the moderation screen.', 'Remove', () =>
                  remove.mutate({ id: item.id }),
                )
              }
              loading={remove.isPending && remove.variables?.id === item.id}
            />
          </ThemedView>
        )}
        ListEmptyComponent={
          <EmptyState
            icon={<Feather name="users" size={32} color={colors.primary} />}
            title="No moderators yet"
            description="Add someone who already has an account to help review reports."
          />
        }
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
});
