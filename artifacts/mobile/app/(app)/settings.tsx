import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, ActivityIndicator, Alert, Platform, Pressable, Switch } from 'react-native';
import { useRouter } from 'expo-router';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useColors } from '@/hooks/useColors';
import { 
  useGetMe, 
  useListMembers, 
  useInviteMember,
  useRemoveMember,
  useUpdateMe,
  getGetMeQueryKey,
  getListMembersQueryKey
} from '@workspace/api-client-react';
import { Feather } from '@expo/vector-icons';
import { useClerk } from '@clerk/expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import {
  authenticateWithBiometrics,
  canUseBiometrics,
  isBiometricUnlockEnabled,
  setBiometricUnlockEnabled,
} from '@/lib/biometrics';
import { apiErrorMessage } from '@/lib/recipes';

export default function SettingsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();

  const [inviteEmail, setInviteEmail] = useState('');
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [biometricsEnabled, setBiometricsEnabled] = useState(false);
  const [checkingBiometrics, setCheckingBiometrics] = useState(Platform.OS !== 'web');

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void Promise.all([canUseBiometrics(), isBiometricUnlockEnabled()]).then(
      ([available, enabled]) => {
        setBiometricsAvailable(available);
        setBiometricsEnabled(available && enabled);
        setCheckingBiometrics(false);
      },
    );
  }, []);

  const handleBiometricToggle = async () => {
    if (biometricsEnabled) {
      await setBiometricUnlockEnabled(false);
      setBiometricsEnabled(false);
      return;
    }
    const result = await authenticateWithBiometrics();
    if (result.success) {
      await setBiometricUnlockEnabled(true);
      setBiometricsEnabled(true);
    }
  };

  const { data: me, isLoading: meLoading } = useGetMe({
    query: { queryKey: getGetMeQueryKey() }
  });

  const { data: members, isLoading: membersLoading } = useListMembers({
    query: { queryKey: getListMembersQueryKey() }
  });

  const inviteMember = useInviteMember({
    mutation: {
      onSuccess: () => {
        setInviteEmail('');
        queryClient.invalidateQueries({ queryKey: getListMembersQueryKey() });
      },
      onError: (err: any) => {
        Alert.alert('Invite failed', err.message || 'Could not send invite');
      }
    }
  });

  const router = useRouter();
  const [username, setUsername] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const updateMe = useUpdateMe({
    mutation: {
      onSuccess: (updated) => {
        queryClient.setQueryData(getGetMeQueryKey(), updated);
        setUsername(null);
        setUsernameError(null);
      },
      onError: (err: unknown) => {
        setUsernameError(apiErrorMessage(err, 'Could not save. Please try again.'));
      },
    },
  });
  const usernameValue = username ?? me?.username ?? '';
  const usernameDirty =
    username !== null && username.trim().replace(/^@/, '').toLowerCase() !== (me?.username ?? '');

  const removeMember = useRemoveMember({
    mutation: {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListMembersQueryKey() })
    }
  });

  const handleInvite = () => {
    if (inviteEmail.trim()) {
      inviteMember.mutate({ data: { email: inviteEmail.trim() } });
    }
  };

  const handleSignOut = () => {
    void setBiometricUnlockEnabled(false);
    signOut({ redirectUrl: '/' });
  };

  if (meLoading || membersLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView 
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: insets.bottom + 20 }]}
    >
      <View style={styles.section}>
        <ThemedText type="label" style={styles.label}>Account</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          <View style={styles.row}>
            <View style={styles.iconBox}>
              <Feather name="user" size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText type="defaultSemiBold">{me?.email}</ThemedText>
              <ThemedText type="caption" color={colors.mutedForeground}>Current User</ThemedText>
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          {Platform.OS !== 'web' && (
            <>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.row}>
                <View style={styles.iconBox}>
                  <Feather name="lock" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <ThemedText type="defaultSemiBold">Biometric unlock</ThemedText>
                  <ThemedText type="caption" color={colors.mutedForeground}>
                    {biometricsAvailable
                      ? 'Use Face ID, Touch ID, fingerprint, or device passcode'
                      : 'Set up biometrics in your phone settings first'}
                  </ThemedText>
                </View>
                <Button
                  title={biometricsEnabled ? 'On' : 'Enable'}
                  size="sm"
                  variant={biometricsEnabled ? 'primary' : 'secondary'}
                  disabled={!biometricsAvailable || checkingBiometrics}
                  onPress={() => void handleBiometricToggle()}
                />
              </View>
            </>
          )}
        </ThemedView>
      </View>

      <View style={styles.section}>
        <ThemedText type="label" style={styles.label}>Recipes & privacy</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          <View style={[styles.inviteRow, { alignItems: 'flex-end' }]}>
            <Input
              label="Username"
              placeholder="chef_ana"
              value={usernameValue}
              onChangeText={(t) => {
                setUsername(t);
                setUsernameError(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={21}
              leftIcon={<Feather name="at-sign" size={16} color={colors.mutedForeground} />}
              wrapperStyle={{ flex: 1, width: 'auto', marginBottom: 0 }}
            />
            <Button
              title="Save"
              onPress={() => updateMe.mutate({ data: { username: usernameValue.trim() || null } })}
              disabled={!usernameDirty}
              loading={updateMe.isPending && updateMe.variables?.data.username !== undefined}
              style={{ marginLeft: 12, height: 52 }}
            />
          </View>
          <ThemedText
            type="caption"
            color={usernameError ? colors.destructive : colors.mutedForeground}
            style={{ paddingHorizontal: 16, paddingBottom: 14, marginTop: -6 }}
          >
            {usernameError ??
              'Shown on recipes you share or post, instead of your name or email. Letters, numbers, and underscores.'}
          </ThemedText>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <View style={styles.row}>
            <View style={styles.iconBox}>
              <Feather name="search" size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1, marginRight: 12 }}>
              <ThemedText type="defaultSemiBold">Findable by username</ThemedText>
              <ThemedText type="caption" color={colors.mutedForeground}>
                When off, people can only share with you by your email
              </ThemedText>
            </View>
            <Switch
              value={me?.discoverable ?? true}
              onValueChange={(v) => updateMe.mutate({ data: { discoverable: v } })}
              trackColor={{ true: colors.primary, false: colors.border }}
              accessibilityLabel="Findable by username"
            />
          </View>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Pressable style={styles.row} onPress={() => router.push('/privacy/blocked')} accessibilityRole="button">
            <View style={styles.iconBox}>
              <Feather name="slash" size={20} color={colors.primary} />
            </View>
            <ThemedText type="defaultSemiBold" style={{ flex: 1 }}>Blocked people</ThemedText>
            <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
          </Pressable>
          {me?.isAdmin && (
            <>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <Pressable style={styles.row} onPress={() => router.push('/admin/reports')} accessibilityRole="button">
                <View style={styles.iconBox}>
                  <Feather name="shield" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <ThemedText type="defaultSemiBold">Moderation</ThemedText>
                  <ThemedText type="caption" color={colors.mutedForeground}>
                    {me.isOwner ? 'Review reported recipes and ban accounts' : 'Review reported recipes'}
                  </ThemedText>
                </View>
                <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
              </Pressable>
              {me.isOwner && (
                <>
                  <View style={[styles.divider, { backgroundColor: colors.border }]} />
                  <Pressable style={styles.row} onPress={() => router.push('/admin/moderators')} accessibilityRole="button">
                    <View style={styles.iconBox}>
                      <Feather name="user-check" size={20} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <ThemedText type="defaultSemiBold">Moderators</ThemedText>
                      <ThemedText type="caption" color={colors.mutedForeground}>People who help you review reports</ThemedText>
                    </View>
                    <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
                  </Pressable>
                </>
              )}
            </>
          )}
        </ThemedView>
      </View>

      <View style={styles.section}>
        <ThemedText type="label" style={styles.label}>Household: {me?.householdName}</ThemedText>
        <ThemedView variant="card" style={styles.card}>
          {members?.map((m, idx) => (
            <View key={m.id}>
              <View style={styles.row}>
                <View style={styles.iconBox}>
                  <Feather name={m.status === 'invited' ? 'mail' : 'users'} size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <ThemedText type="defaultSemiBold">{m.email}</ThemedText>
                  <ThemedText type="caption" color={colors.mutedForeground}>
                    {m.status === 'invited' ? 'Invite Pending' : 'Active Member'}
                  </ThemedText>
                </View>
                {m.email !== me?.email && (
                  <Button 
                    variant="ghost" 
                    icon={<Feather name="x" size={20} color={colors.destructive} />}
                    onPress={() => removeMember.mutate({ id: m.id })}
                    loading={removeMember.isPending && removeMember.variables?.id === m.id}
                  />
                )}
              </View>
              {idx < members.length - 1 && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
            </View>
          ))}
          
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          
          <View style={styles.inviteRow}>
            <Input
              placeholder="Invite email"
              value={inviteEmail}
              onChangeText={setInviteEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              style={{ flex: 1, marginBottom: 0, height: 44 }}
            />
            <Button
              title="Invite"
              onPress={handleInvite}
              disabled={!inviteEmail}
              loading={inviteMember.isPending}
              style={{ marginLeft: 12, height: 44 }}
            />
          </View>
        </ThemedView>
      </View>

      <View style={styles.section}>
        <Button 
          title="Sign Out" 
          variant="outline" 
          icon={<Feather name="log-out" size={20} color={colors.primary} />}
          onPress={handleSignOut}
          fullWidth
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    padding: 24,
  },
  section: {
    marginBottom: 32,
  },
  label: {
    marginBottom: 12,
    marginLeft: 4,
  },
  card: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(79, 111, 82, 0.1)', // Primary low opacity
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  divider: {
    height: 1,
    marginLeft: 72,
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
});
