import React from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';
import { useSSO, useSignIn } from '@clerk/expo';
import { type Href, Link, useRouter } from 'expo-router';
import { View, StyleSheet, Platform, Pressable } from 'react-native';
import { ThemedView } from '@/components/ThemedView';
import { ThemedText } from '@/components/ThemedText';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';

export const useWarmUpBrowser = () => {
  React.useEffect(() => {
    if (Platform.OS !== 'android') return;
    void WebBrowser.warmUpAsync();
    return () => {
      void WebBrowser.coolDownAsync();
    };
  }, []);
};

WebBrowser.maybeCompleteAuthSession();

export default function SignInScreen() {
  useWarmUpBrowser();
  const { signIn, errors, fetchStatus } = useSignIn();
  const { startSSOFlow } = useSSO();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();

  const [emailAddress, setEmailAddress] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [resetStep, setResetStep] = React.useState<'signIn' | 'email' | 'code' | 'password'>('signIn');
  const [resetCode, setResetCode] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmNewPassword, setConfirmNewPassword] = React.useState('');
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [resetMessage, setResetMessage] = React.useState('');

  const onGooglePress = React.useCallback(async () => {
    try {
      const { createdSessionId, setActive } = await startSSOFlow({
        strategy: 'oauth_google',
        redirectUrl: AuthSession.makeRedirectUri(),
      });

      if (createdSessionId) {
        setActive!({
          session: createdSessionId,
          navigate: async ({ session, decorateUrl }) => {
            if (session?.currentTask) return;
            router.replace('/(app)/(tabs)');
          },
        });
      }
    } catch (err) {
      console.error(err);
    }
  }, [startSSOFlow, router]);

  const handleSubmit = async () => {
    if (!signIn) return;
    try {
      const { error } = await signIn.password({
        emailAddress,
        password,
      });
      if (error) {
        console.error(error);
        return;
      }

      if (signIn.status === 'complete') {
        await signIn.finalize({
          navigate: ({ session, decorateUrl }) => {
            if (session?.currentTask) return;
            router.replace('/(app)/(tabs)/' as any);
          },
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSendResetCode = async () => {
    if (!signIn || !emailAddress.trim()) return;
    setResetMessage('');
    try {
      const { error: createError } = await signIn.create({
        identifier: emailAddress.trim(),
      });
      if (createError) {
        setResetMessage(createError.message);
        return;
      }
      const { error } = await signIn.resetPasswordEmailCode.sendCode();
      if (error) {
        setResetMessage(error.message);
        return;
      }
      setResetStep('code');
    } catch (err) {
      setResetMessage(err instanceof Error ? err.message : 'Could not send the reset code.');
    }
  };

  const handleVerifyResetCode = async () => {
    if (!signIn) return;
    setResetMessage('');
    try {
      const { error } = await signIn.resetPasswordEmailCode.verifyCode({ code: resetCode });
      if (error) {
        setResetMessage(error.message);
        return;
      }
      setResetStep('password');
    } catch (err) {
      setResetMessage(err instanceof Error ? err.message : 'Could not verify the code.');
    }
  };

  const handleResetPassword = async () => {
    if (!signIn) return;
    setResetMessage('');
    if (newPassword !== confirmNewPassword) {
      setResetMessage('Passwords do not match.');
      return;
    }
    try {
      const { error } = await signIn.resetPasswordEmailCode.submitPassword({
        password: newPassword,
      });
      if (error) {
        setResetMessage(error.message);
        return;
      }
      if (signIn.status === 'complete') {
        await signIn.finalize({
          navigate: ({ session }) => {
            if (session?.currentTask) return;
            router.replace('/(app)/(tabs)');
          },
        });
      }
    } catch (err) {
      setResetMessage(err instanceof Error ? err.message : 'Could not reset the password.');
    }
  };

  if (resetStep !== 'signIn') {
    return (
      <KeyboardAwareScrollViewCompat
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: Platform.OS === 'web' ? 67 : insets.top + 40,
          paddingBottom: insets.bottom + 20,
          paddingHorizontal: 24,
        }}
      >
        <View style={styles.header}>
          <View style={[styles.iconContainer, { backgroundColor: colors.primary }]}>
            <Feather name="key" size={32} color={colors.primaryForeground} />
          </View>
          <ThemedText type="title" style={styles.title}>Reset password</ThemedText>
          <ThemedText color={colors.mutedForeground} style={styles.subtitle}>
            {resetStep === 'email' && 'Enter the email address for your account.'}
            {resetStep === 'code' && `Enter the code we sent to ${emailAddress}.`}
            {resetStep === 'password' && 'Choose a new password for your account.'}
          </ThemedText>
        </View>

        <View style={styles.form}>
          {resetStep === 'email' && (
            <>
              <Input
                label="Email address"
                placeholder="pantry@home.com"
                value={emailAddress}
                onChangeText={setEmailAddress}
                autoCapitalize="none"
                keyboardType="email-address"
              />
              <Button
                title="Send reset code"
                onPress={handleSendResetCode}
                loading={fetchStatus === 'fetching'}
                disabled={!emailAddress.trim()}
                fullWidth
              />
            </>
          )}

          {resetStep === 'code' && (
            <>
              <Input
                label="Reset code"
                placeholder="123456"
                value={resetCode}
                onChangeText={setResetCode}
                keyboardType="numeric"
              />
              <Button
                title="Verify code"
                onPress={handleVerifyResetCode}
                loading={fetchStatus === 'fetching'}
                disabled={resetCode.length < 6}
                fullWidth
              />
              <Button
                title="Send a new code"
                variant="ghost"
                onPress={handleSendResetCode}
                disabled={fetchStatus === 'fetching'}
                fullWidth
                style={{ marginTop: 12 }}
              />
            </>
          )}

          {resetStep === 'password' && (
            <>
              <Input
                label="New password"
                placeholder="••••••••"
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry={!showNewPassword}
                textContentType="newPassword"
                autoComplete="new-password"
                rightIcon={
                  <Pressable onPress={() => setShowNewPassword((shown) => !shown)}>
                    <Feather name={showNewPassword ? 'eye-off' : 'eye'} size={20} color={colors.mutedForeground} />
                  </Pressable>
                }
              />
              <Input
                label="Confirm new password"
                placeholder="••••••••"
                value={confirmNewPassword}
                onChangeText={setConfirmNewPassword}
                secureTextEntry={!showNewPassword}
                textContentType="newPassword"
                autoComplete="new-password"
              />
              <Button
                title="Reset password"
                onPress={handleResetPassword}
                loading={fetchStatus === 'fetching'}
                disabled={!newPassword || !confirmNewPassword}
                fullWidth
              />
            </>
          )}

          {!!resetMessage && (
            <ThemedText color={colors.destructive} style={{ marginTop: 12 }}>
              {resetMessage}
            </ThemedText>
          )}

          <Button
            title="Back to sign in"
            variant="ghost"
            onPress={() => {
              signIn?.reset();
              setResetStep('signIn');
              setResetCode('');
              setNewPassword('');
              setConfirmNewPassword('');
              setResetMessage('');
            }}
            fullWidth
            style={{ marginTop: 20 }}
          />
        </View>
      </KeyboardAwareScrollViewCompat>
    );
  }

  return (
    <KeyboardAwareScrollViewCompat
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: Platform.OS === 'web' ? 67 : insets.top + 40,
        paddingBottom: insets.bottom + 20,
        paddingHorizontal: 24,
      }}
    >
      <View style={styles.header}>
        <View style={[styles.iconContainer, { backgroundColor: colors.primary }]}>
          <Feather name="box" size={32} color={colors.primaryForeground} />
        </View>
        <ThemedText type="title" style={styles.title}>Food Inventory</ThemedText>
        <ThemedText type="default" color={colors.mutedForeground} style={styles.subtitle}>
          Your household command center
        </ThemedText>
      </View>

      <View style={styles.form}>
        <Button
          variant="secondary"
          title="Continue with Google"
          icon={<Feather name="globe" size={20} color={colors.secondaryForeground} />}
          onPress={onGooglePress}
          fullWidth
          style={{ marginBottom: 24 }}
        />

        <View style={styles.divider}>
          <View style={[styles.line, { backgroundColor: colors.border }]} />
          <ThemedText type="caption" style={styles.or}>or</ThemedText>
          <View style={[styles.line, { backgroundColor: colors.border }]} />
        </View>

        <Input
          label="Email address"
          placeholder="pantry@home.com"
          value={emailAddress}
          onChangeText={setEmailAddress}
          autoCapitalize="none"
          keyboardType="email-address"
          error={errors?.fields?.identifier?.message}
        />
        <Input
          label="Password"
          placeholder="••••••••"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          textContentType="password"
          autoComplete="current-password"
          rightIcon={
            <Pressable onPress={() => setShowPassword((shown) => !shown)}>
              <Feather name={showPassword ? 'eye-off' : 'eye'} size={20} color={colors.mutedForeground} />
            </Pressable>
          }
          error={errors?.fields?.password?.message}
        />

        <Button
          title="Forgot password?"
          variant="ghost"
          onPress={() => {
            setResetMessage('');
            setResetStep('email');
          }}
          style={{ alignSelf: 'flex-end', marginBottom: 8 }}
        />

        <Button
          title="Sign in"
          onPress={handleSubmit}
          loading={fetchStatus === 'fetching'}
          disabled={!emailAddress || !password}
          fullWidth
          style={{ marginTop: 8 }}
        />

        <View style={styles.footer}>
          <ThemedText>Don't have an account? </ThemedText>
          <Link href="/(auth)/sign-up" asChild>
            <ThemedText type="link">Sign up</ThemedText>
          </Link>
        </View>
      </View>
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    marginBottom: 8,
  },
  subtitle: {
    textAlign: 'center',
  },
  form: {
    flex: 1,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  line: {
    flex: 1,
    height: 1,
  },
  or: {
    paddingHorizontal: 16,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 32,
  },
});
