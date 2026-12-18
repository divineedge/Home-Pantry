import React, { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ListRecipesScope,
  getListRecipesQueryKey,
  useListRecipes,
  type RecipeSummary,
} from '@workspace/api-client-react';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage } from '@/lib/recipes';

const TABS: { key: ListRecipesScope; label: string }[] = [
  { key: 'mine', label: 'Mine' },
  { key: 'shared', label: 'Shared with me' },
  { key: 'public', label: 'Community' },
];

const EMPTY: Record<ListRecipesScope, { title: string; description: string }> = {
  mine: { title: 'No recipes yet', description: 'Save your favorite dishes with photos, then share them with friends and family.' },
  shared: { title: 'Nothing shared with you', description: 'When someone shares a recipe with your email, it shows up here.' },
  public: { title: 'The community feed is empty', description: 'Be the first to post a recipe for everyone to see.' },
};

export default function RecipesScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [scope, setScope] = useState<ListRecipesScope>('mine');
  const params = { scope };
  const { data, isLoading, isError, error, refetch, isRefetching } = useListRecipes(params, {
    query: { queryKey: getListRecipesQueryKey(params) },
  });

  const renderItem = ({ item }: { item: RecipeSummary }) => (
    <Pressable
      onPress={() => router.push({ pathname: '/recipes/[id]', params: { id: item.id } })}
      style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={item.title}
    >
      <ThemedView variant="card" style={styles.card}>
        {item.coverPhotoUrl ? (
          <Image source={{ uri: item.coverPhotoUrl, cacheKey: `cover-${item.id}-${item.updatedAt}` }} style={styles.cover} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.cover, styles.noCover, { backgroundColor: colors.secondary }]}>
            <Feather name="image" size={28} color={colors.mutedForeground} />
          </View>
        )}
        <View style={styles.cardBody}>
          <ThemedText type="defaultSemiBold" numberOfLines={1}>{item.title}</ThemedText>
          {item.description ? (
            <ThemedText type="caption" numberOfLines={2} style={{ marginTop: 2 }}>{item.description}</ThemedText>
          ) : null}
          <View style={styles.cardFooter}>
            <ThemedText type="caption" color={colors.mutedForeground} numberOfLines={1} style={{ flex: 1 }}>
              by {item.authorName}
            </ThemedText>
            {item.isOwner && item.isHidden ? (
              <View style={styles.badge}>
                <Feather name="eye-off" size={12} color={colors.destructive} />
                <ThemedText type="caption" color={colors.destructive}>Removed</ThemedText>
              </View>
            ) : item.isOwner && item.isPublic && (
              <View style={styles.badge}>
                <Feather name="globe" size={12} color={colors.primary} />
                <ThemedText type="caption" color={colors.primary}>Public</ThemedText>
              </View>
            )}
          </View>
        </View>
      </ThemedView>
    </Pressable>
  );

  return (
    <ThemedView style={styles.container}>
      <View style={[styles.segment, { backgroundColor: colors.secondary }]}>
        {TABS.map((t) => {
          const active = t.key === scope;
          return (
            <Pressable
              key={t.key}
              onPress={() => setScope(t.key)}
              style={[styles.segmentItem, active && { backgroundColor: colors.card }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <ThemedText type="caption" color={active ? colors.text : colors.mutedForeground} style={{ fontWeight: '600' }} numberOfLines={1}>
                {t.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
      ) : isError ? (
        <EmptyState
          icon={<Feather name="alert-circle" size={32} color={colors.destructive} />}
          title="Couldn't load recipes"
          description={apiErrorMessage(error)}
          actionTitle="Try again"
          onAction={() => void refetch()}
        />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(r) => r.id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 140, gap: 12 }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
          ListEmptyComponent={
            <EmptyState
              icon={<Feather name="book-open" size={32} color={colors.primary} />}
              title={EMPTY[scope].title}
              description={EMPTY[scope].description}
              actionTitle={scope === 'shared' ? undefined : 'Add a recipe'}
              onAction={scope === 'shared' ? undefined : () => router.push('/recipes/edit')}
            />
          }
        />
      )}

      <View style={[styles.fabWrap, { bottom: insets.bottom + 96 }]} pointerEvents="box-none">
        <Button
          title="New recipe"
          icon={<Feather name="plus" size={18} color={colors.primaryForeground} />}
          onPress={() => router.push('/recipes/edit')}
        />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', margin: 16, marginBottom: 0, padding: 4, borderRadius: 12 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 9 },
  card: { overflow: 'hidden', flexDirection: 'row' },
  cover: { width: 104, height: 104 },
  noCover: { alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, padding: 12, justifyContent: 'center' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fabWrap: { position: 'absolute', right: 16 },
});
