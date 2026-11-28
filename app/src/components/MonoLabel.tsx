import type { ReactNode } from "react";
import { Text } from "react-native";

interface MonoLabelProps {
  children: ReactNode;
  colorClass?: string;
  sizeClass?: string;
  className?: string;
}

export function MonoLabel({
  children,
  colorClass = "text-muted",
  sizeClass = "text-[11px] tracking-[1.4px]",
  className = "",
}: MonoLabelProps) {
  return <Text className={`font-mono uppercase ${sizeClass} ${colorClass} ${className}`}>{children}</Text>;
}
