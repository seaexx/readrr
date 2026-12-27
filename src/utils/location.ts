import * as Location from 'expo-location';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

const TIMEOUT_MS = 10000;

// Where the user is, assuming permission is already granted. A recent last-known
// fix is instant; a fresh one can take seconds. Throws if there's no fix in time,
// so callers must have a way to carry on without a location.
export async function getPosition(): Promise<Coordinates> {
  const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
  if (last) return { latitude: last.coords.latitude, longitude: last.coords.longitude };

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        // Android otherwise asks to turn on "Location Accuracy" and fails if declined.
        mayShowUserSettingsDialog: false,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out finding your location')), TIMEOUT_MS);
      }),
    ]);
    return { latitude: fresh.coords.latitude, longitude: fresh.coords.longitude };
  } finally {
    clearTimeout(timer);
  }
}
