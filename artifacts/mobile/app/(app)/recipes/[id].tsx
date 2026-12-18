import React from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getGetRecipeQueryKey,
  getListRecipesQueryKey,
  getListBlockedUsersQueryKey,
  useBlockRecipeAuthor,
  useDeleteRecipe,
  useGetRecipe,
  useLeaveSharedRecipe,
  useSaveRecipeCopy,
} from '@workspace/api-client-react';
import { RecipeView } from '@/components/RecipeView';
import { EmptyState } from '@/components/EmptyState';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage, confirmAction } from '@/lib/recipes';

export default function RecipeDetailScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();

  const { data: recipe, isLoading, isError, error, refetch } = useGetRecipe(id, {
    query: { queryKey: getGetRecipeQueryKey(id) },
  });

  const invalidateLists = () => {
    for (const scope of ['mine', 'shared', 'public'] as const) {
      void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope }) });
    }
  };

  const deleteRecipe = useDeleteRecipe({
    mutation: {
      onSuccess: () => {
        invalidateLists();
        router.back();
      },
      onError: (e) => Alert.alert("Couldn't delete", apiErrorMessage(e)),
    },
  });

  const saveCopy = useSaveRecipeCopy({
    mutation: {
      onSuccess: (copy) => {
        invalidateLists();
        router.replace({ pathname: '/recipes/[id]', params: { id: copy.id } });
      },
      onError: (e) => Alert.alert("Couldn't save", apiErrorMessage(e)),
    },
  });

  const leaveShared = useLeaveSharedRecipe({
    mutation: {
      onSuccess: () => {
        invalidateLists();
        router.back();
      },
      onError: (e) => Alert.alert("Couldn't remove", apiErrorMessage(e)),
    },
  });

  const blockAuthor = useBlockRecipeAuthor({
    mutation: {
      onSuccess: () => {
        invalidateLists();
        void queryClient.invalidateQueries({ queryKey: getListBlockedUsersQueryKey() });
        router.back();
      },
      onError: (e) => Alert.alert("Couldn't block", apiErrorMessage(e)),
    },
  });

  const confirmDelete = () =>
    confirmAction('Delete recipe?', 'People you shared it with will lose access.', 'Delete', () =>
      deleteRecipe.mutate({ id }),
    );

  const confirmLeave = () =>
    confirmAction('Remove from your list?', "You won't see this recipe anymore unless it's shared with you again.", 'Remove', () =>
      leaveShared.mutate({ id }),
    );

  if (isLoading) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </ThemedView>
    );
  }

  if (isError || !recipe) {
    return (
      <ThemedView style={styles.flex}>
        <Stack.Screen options={{ title: 'Recipe' }} />
        <EmptyState
          icon={<Feather name="alert-circle" size={32} color={colors.destructive} />}
          title="Recipe unavailable"
          description={apiErrorMessage(error, 'This recipe may have been deleted or is no longer shared with you.')}
          actionTitle="Try again"
          onAction={() => void refetch()}
        />
      </ThemedView>
    );
  }

  const sharingSummary = [
    recipe.isPublic ? 'In the community feed' : null,
    recipe.sharedWithCount > 0 ? `Shared with ${recipe.sharedWithCount} ${recipe.sharedWithCount === 1 ? 'person' : 'people'}` : null,
    recipe.shareUrl ? 'Link sharing on' : null,
  ].filter(Boolean).join(' · ') || 'Private — only you can see this';

  const footer = recipe.isOwner ? (
    <View style={styles.actions}>
      <View style={[styles.statusRow, { backgroundColor: colors.secondary }]}>
        <Feather name={recipe.isPublic || recipe.sharedWithCount || recipe.shareUrl ? 'users' : 'lock'} size={14} color={colors.secondaryForeground} />
        <ThemedText type="caption" color={colors.secondaryForeground} style={{ flex: 1 }}>{sharingSummary}</ThemedText>
      </View>
      <View style={styles.buttonRow}>
        <Button
          title="Share"
          icon={<Feather name="share-2" size={16} color={colors.primaryForeground} />}
          onPress={() => router.push({ pathname: '/recipes/share/[id]', params: { id: recipe.id } })}
          style={styles.flex}
        />
        <Button
          title="Edit"
          variant="outline"
          icon={<Feather name="edit-2" size={16} color={colors.primary} />}
          onPress={() => router.push({ pathname: '/recipes/edit', params: { id: recipe.id } })}
          style={styles.flex}
        />
      </View>
    </View>
  ) : (
    <View style={styles.actions}>
      <Button
        title="Save to my recipes"
        icon={<Feather name="bookmark" size={16} color={colors.primaryForeground} />}
        onPress={() => saveCopy.mutate({ id: recipe.id })}
        loading={saveCopy.isPending}
        fullWidth
      />
    </View>
  );

  const confirmBlock = () =>
    confirmAction(
      `Block ${recipe.authorName}?`,
      "You won't see each other's recipes, and they can't share with you. They won't be told. You can unblock them in Settings.",
      'Block',
      () => blockAuthor.mutate({ id }),
    );

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: recipe.title }} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        {recipe.isOwner && recipe.isHidden && (
          <View style={[styles.hiddenBanner, { backgroundColor: colors.destructive + '1A' }]}>
            <Feather name="eye-off" size={16} color={colors.destructive} />
            <ThemedText type="caption" color={colors.destructive} style={styles.flex}>
              Removed from the community after reports. Only you can see it now.
            </ThemedText>
          </View>
        )}
        <RecipeView recipe={recipe} footer={footer} />
        {!recipe.isOwner && (
          <View style={styles.moreActions}>
            {recipe.isSharedWithMe && (
              <Button
                title="Remove from my list"
                variant="ghost"
                size="sm"
                icon={<Feather name="minus-circle" size={16} color={colors.mutedForeground} />}
                onPress={confirmLeave}
                loading={leaveShared.isPending}
              />
            )}
            <Button
              title="Report recipe"
              variant="ghost"
              size="sm"
              icon={<Feather name="flag" size={16} color={colors.mutedForeground} />}
              onPress={() => router.push({ pathname: '/recipes/report/[id]', params: { id: recipe.id } })}
            />
            <Button
              title={`Block ${recipe.authorName}`}
              variant="ghost"
              size="sm"
              icon={<Feather name="slash" size={16} color={colors.destructive} />}
              onPress={confirmBlock}
              loading={blockAuthor.isPending}
            />
          </View>
        )}
        {recipe.isOwner && (
          <View style={{ paddingHorizontal: 20 }}>
            <Button
              title="Delete recipe"
              variant="ghost"
              icon={<Feather name="trash-2" size={16} color={colors.destructive} />}
              onPress={confirmDelete}
              loading={deleteRecipe.isPending}
              style={{ marginTop: 12 }}
            />
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  actions: { marginTop: 20, gap: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10 },
  buttonRow: { flexDirection: 'row', gap: 12 },
  hiddenBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 16, marginBottom: 0, padding: 12, borderRadius: 10 },
  moreActions: { paddingHorizontal: 20, marginTop: 16, alignItems: 'center', gap: 4 },
});
