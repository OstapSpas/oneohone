import { Text } from "react-native";

import { FadeInUp } from "@/components/FadeInUp";
import { PressScale } from "@/components/PressScale";
import { FILTER_IDS, FILTER_LABELS, type FilterId } from "@/placeSections";
import { useT } from "@/i18n/useT";

const ACTIVE_CHIP_CLASS = "border-[1.5px] border-blue-light bg-blue-soft";
const IDLE_CHIP_CLASS = "border border-line bg-card";

interface FilterChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
}

function FilterChip({ label, active, onPress }: FilterChipProps) {
  const chipClass = active ? ACTIVE_CHIP_CLASS : IDLE_CHIP_CLASS;
  const textClass = active ? "text-blue" : "text-ink";
  const text = active ? `✓ ${label}` : label;
  return (
    <PressScale
      scale={0.95}
      onPress={onPress}
      selected={active}
      accessibilityLabel={label}
      className={`h-[34px] justify-center rounded-full px-3 ${chipClass}`}
    >
      <Text className={`font-inter-semibold text-[13px] ${textClass}`}>{text}</Text>
    </PressScale>
  );
}

interface FilterChipsProps {
  active: FilterId[];
  onToggle: (id: FilterId) => void;
  ids?: FilterId[];
}

export function FilterChips({ active, onToggle, ids = FILTER_IDS }: FilterChipsProps) {
  const t = useT();
  return (
    <FadeInUp distance={-6} className="mt-2.5 flex-row flex-wrap gap-1.5">
      {ids.map((id) => (
        <FilterChip key={id} label={t(FILTER_LABELS[id])} active={active.includes(id)} onPress={() => onToggle(id)} />
      ))}
    </FadeInUp>
  );
}
