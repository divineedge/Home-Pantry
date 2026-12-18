import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getGetSharedRecipeQueryKey,
  getListRecipesQueryKey,
  useGetSharedRecipe,
  useSaveSharedRecipe,
} from '@workspace/api-client-react';
import { RecipeView } from '@/components/RecipeView';
import { EmptyState } from '@/components/EmptyState';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage } from '@/lib/recipes';

// Opened from an off-app share link (pantrymanager://shared/<token>).
// Viewable without signing in; saving a copy requires an account.
export default function SharedRecipeScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { isSignedIn } = useAuth();
  const { token } = useLocalSearchParams<{ token: string }>();

  const { data: recipe, isLoading, isError, error } = useGetSharedRecipe(token, {
    query: { queryKey: getGetSharedRecipeQueryKey(token) },
  });

  const save = useSaveSharedRecipe({
    mutation: {
      onSuccess: (copy) => {
        void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope: 'mine' }) });
        router.replace({ pathname: '/recipes/[id]', params: { id: copy.id } });
      },
    },
  });

  const goHome = () => router.replace(isSignedIn ? '/(app)/(tabs)/recipes' : '/(auth)/sign-in');

  if (isLoading) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <Stack.Screen options={{ headerShown: true, title: 'Recipe' }} />
        <ActivityIndicator color={colors.primary} />
      </ThemedView>
    );
  }

  if (isError || !recipe) {
    return (
      <ThemedView style={styles.flex}>
        <Stack.Screen options={{ headerShown: true, title: 'Recipe' }} />
        <EmptyState
          icon={<Feather name="link-2" size={32} color={colors.mutedForeground} />}
          title="This link isn't active"
          description={apiErrorMessage(error, 'The owner may have turned off sharing for this recipe.')}
          actionTitle={isSignedIn ? 'Go to my recipes' : 'Sign in'}
          onAction={goHome}
        />
      </ThemedView>
    );
  }

  const footer = (
    <View style={{ marginTop: 20, gap: 8 }}>
      {recipe.isOwner ? (
        <Button title="Open my recipe" onPress={() => router.replace({ pathname: '/recipes/[id]', params: { id: recipe.id } })} fullWidth />
      ) : isSignedIn ? (
        <Button
          title="Save to my recipes"
          icon={<Feather name="bookmark" size={16} color={colors.primaryForeground} />}
          onPress={() => save.mutate({ token })}
          loading={save.isPending}
          fullWidth
        />
      ) : (
        <>
          <Button title="Sign in to save this recipe" onPress={() => router.push('/(auth)/sign-in')} fullWidth />
          <ThemedText type="caption" align="center">Free account. Keep recipes, track your pantry, and share with friends.</ThemedText>
        </>
      )}
      {save.isError && <ThemedText color={colors.destructive}>{apiErrorMessage(save.error)}</ThemedText>}
    </View>
  );

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ headerShown: true, title: recipe.title }} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        <RecipeView recipe={recipe} footer={footer} />
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
