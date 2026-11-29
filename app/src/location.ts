import * as Location from "expo-location";
import { Linking } from "react-native";

export interface Coordinates {
  lat: number;
  lon: number;
}

export async function askLocationPermission(): Promise<boolean> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    return permission.granted;
  } catch {
    return false;
  }
}

export async function isLocationAllowed(): Promise<boolean> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    return permission.granted;
  } catch {
    return false;
  }
}

export async function askLocationAgain(): Promise<boolean> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted && !permission.canAskAgain) {
      await Linking.openSettings();
    }
    return permission.granted;
  } catch {
    return false;
  }
}

export async function readCoordinates(): Promise<Coordinates | null> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      return null;
    }
    const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: position.coords.latitude, lon: position.coords.longitude };
  } catch {
    return null;
  }
}
