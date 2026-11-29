import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import colors from "@/colors";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { Overlay } from "@/components/Overlay";
import { SheetPanel } from "@/components/SheetPanel";
import { COMING_SOON, matchesAirport, useMapAirports, type AirportChoice } from "@/exploreAirports";
import type { ExploreAirport } from "@/store";
import { useT } from "@/i18n/useT";

interface ReadyRowProps {
  airport: AirportChoice;
  selected: boolean;
  onPress: () => void;
}

function ReadyRow({ airport, selected, onPress }: ReadyRowProps) {
  const borderClass = selected ? "border-blue" : "border-line";
  return (
    <View>
      {selected ? <View className="absolute bottom-[-3px] left-0 right-0 top-[3px] rounded-[18px] bg-blue-light" /> : null}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`${airport.city}, ${airport.name}`}
        className={`flex-row items-center gap-3 rounded-[18px] border-2 bg-card px-3 py-2.5 active:scale-[0.98] ${borderClass}`}
      >
        <View className="h-[46px] w-[46px] items-center justify-center rounded-[14px] bg-ink">
          <Text className="font-mono text-[13px] tracking-[0.5px] text-white">{airport.iata}</Text>
        </View>
        <View className="min-w-0 flex-1">
          <Text className="font-inter-bold text-[16px] text-ink">{airport.city}</Text>
          <Text className="font-inter text-[12.5px] text-muted" numberOfLines={1}>
            {airport.name}
          </Text>
        </View>
        {selected ? (
          <View className="h-[26px] w-[26px] items-center justify-center rounded-full bg-blue">
            <Icon name="check" color="white" size={14} strokeWidth={3.2} />
          </View>
        ) : (
          <View className="h-[26px] w-[26px] rounded-full border-2 border-handle" />
        )}
      </Pressable>
    </View>
  );
}

function SoonRow({ airport }: { airport: AirportChoice }) {
  const t = useT();
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-soon px-3 py-2">
      <View className="h-[38px] w-[38px] items-center justify-center rounded-xl bg-line">
        <Text className="font-mono text-[11.5px] text-soon-code">{airport.iata}</Text>
      </View>
      <Text className="flex-1 font-inter-semibold text-[14px] text-faded">{airport.city}</Text>
      <MonoLabel colorClass="text-faded" sizeClass="text-[9.5px] tracking-[1px]">{t("soonBadge")}</MonoLabel>
    </View>
  );
}

interface ExplorePickerSheetProps {
  visible: boolean;
  currentIata: string | null;
  onClose: () => void;
  onPick: (airport: ExploreAirport) => void;
}

export function ExplorePickerSheet({ visible, currentIata, onClose, onPick }: ExplorePickerSheetProps) {
  const t = useT();
  const airports = useMapAirports(visible);
  const [query, setQuery] = useState("");
  const [pickedIata, setPickedIata] = useState<string | null>(currentIata);
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    if (visible) {
      setQuery("");
      setPickedIata(currentIata);
    }
  }, [visible, currentIata]);

  const ready = airports.filter((airport) => matchesAirport(airport, query));
  const readyCodes = airports.map((airport) => airport.iata);
  const soon = COMING_SOON.filter((airport) => !readyCodes.includes(airport.iata) && matchesAirport(airport, query));
  const picked = airports.find((airport) => airport.iata === pickedIata) ?? airports[0];
  const inputBorder = inputFocused ? "border-blue" : "border-line";

  function confirm() {
    if (picked) {
      onPick({ iata: picked.iata, city: picked.city });
    }
  }

  return (
    <Overlay visible={visible} onClose={onClose} blur>
      <SheetPanel onSwipeDown={onClose} className="h-[680px] max-h-[92%]">
        <MonoLabel colorClass="text-blue" className="mt-2">{t("exploreWithoutTicket")}</MonoLabel>
        <Text className="mt-1.5 font-inter-extrabold text-[26px] tracking-[-0.6px] text-ink">{t("whichAirport")}</Text>

        <View className="mt-3.5 justify-center">
          <TextInput
            value={query}
            onChangeText={setQuery}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            placeholder={t("searchAirportPlaceholder")}
            placeholderTextColor={colors.muted}
            autoCorrect={false}
            accessibilityLabel={t("searchAirportPlaceholder")}
            className={`h-12 rounded-2xl border bg-card pl-[42px] pr-3.5 font-inter text-[15px] text-ink ${inputBorder}`}
          />
          <View className="absolute left-3.5" pointerEvents="none">
            <Icon name="search" color="muted" size={18} strokeWidth={2.2} />
          </View>
        </View>

        <ScrollView className="mt-3.5 flex-1" contentContainerClassName="pb-2" keyboardShouldPersistTaps="handled">
          {ready.length > 0 ? (
            <>
              <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]">{t("withIndoorMap")}</MonoLabel>
              <View className="mt-2 gap-2">
                {ready.map((airport) => (
                  <ReadyRow
                    key={airport.iata}
                    airport={airport}
                    selected={picked !== undefined && airport.iata === picked.iata}
                    onPress={() => setPickedIata(airport.iata)}
                  />
                ))}
              </View>
            </>
          ) : null}
          {soon.length > 0 ? (
            <>
              <MonoLabel sizeClass="text-[10.5px] tracking-[1.2px]" className="mt-4">{t("comingSoon")}</MonoLabel>
              <View className="mt-2 gap-1.5">
                {soon.map((airport) => (
                  <SoonRow key={airport.iata} airport={airport} />
                ))}
              </View>
            </>
          ) : null}
          {ready.length === 0 && soon.length === 0 ? (
            <Text className="py-6 text-center font-inter text-[15px] text-muted">{t("noAirportFound")}</Text>
          ) : null}
        </ScrollView>

        <View className="mt-3.5 shrink-0">
          <Button
            variant="blue"
            title={t("exploreCityAirport", { city: picked ? picked.city : "" })}
            icon="compass"
            width="full"
            height={56}
            shine
            disabled={!picked}
            onPress={confirm}
          />
        </View>
      </SheetPanel>
    </Overlay>
  );
}
