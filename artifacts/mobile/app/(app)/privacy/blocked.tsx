import React from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getListBlockedUsersQueryKey,
  getListRecipesQueryKey,
  useListBlockedUsers,
  useUnblockUser,
} from '@workspace/api-client-react';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage } from '@/lib/recipes';

export default function BlockedPeopleScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useListBlockedUsers({
    query: { queryKey: getListBlockedUsersQueryKey() },
  });
  const unblock = useUnblockUser({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListBlockedUsersQueryKey() });
        for (const scope of ['shared', 'public'] as const) {
          void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope }) });
        }
      },
      onError: (e) => Alert.alert("Couldn't unblock", apiErrorMessage(e)),
    },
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
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40, gap: 10 }}
        ListHeaderComponent={
          <ThemedText type="caption" style={{ marginBottom: 6 }}>
            You and the people you block can't see each other's recipes or share with each other. They aren't told.
          </ThemedText>
        }
        renderItem={({ item }) => (
          <ThemedView variant="card" style={styles.row}>
            <Feather name="slash" size={18} color={colors.destructive} />
            <ThemedText type="defaultSemiBold" style={styles.flex} numberOfLines={1}>{item.name}</ThemedText>
            <Button
              title="Unblock"
              size="sm"
              variant="outline"
              onPress={() => unblock.mutate({ id: item.id })}
              loading={unblock.isPending && unblock.variables?.id === item.id}
            />
          </ThemedView>
        )}
        ListEmptyComponent={
          <EmptyState
            icon={<Feather name="shield" size={32} color={colors.primary} />}
            title="No one blocked"
            description="To block someone, open one of their recipes and tap Block."
          />
        }
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
});
