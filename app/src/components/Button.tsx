import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { Icon, type IconName } from "@/components/Icon";

type ButtonVariant = "primary" | "secondary" | "dark" | "danger" | "soft";

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
}

const CONTAINER_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-primary active:bg-primary-pressed",
  secondary: "bg-bg border border-border active:bg-surface",
  dark: "bg-ink active:opacity-90",
  danger: "bg-danger active:opacity-90",
  soft: "bg-primary-soft active:opacity-80",
};

const TEXT_CLASSES: Record<ButtonVariant, string> = {
  primary: "text-white",
  secondary: "text-ink",
  dark: "text-white",
  danger: "text-white",
  soft: "text-primary",
};

function iconColorFor(variant: ButtonVariant) {
  if (variant === "secondary") {
    return "ink" as const;
  }
  if (variant === "soft") {
    return "primary" as const;
  }
  return "white" as const;
}

export function Button({ title, onPress, variant = "primary", icon, loading = false, disabled = false }: ButtonProps) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      className={`h-14 flex-row items-center justify-center gap-3 rounded-btn px-5 ${CONTAINER_CLASSES[variant]} ${isDisabled ? "opacity-60" : ""}`}
    >
      {loading ? (
        <ActivityIndicator color={variant === "secondary" ? undefined : "white"} />
      ) : (
        <View className="flex-row items-center gap-3">
          {icon ? <Icon name={icon} color={iconColorFor(variant)} /> : null}
          <Text className={`text-lg font-semibold ${TEXT_CLASSES[variant]}`}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}
