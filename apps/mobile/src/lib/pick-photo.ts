import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { L } from '../i18n';

// Mel, 2026-10-04 — a progress photo, taken now or picked from the gallery
// (an older one). Compressed: kept on the phone and copied to the PC.
// Mel, 2026-10-05: also a dish to estimate (its own title).
// Mel, 2026-10-06: `crop` — a progress photo is framed (free crop) right
// after it is taken or picked.
export function pickPhoto(
  title = L().socle.photo.defaultTitle,
  { crop = false }: { crop?: boolean } = {},
): Promise<string | null> {
  const options: ImagePicker.ImagePickerOptions = { ...OPTIONS, allowsEditing: crop };
  return new Promise((resolve) => {
    Alert.alert(
      title,
      undefined,
      [
        { text: L().socle.photo.camera, onPress: () => void fromCamera(options).then(resolve) },
        { text: L().socle.photo.gallery, onPress: () => void fromGallery(options).then(resolve) },
        { text: L().common.cancel, style: 'cancel', onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

// Story 30.4: the source already chosen by the button that was pressed.
export function photoFrom(source: 'camera' | 'gallery', { crop = false }: { crop?: boolean } = {}) {
  const options: ImagePicker.ImagePickerOptions = { ...OPTIONS, allowsEditing: crop };
  return source === 'camera' ? fromCamera(options) : fromGallery(options);
}

const OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };

async function fromCamera(options: ImagePicker.ImagePickerOptions): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(L().socle.photo.cameraTitle, L().socle.photo.cameraDenied);
    return null;
  }
  const result = await ImagePicker.launchCameraAsync(options);
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

async function fromGallery(options: ImagePicker.ImagePickerOptions): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync(options);
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}
