import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** The same MapLibre page is served by Expo's public assets on web and native. */
export function mapUrl(): string {
  const override = process.env.EXPO_PUBLIC_MAP_URL;
  const host = Constants.expoConfig?.hostUri;
  const origin = Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.origin : host ? `http://${host}` : '';
  const base = override || `${origin}/airport-map/index.html`;
  return `${base}${base.includes('?') ? '&' : '?'}airport=BUD&embedded=1`;
}
