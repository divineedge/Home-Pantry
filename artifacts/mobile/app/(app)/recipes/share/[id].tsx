import React, { useState } from 'react';
import { ActivityIndicator, Platform, Share, StyleSheet, Switch, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getGetRecipeQueryKey,
  getListRecipeSharesQueryKey,
  getListRecipesQueryKey,
  useDisableRecipeLink,
  useEnableRecipeLink,
  useGetRecipe,
  useListRecipeShares,
  useShareRecipe,
  useUnshareRecipe,
  useUpdateRecipe,
  type Recipe,
} from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage } from '@/lib/recipes';

export default function ShareRecipeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [recipient, setRecipient] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { data: recipe, isLoading } = useGetRecipe(id, { query: { queryKey: getGetRecipeQueryKey(id) } });
  const { data: shares } = useListRecipeShares(id, { query: { queryKey: getListRecipeSharesQueryKey(id) } });

  const setRecipe = (r: Recipe) => {
    queryClient.setQueryData(getGetRecipeQueryKey(id), r);
    void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope: 'mine' }) });
    void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope: 'public' }) });
  };
  const onError = (e: unknown) => setError(apiErrorMessage(e));

  const shareRecipe = useShareRecipe({
    mutation: {
      onSuccess: (s) => {
        setRecipient('');
        setNotice(s.hasAccount ? `Shared with ${s.label}.` : `${s.label} isn't on Food Inventory yet. They'll see this recipe once they sign up with that email.`);
        void queryClient.invalidateQueries({ queryKey: getListRecipeSharesQueryKey(id) });
        void queryClient.invalidateQueries({ queryKey: getGetRecipeQueryKey(id) });
      },
      onError,
    },
  });
  const unshare = useUnshareRecipe({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListRecipeSharesQueryKey(id) });
        void queryClient.invalidateQueries({ queryKey: getGetRecipeQueryKey(id) });
      },
      onError,
    },
  });
  const updateRecipe = useUpdateRecipe({ mutation: { onSuccess: setRecipe, onError } });
  const enableLink = useEnableRecipeLink({ mutation: { onSuccess: setRecipe, onError } });
  const disableLink = useDisableRecipeLink({ mutation: { onSuccess: setRecipe, onError } });

  if (isLoading || !recipe) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </ThemedView>
    );
  }

  const togglePublic = (isPublic: boolean) => {
    setError(null);
    updateRecipe.mutate({
      id,
      data: {
        title: recipe.title,
        description: recipe.description,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        servings: recipe.servings,
        prepMinutes: recipe.prepMinutes,
        cookMinutes: recipe.cookMinutes,
        photoPaths: recipe.photos.map((p) => p.objectPath),
        isPublic,
      },
    });
  };

  const toggleLink = (on: boolean) => {
    setError(null);
    if (on) enableLink.mutate({ id });
    else disableLink.mutate({ id });
  };

  const sendLink = async () => {
    if (!recipe.shareUrl) return;
    const message = `${recipe.title} — a recipe on Food Inventory\n${recipe.shareUrl}`;
    if (Platform.OS === 'web') {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      if (nav?.share) {
        await nav.share({ title: recipe.title, text: `${recipe.title} — a recipe on Food Inventory`, url: recipe.shareUrl }).catch(() => undefined);
      } else if (nav?.clipboard) {
        await nav.clipboard.writeText(recipe.shareUrl);
        setNotice('Link copied to clipboard.');
      }
      return;
    }
    await Share.share(Platform.OS === 'ios' ? { message: `${recipe.title} — a recipe on Food Inventory`, url: recipe.shareUrl } : { message });
  };

  const addPerson = () => {
    setError(null);
    setNotice(null);
    if (!recipient.trim()) return;
    shareRecipe.mutate({ id, data: { recipient: recipient.trim() } });
  };

  return (
    <ThemedView style={styles.flex}>
      <KeyboardAwareScrollViewCompat contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}>
        {error && <ThemedText color={colors.destructive} style={{ marginBottom: 12 }}>{error}</ThemedText>}
        {notice && <ThemedText color={colors.primary} style={{ marginBottom: 12 }}>{notice}</ThemedText>}

        <ThemedText type="label" style={styles.label}>People</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          {(shares ?? []).map((s) => (
            <View key={s.id} style={[styles.row, { borderBottomColor: colors.border }]}>
              <Feather name={s.kind === 'username' ? 'at-sign' : s.hasAccount ? 'user' : 'mail'} size={18} color={colors.primary} />
              <View style={styles.flex}>
                <ThemedText numberOfLines={1}>{s.label}</ThemedText>
                {!s.hasAccount && <ThemedText type="caption">Will see it after signing up</ThemedText>}
              </View>
              <Button
                variant="ghost"
                icon={<Feather name="x" size={18} color={colors.destructive} />}
                onPress={() => unshare.mutate({ id, shareId: s.id })}
                loading={unshare.isPending && unshare.variables?.shareId === s.id}
                accessibilityLabel={`Stop sharing with ${s.label}`}
              />
            </View>
          ))}
          <View style={styles.addRow}>
            <Input
              placeholder="@username or email"
              value={recipient}
              onChangeText={setRecipient}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={addPerson}
              wrapperStyle={styles.emailField}
            />
            <Button title="Share" onPress={addPerson} disabled={!recipient.trim()} loading={shareRecipe.isPending} />
          </View>
          <ThemedText type="caption" style={{ marginTop: 8 }}>
            Sharing by username keeps both of your email addresses private.
          </ThemedText>
        </ThemedView>

        <ThemedText type="label" style={[styles.label, { marginTop: 24 }]}>Community</ThemedText>
        <ThemedView variant="card" style={[styles.card, styles.toggleRow]}>
          <Feather name="globe" size={18} color={colors.primary} />
          <View style={styles.flex}>
            <ThemedText type="defaultSemiBold">Post to community feed</ThemedText>
            <ThemedText type="caption">Every Food Inventory user can see and save it. Your username is shown, never your email.</ThemedText>
          </View>
          <Switch
            value={recipe.isPublic}
            onValueChange={togglePublic}
            disabled={updateRecipe.isPending}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </ThemedView>

        <ThemedText type="label" style={[styles.label, { marginTop: 24 }]}>Link</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          <View style={styles.toggleRow}>
            <Feather name="link" size={18} color={colors.primary} />
            <View style={styles.flex}>
              <ThemedText type="defaultSemiBold">Share with a link</ThemedText>
              <ThemedText type="caption">Anyone with the link can view it, even without the app. Turning it off breaks old links.</ThemedText>
            </View>
            <Switch
              value={Boolean(recipe.shareUrl)}
              onValueChange={toggleLink}
              disabled={enableLink.isPending || disableLink.isPending}
              trackColor={{ true: colors.primary, false: colors.border }}
            />
          </View>
          {recipe.shareUrl && (
            <View style={{ marginTop: 12, gap: 10 }}>
              <View style={[styles.urlBox, { backgroundColor: colors.secondary }]}>
                <ThemedText type="caption" color={colors.secondaryForeground} numberOfLines={1} selectable>
                  {recipe.shareUrl}
                </ThemedText>
              </View>
              <Button
                title="Send link"
                icon={<Feather name="send" size={16} color={colors.primaryForeground} />}
                onPress={() => void sendLink()}
                fullWidth
              />
            </View>
          )}
        </ThemedView>
      </KeyboardAwareScrollViewCompat>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  label: { marginBottom: 8 },
  card: { padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 10, marginBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  addRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  emailField: { flex: 1, width: 'auto', marginBottom: 0 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  urlBox: { padding: 10, borderRadius: 8 },
});
