import { cssInterop } from "nativewind";
import { Animated, Easing, Platform } from "react-native";

cssInterop(Animated.View, { className: "style" });

export const USE_NATIVE_DRIVER = Platform.OS !== "web";

export const EASE_OUT = Easing.bezier(0.2, 0.8, 0.2, 1);

export const EASE_BOUNCE = Easing.bezier(0.2, 0.9, 0.25, 1);
