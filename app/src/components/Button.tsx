import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, Text, View, type DimensionValue, type LayoutChangeEvent } from "react-native";

import colors from "@/colors";
import { USE_NATIVE_DRIVER } from "@/animation";
import { Icon, type IconColor, type IconName } from "@/components/Icon";

export type ButtonVariant = "blue" | "ink" | "red" | "orange" | "white" | "soft" | "dark";

const FACE_CLASSES: Record<ButtonVariant, string> = {
  blue: "bg-blue",
  ink: "bg-ink",
  red: "bg-red",
  orange: "bg-orange",
  white: "bg-card border border-line",
  soft: "bg-blue-soft",
  dark: "bg-graphite",
};

const TEXT_CLASSES: Record<ButtonVariant, string> = {
  blue: "text-white",
  ink: "text-white",
  red: "text-white",
  orange: "text-white",
  white: "text-ink",
  soft: "text-blue",
  dark: "text-white",
};

const ICON_COLORS: Record<ButtonVariant, IconColor> = {
  blue: "white",
  ink: "white",
  red: "white",
  orange: "white",
  white: "ink",
  soft: "blue",
  dark: "white",
};

const FIRST_LAYER_CLASSES: Record<ButtonVariant, string> = {
  blue: "bg-blue-dark",
  ink: "bg-blue",
  red: "bg-red-dark",
  orange: "bg-orange-dark",
  white: "bg-line",
  soft: "bg-blue-light",
  dark: "bg-black",
};

const SECOND_LAYER_CLASSES: Record<ButtonVariant, string | null> = {
  blue: "bg-blue-light",
  ink: "bg-blue-light",
  red: "bg-red-light",
  orange: "bg-orange-light",
  white: null,
  soft: null,
  dark: "bg-handle",
};

const LAYER_STEP = 4;
const PRESS_DURATION_MS = 140;
const GLOW_SPREAD = 10;

interface ShineProps {
  radius: number;
}

function Shine({ radius }: ShineProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: 1700, useNativeDriver: false }),
        Animated.delay(2100),
        Animated.timing(progress, { toValue: 0, duration: 0, useNativeDriver: false }),
      ]),
    );
    const timer = setTimeout(() => animation.start(), 1200);
    return () => {
      clearTimeout(timer);
      animation.stop();
    };
  }, [progress]);

  const left = progress.interpolate({ inputRange: [0, 1], outputRange: ["-60%", "130%"] });

  return (
    <View pointerEvents="none" className="absolute inset-0 overflow-hidden" style={{ borderRadius: radius }}>
      <Animated.View className="absolute bottom-0 top-0 w-[40%] flex-row" style={{ left, transform: [{ skewX: "-15deg" }] }}>
        <View className="flex-1 bg-white/10" />
        <View className="flex-1 bg-white/25" />
        <View className="flex-1 bg-white/10" />
      </Animated.View>
    </View>
  );
}

interface GlowProps {
  radius: number;
}

function Glow({ radius }: GlowProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(progress, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );
    const timer = setTimeout(() => animation.start(), 1200);
    return () => {
      clearTimeout(timer);
      animation.stop();
    };
  }, [progress]);

  function handleLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  }

  const maxScaleX = size.width > 0 ? (size.width + GLOW_SPREAD * 2) / size.width : 1;
  const maxScaleY = size.height > 0 ? (size.height + GLOW_SPREAD * 2) / size.height : 1;
  const scaleX = progress.interpolate({ inputRange: [0, 1], outputRange: [1, maxScaleX] });
  const scaleY = progress.interpolate({ inputRange: [0, 1], outputRange: [1, maxScaleY] });
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });

  return (
    <View pointerEvents="none" className="absolute inset-0" onLayout={handleLayout}>
      <Animated.View className="absolute inset-0 bg-blue" style={{ borderRadius: radius, opacity, transform: [{ scaleX }, { scaleY }] }} />
    </View>
  );
}

interface ButtonProps {
  onPress?: () => void;
  variant?: ButtonVariant;
  title?: string;
  icon?: IconName;
  children?: ReactNode;
  width?: number | "full" | "flex";
  height?: number;
  radius?: number;
  fontSize?: number;
  oneLayer?: boolean;
  shine?: boolean;
  glow?: boolean;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}

function widthStyle(width: number | "full" | "flex"): { width?: DimensionValue; flex?: number; alignSelf?: "center" } {
  if (width === "full") {
    return { width: "100%" };
  }
  if (width === "flex") {
    return { flex: 1 };
  }
  return { width, alignSelf: "center" };
}

export function Button({
  onPress,
  variant = "blue",
  title,
  icon,
  children,
  width = 290,
  height,
  radius = 18,
  fontSize = 16,
  oneLayer = false,
  shine = false,
  glow = false,
  disabled = false,
  loading = false,
  accessibilityLabel,
}: ButtonProps) {
  const pressed = useRef(new Animated.Value(0)).current;
  const faceHeight = height ?? (children ? undefined : 56);
  const isDisabled = disabled || loading;
  const secondLayer = oneLayer ? null : SECOND_LAYER_CLASSES[variant];
  const deepestOffset = secondLayer ? LAYER_STEP * 2 : LAYER_STEP;

  function animatePress(toValue: number) {
    Animated.timing(pressed, { toValue, duration: PRESS_DURATION_MS, useNativeDriver: USE_NATIVE_DRIVER }).start();
  }

  const translateY = pressed.interpolate({ inputRange: [0, 1], outputRange: [0, LAYER_STEP] });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => animatePress(1)}
      onPressOut={() => animatePress(0)}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={[widthStyle(width), { marginBottom: deepestOffset, opacity: isDisabled ? 0.6 : 1 }]}
    >
      {glow ? <Glow radius={radius} /> : null}
      {secondLayer ? (
        <View
          className={`absolute left-0 right-0 ${secondLayer}`}
          style={{ top: LAYER_STEP * 2, bottom: -LAYER_STEP * 2, borderRadius: radius }}
        />
      ) : null}
      <View
        className={`absolute left-0 right-0 ${FIRST_LAYER_CLASSES[variant]}`}
        style={{ top: LAYER_STEP, bottom: -LAYER_STEP, borderRadius: radius }}
      />
      <Animated.View
        className={FACE_CLASSES[variant]}
        style={{ height: faceHeight, borderRadius: radius, transform: [{ translateY }] }}
      >
        {children ? (
          children
        ) : (
          <View className="flex-1 flex-row items-center justify-center gap-2.5 px-4">
            {loading ? (
              <ActivityIndicator color={variant === "white" || variant === "soft" ? colors.ink : colors.white} />
            ) : (
              <>
                {icon ? <Icon name={icon} color={ICON_COLORS[variant]} size={fontSize + 4} /> : null}
                {title ? (
                  <Text className={`font-inter-bold ${TEXT_CLASSES[variant]}`} style={{ fontSize }}>
                    {title}
                  </Text>
                ) : null}
              </>
            )}
          </View>
        )}
        {shine ? <Shine radius={radius} /> : null}
      </Animated.View>
    </Pressable>
  );
}
