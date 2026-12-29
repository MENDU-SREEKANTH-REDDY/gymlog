import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { generateId } from '../utils/id';

const PHOTOS_FOLDER_NAME = 'exercise-photos';
const MAX_BACKUP_PHOTO_BYTES = 1_500_000; // 1.5 MB per image cap for JSON backup safety

export function getPhotosDirectory(): Directory {
  const dir = new Directory(Paths.document, PHOTOS_FOLDER_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export interface SavedLocalPhoto {
  localUri: string;
  fileName: string;
}

function getExtensionFromUri(uri: string): string {
  const clean = uri.split('?')[0];
  const match = clean.match(/\.([a-zA-Z0-9]{2,5})$/);
  if (!match) return 'jpg';
  const ext = match[1].toLowerCase();
  return ['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(ext) ? ext : 'jpg';
}

/**
 * Copies a temporary camera/gallery URI into persistent app-managed storage.
 */
export async function persistPhotoLocally(sourceUri: string, exerciseId: string): Promise<SavedLocalPhoto> {
  const dir = getPhotosDirectory();
  const ext = getExtensionFromUri(sourceUri);
  const fileName = `${exerciseId}_${generateId('img')}.${ext}`;
  const destination = new File(dir, fileName);

  const source = new File(sourceUri);
  await source.copy(destination);

  return {
    localUri: destination.uri,
    fileName,
  };
}

export function deleteLocalPhotoFile(localUri: string | null | undefined): void {
  if (!localUri) return;
  try {
    const file = new File(localUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore already-removed or inaccessible files cleanly.
  }
}

export function resolveAccessiblePhotoUri(localUri: string | null | undefined): string | null {
  if (!localUri) return null;
  try {
    const file = new File(localUri);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

export async function readPhotoAsBase64(localUri: string): Promise<string | null> {
  try {
    const file = new File(localUri);
    if (!file.exists) return null;
    if (file.size !== null && file.size > MAX_BACKUP_PHOTO_BYTES) {
      return null;
    }
    return await file.base64();
  } catch {
    return null;
  }
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/=]/g, '');
  let len = Math.floor((clean.length * 3) / 4);
  if (clean.endsWith('==')) len -= 2;
  else if (clean.endsWith('=')) len -= 1;
  const bytes = new Uint8Array(Math.max(0, len));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = B64_CHARS.indexOf(clean[i]);
    const c2 = B64_CHARS.indexOf(clean[i + 1]);
    const c3 = clean[i + 2] === '=' ? -1 : B64_CHARS.indexOf(clean[i + 2]);
    const c4 = clean[i + 3] === '=' ? -1 : B64_CHARS.indexOf(clean[i + 3]);
    if (c1 < 0 || c2 < 0) break;
    bytes[p++] = (c1 << 2) | (c2 >> 4);
    if (c3 >= 0 && p < bytes.length) bytes[p++] = ((c2 & 15) << 4) | (c3 >> 2);
    if (c4 >= 0 && p < bytes.length) bytes[p++] = ((c3 & 3) << 6) | c4;
  }
  return bytes;
}

export async function restorePhotoFromBase64(
  fileName: string,
  base64Data: string
): Promise<SavedLocalPhoto | null> {
  try {
    const dir = getPhotosDirectory();
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const file = new File(dir, safeName);
    const bytes = decodeBase64(base64Data);
    file.create({ overwrite: true });
    file.write(bytes);
    return { localUri: file.uri, fileName: safeName };
  } catch {
    return null;
  }
}

export async function clearAllLocalPhotos(): Promise<void> {
  try {
    const dir = new Directory(Paths.document, PHOTOS_FOLDER_NAME);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Ignore safely
  }
}

export type PickPhotoResult =
  | { status: 'picked'; uri: string }
  | { status: 'canceled' }
  | { status: 'permission_denied'; message: string }
  | { status: 'error'; message: string };

export async function pickExercisePhoto(source: 'camera' | 'gallery'): Promise<PickPhotoResult> {
  try {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        return {
          status: 'permission_denied',
          message: 'Camera permission is required to take an exercise photo. You can enable it in Android Settings.',
        };
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.72,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) {
        return { status: 'canceled' };
      }
      return { status: 'picked', uri: res.assets[0].uri };
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return {
        status: 'permission_denied',
        message: 'Photo library permission is required to select an image. You can enable it in Android Settings.',
      };
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.72,
    });
    if (res.canceled || !res.assets || res.assets.length === 0) {
      return { status: 'canceled' };
    }
    return { status: 'picked', uri: res.assets[0].uri };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to open camera or gallery.',
    };
  }
}
