import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';

const BIOMETRIC_UNLOCK_KEY = 'food-inventory-biometric-unlock';

export async function isBiometricUnlockEnabled() {
  return (await AsyncStorage.getItem(BIOMETRIC_UNLOCK_KEY)) === 'true';
}

export async function setBiometricUnlockEnabled(enabled: boolean) {
  await AsyncStorage.setItem(BIOMETRIC_UNLOCK_KEY, String(enabled));
}

export async function canUseBiometrics() {
  const [hasHardware, isEnrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hasHardware && isEnrolled;
}

export async function authenticateWithBiometrics() {
  return LocalAuthentication.authenticateAsync({
    promptMessage: 'Unlock Food Inventory',
    promptSubtitle: 'Use your phone security to continue',
    fallbackLabel: 'Use device passcode',
    cancelLabel: 'Cancel',
    disableDeviceFallback: false,
  });
}