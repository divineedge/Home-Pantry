import React from 'react';
import { useSignUp, useAuth } from '@clerk/expo';
import { type Href, Link, useRouter } from 'expo-router';
import { View, StyleSheet, Platform, Pressable } from 'react-native';
import { ThemedText } from '@/components/ThemedText';
import { Input } from '@/components/Input';
import { Button } from '@/components/Button';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { Feather } from '@expo/vector-icons';

export default function SignUpScreen() {
  const { signUp, errors, fetchStatus } = useSignUp();
  const { isSignedIn } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();

  const [emailAddress, setEmailAddress] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [code, setCode] = React.useState('');

  const handleSubmit = async () => {
    if (!signUp) return;
    if (password !== confirmPassword) return;
    try {
      const { error } = await signUp.password({
        emailAddress,
        password,
      });
      if (error) {
        console.error(error);
        return;
      }
      await signUp.verifications.sendEmailCode();
    } catch (err) {
      console.error(err);
    }
  };

  const handleVerify = async () => {
    if (!signUp) return;
    try {
      await signUp.verifications.verifyEmailCode({ code });
      if (signUp.status === 'complete') {
        await signUp.finalize({
          navigate: ({ session, decorateUrl }) => {
            if (session?.currentTask) return;
            router.replace('/(app)/(tabs)');
          },
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (signUp?.status === 'complete' || isSignedIn) {
    return null;
  }

  if (
    signUp?.status === 'missing_requirements' &&
    signUp.unverifiedFields.includes('email_address') &&
    signUp.missingFields.length === 0
  ) {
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
          <ThemedText type="title" style={styles.title}>Check your email</ThemedText>
          <ThemedText type="default" color={colors.mutedForeground} style={styles.subtitle}>
            We sent a verification code to {emailAddress}
          </ThemedText>
        </View>

        <View style={styles.form}>
          <Input
            label="Verification Code"
            placeholder="123456"
            value={code}
            onChangeText={setCode}
            keyboardType="numeric"
            error={errors?.fields?.code?.message}
          />

          <Button
            title="Verify"
            onPress={handleVerify}
            loading={fetchStatus === 'fetching'}
            disabled={!code || code.length < 6}
            fullWidth
            style={{ marginTop: 8 }}
          />

          <Button
            title="I need a new code"
            variant="ghost"
            onPress={() => signUp.verifications.sendEmailCode()}
            fullWidth
            style={{ marginTop: 16 }}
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
        <ThemedText type="title" style={styles.title}>Create account</ThemedText>
        <ThemedText type="default" color={colors.mutedForeground} style={styles.subtitle}>
          Set up your household pantry
        </ThemedText>
      </View>

      <View style={styles.form}>
        <Input
          label="Email address"
          placeholder="pantry@home.com"
          value={emailAddress}
          onChangeText={setEmailAddress}
          autoCapitalize="none"
          keyboardType="email-address"
          error={errors?.fields?.emailAddress?.message}
        />
        <Input
          label="Password"
          placeholder="••••••••"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          textContentType="newPassword"
          autoComplete="new-password"
          rightIcon={
            <Pressable onPress={() => setShowPassword((shown) => !shown)}>
              <Feather name={showPassword ? 'eye-off' : 'eye'} size={20} color={colors.mutedForeground} />
            </Pressable>
          }
          error={errors?.fields?.password?.message}
        />
        <Input
          label="Confirm password"
          placeholder="••••••••"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry={!showPassword}
          textContentType="newPassword"
          autoComplete="new-password"
          error={confirmPassword && password !== confirmPassword ? 'Passwords do not match.' : undefined}
        />

        <Button
          title="Create account"
          onPress={handleSubmit}
          loading={fetchStatus === 'fetching'}
          disabled={!emailAddress || !password || !confirmPassword || password !== confirmPassword}
          fullWidth
          style={{ marginTop: 8 }}
        />

        <View style={styles.footer}>
          <ThemedText>Already have an account? </ThemedText>
          <Link href="/(auth)/sign-in" asChild>
            <ThemedText type="link">Sign in</ThemedText>
          </Link>
        </View>

        {/* Required by Clerk's bot protection for custom sign-up flows. */}
        <View nativeID="clerk-captcha" />
      </View>
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'flex-start',
    marginBottom: 40,
  },
  title: {
    marginBottom: 8,
  },
  subtitle: {
    textAlign: 'left',
  },
  form: {
    flex: 1,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 32,
  },
});
