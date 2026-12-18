import React from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getListRecipesQueryKey,
  getListReportedRecipesQueryKey,
  useAdminBanUser,
  useAdminDismissReports,
  useAdminRemoveRecipe,
  useAdminRestoreRecipe,
  useAdminUnbanUser,
  getGetMeQueryKey,
  useGetMe,
  useListReportedRecipes,
  type ReportedRecipe,
} from '@workspace/api-client-react';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage, confirmAction } from '@/lib/recipes';

const REASON_LABEL: Record<string, string> = {
  spam: 'Spam',
  offensive: 'Offensive',
  unsafe: 'Unsafe advice',
  other: 'Other',
};

export default function ModerationScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch, isRefetching } = useListReportedRecipes({
    query: { queryKey: getListReportedRecipesQueryKey() },
  });

  const { data: me } = useGetMe({ query: { queryKey: getGetMeQueryKey() } });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: getListReportedRecipesQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope: 'public' }) });
  };
  const opts = { mutation: { onSuccess: refresh, onError: (e: unknown) => Alert.alert('Action failed', apiErrorMessage(e)) } };
  const remove = useAdminRemoveRecipe(opts);
  const restore = useAdminRestoreRecipe(opts);
  const dismiss = useAdminDismissReports(opts);
  const ban = useAdminBanUser(opts);
  const unban = useAdminUnbanUser(opts);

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
          title="Couldn't load reports"
          description={apiErrorMessage(error)}
          actionTitle="Try again"
          onAction={() => void refetch()}
        />
      </ThemedView>
    );
  }

  const renderItem = ({ item }: { item: ReportedRecipe }) => {
    const r = item.recipe;
    const busyId = (m: { isPending: boolean; variables?: { id: string } }, id: string) => m.isPending && m.variables?.id === id;
    return (
      <ThemedView variant="card" style={styles.card}>
        <Pressable
          onPress={() => router.push({ pathname: '/recipes/[id]', params: { id: r.id } })}
          style={styles.head}
          accessibilityRole="button"
          accessibilityLabel={`Open ${r.title}`}
        >
          {r.coverPhotoUrl ? (
            <Image source={{ uri: r.coverPhotoUrl }} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={[styles.cover, styles.center, { backgroundColor: colors.secondary }]}>
              <Feather name="image" size={20} color={colors.mutedForeground} />
            </View>
          )}
          <View style={styles.flex}>
            <ThemedText type="defaultSemiBold" numberOfLines={1}>{r.title}</ThemedText>
            <ThemedText type="caption" numberOfLines={1}>
              by {item.authorName}{item.authorBanned ? ' · banned' : ''}
            </ThemedText>
            <View style={styles.tags}>
              {r.isHidden && (
                <ThemedText type="caption" color={colors.destructive} style={{ fontWeight: '600' }}>Hidden</ThemedText>
              )}
              <ThemedText type="caption" color={item.openReportCount ? colors.destructive : colors.mutedForeground}>
                {item.openReportCount} open {item.openReportCount === 1 ? 'report' : 'reports'}
              </ThemedText>
            </View>
          </View>
          <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
        </Pressable>

        {item.reports.length > 0 && (
          <View style={[styles.reports, { borderTopColor: colors.border }]}>
            {item.reports.slice(0, 5).map((p, i) => (
              <ThemedText key={i} type="caption" numberOfLines={2}>
                <ThemedText type="caption" style={{ fontWeight: '600' }}>{REASON_LABEL[p.reason] ?? p.reason}</ThemedText>
                {p.details ? ` — ${p.details}` : ''}
              </ThemedText>
            ))}
          </View>
        )}

        <View style={styles.actions}>
          {r.isHidden ? (
            <Button title="Restore" size="sm" variant="outline" onPress={() => restore.mutate({ id: r.id })} loading={busyId(restore, r.id)} />
          ) : (
            <Button
              title="Remove"
              size="sm"
              variant="destructive"
              onPress={() =>
                confirmAction('Remove this recipe?', 'It disappears from the community, shares, and links. The author still sees it.', 'Remove', () =>
                  remove.mutate({ id: r.id }),
                )
              }
              loading={busyId(remove, r.id)}
            />
          )}
          {item.openReportCount > 0 && (
            <Button title="Dismiss" size="sm" variant="secondary" onPress={() => dismiss.mutate({ id: r.id })} loading={busyId(dismiss, r.id)} />
          )}
          {me?.isOwner && !r.isOwner &&
            (item.authorBanned ? (
              <Button title="Unban author" size="sm" variant="ghost" onPress={() => unban.mutate({ id: item.authorId })} loading={busyId(unban, item.authorId)} />
            ) : (
              <Button
                title="Ban author"
                size="sm"
                variant="ghost"
                onPress={() =>
                  confirmAction(
                    `Ban ${item.authorName}?`,
                    "All their recipes leave the community and stop working by link, and they can't share anymore.",
                    'Ban',
                    () => ban.mutate({ id: item.authorId }),
                  )
                }
                loading={busyId(ban, item.authorId)}
              />
            ))}
        </View>
      </ThemedView>
    );
  };

  return (
    <ThemedView style={styles.flex}>
      <FlatList
        data={data ?? []}
        keyExtractor={(x) => x.recipe.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 12 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
        ListEmptyComponent={
          <EmptyState
            icon={<Feather name="check-circle" size={32} color={colors.primary} />}
            title="Nothing to review"
            description="Reported and removed recipes show up here."
          />
        }
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  card: { padding: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cover: { width: 56, height: 56, borderRadius: 8 },
  tags: { flexDirection: 'row', gap: 10, marginTop: 2 },
  reports: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
