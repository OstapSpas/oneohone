import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { getAirportPlaces } from "@/api";
import colors from "@/colors";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Overlay } from "@/components/Overlay";
import { SheetPanel } from "@/components/SheetPanel";
import { levelText, locationText, useCurrentLocation, ZONE_LABELS } from "@/currentLocation";
import { useStore } from "@/store";
import type { Place, Zone } from "@/types";
import { useT } from "@/i18n/useT";

const ZONE_ORDER: Zone[] = ["landside", "airside_schengen", "airside_non_schengen"];

interface SpotOption {
  key: string;
  zone: Zone;
  floor: number;
  place: Place;
}

function compareOptions(a: SpotOption, b: SpotOption): number {
  if (a.floor !== b.floor) {
    return a.floor - b.floor;
  }
  return ZONE_ORDER.indexOf(a.zone) - ZONE_ORDER.indexOf(b.zone);
}

function buildOptions(places: Place[]): SpotOption[] {
  const options: SpotOption[] = [];
  for (const place of places) {
    if (!place.node_id || place.lat == null || place.lon == null) {
      continue;
    }
    const key = `${place.zone}-${place.floor}`;
    const known = options.some((option) => option.key === key);
    if (!known) {
      options.push({ key, zone: place.zone, floor: place.floor, place });
    }
  }
  return options.sort(compareOptions);
}

interface OptionRowProps {
  option: SpotOption;
  selected: boolean;
  first: boolean;
  onPress: () => void;
}

function OptionRow({ option, selected, first, onPress }: OptionRowProps) {
  const t = useT();
  return (
    <Pressable
      onPress={onPress}
      className={`flex-row items-center gap-3 px-4 py-3 active:bg-field ${first ? "" : "border-t border-line"}`}
    >
      <Icon name="pin" color={selected ? "blue" : "muted"} size={18} />
      <Text className="flex-1 font-inter-semibold text-[16px] text-ink">{t(ZONE_LABELS[option.zone])}</Text>
      <MonoLabel sizeClass="text-[10.5px] tracking-[1px]">{levelText(option.floor, t)}</MonoLabel>
      {selected ? <Icon name="check" color="blue" size={16} strokeWidth={3} /> : null}
    </Pressable>
  );
}

export function LocationPill() {
  const t = useT();
  const navAirport = useStore((state) => state.navigation.airport);
  const setNavPosition = useStore((state) => state.setNavPosition);
  const location = useCurrentLocation();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<SpotOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setLoading(true);
    getAirportPlaces(navAirport)
      .then((places) => setOptions(buildOptions(places)))
      .catch(() => setOptions([]))
      .finally(() => setLoading(false));
  }, [open, navAirport]);

  function pick(option: SpotOption) {
    const place = option.place;
    setNavPosition({
      nodeId: place.node_id,
      lat: place.lat ?? 0,
      lon: place.lon ?? 0,
      floor: place.floor,
      source: "tap",
      at: Date.now(),
    });
    setOpen(false);
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t("chooseLocation")}
        className="h-9 shrink flex-row items-center gap-[7px] rounded-full border border-line bg-card pl-2.5 pr-3 active:bg-field"
      >
        <Icon name="pin" color="blue" size={16} />
        <MonoLabel colorClass="text-ink" sizeClass="text-[11px] tracking-[1px]">
          {locationText(location, t)}
        </MonoLabel>
        <Icon name="chevronDown" color="muted" size={12} strokeWidth={2.5} />
      </Pressable>

      <Overlay visible={open} onClose={() => setOpen(false)}>
        <SheetPanel onSwipeDown={() => setOpen(false)}>
          <MonoLabel className="mt-2">{t("whereAreYouAirport", { airport: location.airport })}</MonoLabel>
          {loading ? <ActivityIndicator className="my-6" color={colors.blue} /> : null}
          {!loading && options.length === 0 ? (
            <Text className="my-4 font-inter text-[15px] text-text2">{t("noMapForAirport")}</Text>
          ) : null}
          {!loading && options.length > 0 ? (
            <ScrollView className="mt-3 max-h-80 rounded-[18px] border border-line bg-card">
              {options.map((option, index) => (
                <OptionRow
                  key={option.key}
                  option={option}
                  first={index === 0}
                  selected={option.zone === location.zone && option.floor === location.floor}
                  onPress={() => pick(option)}
                />
              ))}
            </ScrollView>
          ) : null}
          <Pressable onPress={() => setOpen(false)} className="mt-4 h-11 items-center justify-center rounded-2xl active:bg-field">
            <Text className="font-inter-semibold text-[15px] text-ink">{t("done")}</Text>
          </Pressable>
        </SheetPanel>
      </Overlay>
    </>
  );
}
