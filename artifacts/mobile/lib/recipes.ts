import { Alert, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ApiError, requestUploadUrl } from '@workspace/api-client-react';

export function apiErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiError) {
    const data = error.data as { error?: unknown } | null;
    if (data && typeof data.error === 'string') return data.error;
    if (error.status === 404) return 'This recipe is no longer available.';
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** Let the user pick (or take) a photo. Returns null if they cancel. */
export async function pickRecipePhoto(source: 'library' | 'camera'): Promise<ImagePicker.ImagePickerAsset | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 0.7,
  };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Camera access is needed to take a photo. You can turn it on in Settings.');
    const result = await ImagePicker.launchCameraAsync(options);
    return result.canceled ? null : (result.assets[0] ?? null);
  }
  const result = await ImagePicker.launchImageLibraryAsync(options);
  return result.canceled ? null : (result.assets[0] ?? null);
}

/** Upload a picked photo straight to storage; returns the objectPath to save on the recipe. */
export async function uploadRecipePhoto(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const blob = await (await fetch(asset.uri)).blob();
  const contentType = asset.mimeType || blob.type || 'image/jpeg';
  const { uploadURL, objectPath } = await requestUploadUrl({
    name: asset.fileName || 'recipe-photo.jpg',
    size: blob.size,
    contentType,
  });
  const put = await fetch(uploadURL, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: blob,
  });
  if (!put.ok) throw new Error('Photo upload failed. Please try again.');
  return objectPath;
}

export function formatRecipeMeta(r: {
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
}): string[] {
  return [
    r.servings ? `Serves ${r.servings}` : null,
    r.prepMinutes ? `Prep ${r.prepMinutes} min` : null,
    r.cookMinutes ? `Cook ${r.cookMinutes} min` : null,
  ].filter((v): v is string => Boolean(v));
}

/** Ask before a destructive action. Uses window.confirm on web, where Alert buttons don't work. */
export function confirmAction(title: string, message: string, confirmText: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: onConfirm },
  ]);
}
