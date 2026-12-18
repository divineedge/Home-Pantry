import React from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';
import { Stack, Redirect } from 'expo-router';
import { useAuth, useClerk } from '@clerk/expo';
import { Feather } from '@expo/vector-icons';
import { Button } from '@/components/Button';
import { ThemedText } from '@/components/ThemedText';
import { useColors } from '@/hooks/useColors';
import {
  authenticateWithBiometrics,
  canUseBiometrics,
  isBiometricUnlockEnabled,
  setBiometricUnlockEnabled,
} from '@/lib/biometrics';

function BiometricGate({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const { signOut } = useClerk();
  const [checking, setChecking] = React.useState(Platform.OS !== 'web');
  const [unlocked, setUnlocked] = React.useState(Platform.OS === 'web');
  const wentToBackground = React.useRef(false);

  const unlockIfRequired = React.useCallback(async () => {
    if (Platform.OS === 'web') {
      setUnlocked(true);
      setChecking(false);
      return;
    }

    setChecking(true);
    const enabled = await isBiometricUnlockEnabled();
    if (!enabled) {
      setUnlocked(true);
      setChecking(false);
      return;
    }

    if (!(await canUseBiometrics())) {
      await setBiometricUnlockEnabled(false);
      setUnlocked(true);
      setChecking(false);
      return;
    }

    const result = await authenticateWithBiometrics();
    setUnlocked(result.success);
    setChecking(false);
  }, []);

  React.useEffect(() => {
    void unlockIfRequired();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        wentToBackground.current = true;
        setUnlocked(false);
      } else if (nextState === 'active' && wentToBackground.current) {
        wentToBackground.current = false;
        void unlockIfRequired();
      }
    });
    return () => subscription.remove();
  }, [unlockIfRequired]);

  if (checking) {
    return (
      <View style={[styles.biometricCenter, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!unlocked) {
    return (
      <View style={[styles.biometricCenter, { backgroundColor: colors.background }]}>
        <Feather name="lock" size={44} color={colors.primary} />
        <ThemedText type="title" style={{ marginTop: 16 }}>Food Inventory is locked</ThemedText>
        <ThemedText color={colors.mutedForeground} align="center" style={{ marginTop: 8, marginBottom: 24 }}>
          Use Face ID, Touch ID, fingerprint, or your device passcode to continue.
        </ThemedText>
        <Button title="Unlock" onPress={() => void unlockIfRequired()} fullWidth />
        <Button
          title="Sign out"
          variant="ghost"
          onPress={() => void signOut({ redirectUrl: '/' })}
          fullWidth
          style={{ marginTop: 12 }}
        />
      </View>
    );
  }

  return <>{children}</>;
}

export default function AppLayout() {
  const { isSignedIn } = useAuth();

  if (!isSignedIn) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  return (
    <BiometricGate>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ presentation: 'modal', title: 'Settings' }} />
        <Stack.Screen name="inventory/add" options={{ presentation: 'formSheet', title: 'Add Stock' }} />
        <Stack.Screen name="inventory/adjust/[id]" options={{ presentation: 'formSheet', title: 'Adjust Stock' }} />
        <Stack.Screen name="inventory/transfer/[id]" options={{ presentation: 'formSheet', title: 'Transfer Stock' }} />
        <Stack.Screen name="shopping/add" options={{ presentation: 'formSheet', title: 'Add Item' }} />
        <Stack.Screen name="places/index" options={{ title: 'Places' }} />
        <Stack.Screen name="catalog/index" options={{ title: 'Item Catalog' }} />
        <Stack.Screen name="recipes/[id]" options={{ title: 'Recipe' }} />
        <Stack.Screen name="recipes/edit" options={{ presentation: 'modal', title: 'New Recipe' }} />
        <Stack.Screen name="recipes/share/[id]" options={{ presentation: 'modal', title: 'Share Recipe' }} />
        <Stack.Screen name="recipes/report/[id]" options={{ presentation: 'modal', title: 'Report Recipe' }} />
        <Stack.Screen name="privacy/blocked" options={{ presentation: 'modal', title: 'Blocked People' }} />
        <Stack.Screen name="admin/reports" options={{ presentation: 'modal', title: 'Moderation' }} />
        <Stack.Screen name="admin/moderators" options={{ presentation: 'modal', title: 'Moderators' }} />
      </Stack>
    </BiometricGate>
  );
}

const styles = StyleSheet.create({
  biometricCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
});
