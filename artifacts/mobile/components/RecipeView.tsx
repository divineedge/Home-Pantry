import React from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import type { Recipe } from '@workspace/api-client-react';
import { ThemedText } from '@/components/ThemedText';
import { useColors } from '@/hooks/useColors';
import { formatRecipeMeta } from '@/lib/recipes';

export function RecipeView({ recipe, footer }: { recipe: Recipe; footer?: React.ReactNode }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const photoWidth = Math.min(width, 640);
  const [page, setPage] = React.useState(0);
  const meta = formatRecipeMeta(recipe);

  return (
    <View>
      {recipe.photos.length > 0 ? (
        <View>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / photoWidth))}
          >
            {recipe.photos.map((p) => (
              <Image
                key={p.id}
                source={{ uri: p.url, cacheKey: p.objectPath }}
                style={{ width: photoWidth, height: photoWidth * 0.75, backgroundColor: colors.secondary }}
                contentFit="cover"
                transition={150}
                accessibilityLabel={`Photo of ${recipe.title}`}
              />
            ))}
          </ScrollView>
          {recipe.photos.length > 1 && (
            <View style={styles.dots}>
              {recipe.photos.map((p, i) => (
                <View
                  key={p.id}
                  style={[styles.dot, { backgroundColor: i === page ? '#FFFFFF' : 'rgba(255,255,255,0.5)' }]}
                />
              ))}
            </View>
          )}
        </View>
      ) : (
        <View style={[styles.noPhoto, { backgroundColor: colors.secondary }]}>
          <Feather name="image" size={36} color={colors.mutedForeground} />
        </View>
      )}

      <View style={styles.body}>
        <ThemedText type="title">{recipe.title}</ThemedText>
        <ThemedText color={colors.mutedForeground} style={{ marginTop: 4 }}>
          by {recipe.authorName}
        </ThemedText>

        {meta.length > 0 && (
          <View style={styles.metaRow}>
            {meta.map((m) => (
              <View key={m} style={[styles.chip, { backgroundColor: colors.secondary }]}>
                <ThemedText type="caption" color={colors.secondaryForeground}>{m}</ThemedText>
              </View>
            ))}
          </View>
        )}

        {recipe.description ? <ThemedText style={{ marginTop: 16 }}>{recipe.description}</ThemedText> : null}

        {footer}

        {recipe.ingredients.length > 0 && (
          <>
            <ThemedText type="subtitle" style={styles.heading}>Ingredients</ThemedText>
            {recipe.ingredients.map((ing, i) => (
              <View key={`${i}-${ing}`} style={styles.listRow}>
                <View style={[styles.bullet, { backgroundColor: colors.primary }]} />
                <ThemedText style={{ flex: 1 }}>{ing}</ThemedText>
              </View>
            ))}
          </>
        )}

        {recipe.steps.length > 0 && (
          <>
            <ThemedText type="subtitle" style={styles.heading}>Steps</ThemedText>
            {recipe.steps.map((step, i) => (
              <View key={`${i}-${step}`} style={styles.listRow}>
                <View style={[styles.stepNum, { backgroundColor: colors.primary }]}>
                  <ThemedText type="caption" color={colors.primaryForeground} style={{ fontWeight: '700' }}>
                    {i + 1}
                  </ThemedText>
                </View>
                <ThemedText style={{ flex: 1 }}>{step}</ThemedText>
              </View>
            ))}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  noPhoto: { height: 160, alignItems: 'center', justifyContent: 'center' },
  dots: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  body: { padding: 20 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  heading: { marginTop: 24, marginBottom: 8 },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 9 },
  stepNum: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 0 },
});
