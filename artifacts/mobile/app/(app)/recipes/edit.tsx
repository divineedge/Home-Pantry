import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  getGetRecipeQueryKey,
  getListRecipesQueryKey,
  useCreateRecipe,
  useGetRecipe,
  useUpdateRecipe,
} from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage, pickRecipePhoto, uploadRecipePhoto } from '@/lib/recipes';

const MAX_PHOTOS = 6;

type PhotoDraft = { key: string; uri: string; objectPath: string | null; uploading: boolean };

function toLines(text: string): string[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean);
}

function toNumber(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export default function EditRecipeScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isEdit = Boolean(id);

  const { data: existing, isLoading } = useGetRecipe(id ?? '', {
    query: { queryKey: getGetRecipeQueryKey(id ?? ''), enabled: isEdit },
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [ingredients, setIngredients] = useState('');
  const [steps, setSteps] = useState('');
  const [servings, setServings] = useState('');
  const [prep, setPrep] = useState('');
  const [cook, setCook] = useState('');
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!isEdit);

  useEffect(() => {
    if (!existing || loaded) return;
    setTitle(existing.title);
    setDescription(existing.description ?? '');
    setIngredients(existing.ingredients.join('\n'));
    setSteps(existing.steps.join('\n'));
    setServings(existing.servings ? String(existing.servings) : '');
    setPrep(existing.prepMinutes ? String(existing.prepMinutes) : '');
    setCook(existing.cookMinutes ? String(existing.cookMinutes) : '');
    setPhotos(existing.photos.map((p) => ({ key: p.id, uri: p.url, objectPath: p.objectPath, uploading: false })));
    setLoaded(true);
  }, [existing, loaded]);

  const onSaved = (recipeId: string) => {
    void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope: 'mine' }) });
    void queryClient.invalidateQueries({ queryKey: getListRecipesQueryKey({ scope: 'public' }) });
    void queryClient.invalidateQueries({ queryKey: getGetRecipeQueryKey(recipeId) });
    if (isEdit) router.back();
    else router.replace({ pathname: '/recipes/[id]', params: { id: recipeId } });
  };

  const createRecipe = useCreateRecipe({
    mutation: { onSuccess: (r) => onSaved(r.id), onError: (e) => setError(apiErrorMessage(e)) },
  });
  const updateRecipe = useUpdateRecipe({
    mutation: { onSuccess: (r) => onSaved(r.id), onError: (e) => setError(apiErrorMessage(e)) },
  });

  const addPhoto = async (source: 'library' | 'camera') => {
    setError(null);
    try {
      const asset = await pickRecipePhoto(source);
      if (!asset) return;
      const key = `${Date.now()}-${Math.random()}`;
      setPhotos((prev) => [...prev, { key, uri: asset.uri, objectPath: null, uploading: true }]);
      try {
        const objectPath = await uploadRecipePhoto(asset);
        setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, objectPath, uploading: false } : p)));
      } catch (e) {
        setPhotos((prev) => prev.filter((p) => p.key !== key));
        setError(apiErrorMessage(e, 'Photo upload failed. Please try again.'));
      }
    } catch (e) {
      setError(apiErrorMessage(e));
    }
  };

  const choosePhotoSource = () => {
    if (Platform.OS === 'web') {
      void addPhoto('library');
      return;
    }
    Alert.alert('Add a photo', undefined, [
      { text: 'Take photo', onPress: () => void addPhoto('camera') },
      { text: 'Choose from library', onPress: () => void addPhoto('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const uploading = photos.some((p) => p.uploading);
  const saving = createRecipe.isPending || updateRecipe.isPending;

  const save = () => {
    setError(null);
    if (!title.trim()) {
      setError('Give your recipe a title.');
      return;
    }
    const body = {
      title: title.trim(),
      description: description.trim() || null,
      ingredients: toLines(ingredients),
      steps: toLines(steps),
      servings: toNumber(servings),
      prepMinutes: toNumber(prep),
      cookMinutes: toNumber(cook),
      photoPaths: photos.map((p) => p.objectPath).filter((p): p is string => Boolean(p)),
      isPublic: existing?.isPublic ?? false,
    };
    if (isEdit && id) updateRecipe.mutate({ id, data: body });
    else createRecipe.mutate({ data: body });
  };

  if (isEdit && (isLoading || !loaded)) {
    return (
      <ThemedView style={[styles.flex, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.flex}>
      <Stack.Screen options={{ title: isEdit ? 'Edit Recipe' : 'New Recipe' }} />
      <KeyboardAwareScrollViewCompat contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}>
        <ThemedText type="label" style={styles.label}>Photos</ThemedText>
        <View style={styles.photoRow}>
          {photos.map((p) => (
            <View key={p.key} style={styles.thumbWrap}>
              <Image source={{ uri: p.uri }} style={[styles.thumb, { backgroundColor: colors.secondary }]} contentFit="cover" />
              {p.uploading ? (
                <View style={styles.thumbOverlay}><ActivityIndicator color="#fff" /></View>
              ) : (
                <Pressable
                  onPress={() => setPhotos((prev) => prev.filter((x) => x.key !== p.key))}
                  style={styles.remove}
                  accessibilityLabel="Remove photo"
                  hitSlop={8}
                >
                  <Feather name="x" size={14} color="#fff" />
                </Pressable>
              )}
            </View>
          ))}
          {photos.length < MAX_PHOTOS && (
            <Pressable
              onPress={choosePhotoSource}
              style={[styles.thumb, styles.addPhoto, { borderColor: colors.border }]}
              accessibilityRole="button"
              accessibilityLabel="Add photo"
            >
              <Feather name="camera" size={22} color={colors.primary} />
              <ThemedText type="caption" color={colors.primary}>Add</ThemedText>
            </Pressable>
          )}
        </View>

        <Input label="Title" value={title} onChangeText={setTitle} placeholder="Grandma's chili" maxLength={120} />
        <Input
          label="Description"
          value={description}
          onChangeText={setDescription}
          placeholder="What makes it special?"
          multiline
          containerStyle={styles.multiContainer}
          style={styles.multiline}
        />
        <View style={styles.numRow}>
          <Input label="Serves" value={servings} onChangeText={setServings} keyboardType="number-pad" placeholder="4" wrapperStyle={styles.numField} />
          <Input label="Prep (min)" value={prep} onChangeText={setPrep} keyboardType="number-pad" placeholder="15" wrapperStyle={styles.numField} />
          <Input label="Cook (min)" value={cook} onChangeText={setCook} keyboardType="number-pad" placeholder="45" wrapperStyle={styles.numField} />
        </View>
        <Input
          label="Ingredients (one per line)"
          value={ingredients}
          onChangeText={setIngredients}
          placeholder={'1 lb ground beef\n1 can kidney beans'}
          multiline
          containerStyle={styles.multiContainer}
          style={styles.multilineTall}
        />
        <Input
          label="Steps (one per line)"
          value={steps}
          onChangeText={setSteps}
          placeholder={'Brown the beef.\nAdd beans and simmer 30 minutes.'}
          multiline
          containerStyle={styles.multiContainer}
          style={styles.multilineTall}
        />

        {error && (
          <ThemedText color={colors.destructive} style={{ marginBottom: 12 }}>{error}</ThemedText>
        )}
        <Button
          title={uploading ? 'Uploading photo…' : isEdit ? 'Save changes' : 'Save recipe'}
          onPress={save}
          loading={saving}
          disabled={uploading}
          fullWidth
        />
        {!isEdit && (
          <ThemedText type="caption" align="center" style={{ marginTop: 12 }}>
            Recipes are private until you share them.
          </ThemedText>
        )}
      </KeyboardAwareScrollViewCompat>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  label: { marginBottom: 8 },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  thumbWrap: { position: 'relative' },
  thumb: { width: 88, height: 88, borderRadius: 12 },
  thumbOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  addPhoto: { borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 2 },
  multiContainer: { height: 'auto', alignItems: 'stretch' },
  numField: { flex: 1, width: 'auto' },
  multiline: { height: 'auto', paddingBottom: 12, minHeight: 72, textAlignVertical: 'top', paddingTop: 12 },
  multilineTall: { height: 'auto', paddingBottom: 12, minHeight: 120, textAlignVertical: 'top', paddingTop: 12 },
  numRow: { flexDirection: 'row', gap: 10 },
});
