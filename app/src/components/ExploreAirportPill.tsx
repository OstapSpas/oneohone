import { useState } from "react";
import { Pressable } from "react-native";

import { ExplorePickerSheet } from "@/components/ExplorePickerSheet";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { useStore, type ExploreAirport } from "@/store";
import { useT } from "@/i18n/useT";

interface ExploreAirportPillProps {
  label: string;
}

export function ExploreAirportPill({ label }: ExploreAirportPillProps) {
  const t = useT();
  const exploreAirport = useStore((state) => state.exploreAirport);
  const startExplore = useStore((state) => state.startExplore);
  const [open, setOpen] = useState(false);

  function pick(airport: ExploreAirport) {
    setOpen(false);
    startExplore(airport);
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t("changeAirport")}
        className="h-9 shrink flex-row items-center gap-[7px] rounded-full border border-line bg-card pl-2.5 pr-3 active:bg-field"
      >
        <Icon name="pin" color="blue" size={16} />
        <MonoLabel colorClass="text-ink" sizeClass="text-[11px] tracking-[1px]">
          {label}
        </MonoLabel>
        <Icon name="chevronDown" color="muted" size={12} strokeWidth={2.5} />
      </Pressable>

      <ExplorePickerSheet
        visible={open}
        currentIata={exploreAirport ? exploreAirport.iata : null}
        onClose={() => setOpen(false)}
        onPick={pick}
      />
    </>
  );
}
