import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReportInputReason, useReportRecipe } from '@workspace/api-client-react';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { useColors } from '@/hooks/useColors';
import { apiErrorMessage } from '@/lib/recipes';

const REASONS: { key: ReportInputReason; label: string; hint: string }[] = [
  { key: 'spam', label: 'Spam or advertising', hint: 'Not a real recipe, or selling something' },
  { key: 'offensive', label: 'Offensive or hateful', hint: 'Abusive words or images' },
  { key: 'unsafe', label: 'Unsafe food advice', hint: 'Could make someone sick or hurt' },
  { key: 'other', label: 'Something else', hint: 'Tell us below' },
];

export default function ReportRecipeScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [reason, setReason] = useState<ReportInputReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const report = useReportRecipe({
    mutation: { onSuccess: () => setDone(true), onError: (e) => setError(apiErrorMessage(e)) },
  });

  if (done) {
    return (
      <ThemedView style={[styles.flex, styles.center, { padding: 32 }]}>
        <Feather name="check-circle" size={40} color={colors.primary} />
        <ThemedText type="subtitle" align="center" style={{ marginTop: 16 }}>Thanks for letting us know</ThemedText>
        <ThemedText align="center" color={colors.mutedForeground} style={{ marginTop: 8, marginBottom: 24 }}>
          We'll review this recipe. Recipes with several reports are hidden from the community right away.
        </ThemedText>
        <Button title="Done" onPress={() => router.back()} fullWidth />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.flex}>
      <KeyboardAwareScrollViewCompat contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}>
        <ThemedText type="label" style={{ marginBottom: 8 }}>What's wrong with this recipe?</ThemedText>
        <ThemedView variant="card" style={{ marginBottom: 20 }}>
          {REASONS.map((r, i) => {
            const selected = reason === r.key;
            return (
              <Pressable
                key={r.key}
                onPress={() => setReason(r.key)}
                style={[styles.option, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
              >
                <View style={styles.flex}>
                  <ThemedText type="defaultSemiBold">{r.label}</ThemedText>
                  <ThemedText type="caption">{r.hint}</ThemedText>
                </View>
                <Feather name={selected ? 'check-circle' : 'circle'} size={20} color={selected ? colors.primary : colors.border} />
              </Pressable>
            );
          })}
        </ThemedView>
        <Input
          label="Details (optional)"
          value={details}
          onChangeText={setDetails}
          placeholder="Anything that helps us understand"
          multiline
          maxLength={1000}
          containerStyle={{ height: 'auto', alignItems: 'stretch' }}
          style={{ height: 'auto', minHeight: 88, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' }}
        />
        {error && <ThemedText color={colors.destructive} style={{ marginBottom: 12 }}>{error}</ThemedText>}
        <Button
          title="Send report"
          onPress={() => reason && report.mutate({ id, data: { reason, details: details.trim() || null } })}
          disabled={!reason}
          loading={report.isPending}
          fullWidth
        />
        <ThemedText type="caption" align="center" style={{ marginTop: 12 }}>
          The person who posted it won't know who reported it.
        </ThemedText>
      </KeyboardAwareScrollViewCompat>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
});
