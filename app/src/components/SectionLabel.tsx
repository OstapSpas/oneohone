import { Text } from "react-native";

interface SectionLabelProps {
  title: string;
}

export function SectionLabel({ title }: SectionLabelProps) {
  return <Text className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{title}</Text>;
}
