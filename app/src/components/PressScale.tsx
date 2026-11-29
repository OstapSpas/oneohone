import { useRef, type ReactNode } from "react";
import { Animated, Pressable, type ViewStyle } from "react-native";

import { USE_NATIVE_DRIVER } from "@/animation";

const PRESS_DURATION_MS = 150;

interface PressScaleProps {
  scale: number;
  onPress?: () => void;
  children: ReactNode;
  className?: string;
  accessibilityLabel?: string;
  selected?: boolean;
  style?: ViewStyle;
}

export function PressScale({ scale, onPress, children, className = "", accessibilityLabel, selected, style }: PressScaleProps) {
  const pressed = useRef(new Animated.Value(0)).current;

  function animatePress(toValue: number) {
    Animated.timing(pressed, { toValue, duration: PRESS_DURATION_MS, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }

  const currentScale = pressed.interpolate({ inputRange: [0, 1], outputRange: [1, scale] });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => animatePress(1)}
      onPressOut={() => animatePress(0)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
    >
      <Animated.View className={className} style={[style, { transform: [{ scale: currentScale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
