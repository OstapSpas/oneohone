import { Pressable, Text, View } from "react-native";

import { Icon, type IconColor, type IconName } from "@/components/Icon";
import { MonoLabel } from "@/components/MonoLabel";
import { SheetPanel } from "@/components/SheetPanel";
import type { FlightState } from "@/flightState";
import { useT } from "@/i18n/useT";

interface ProblemOptionProps {
  title: string;
  subtitle: string;
  icon: IconName;
  iconColor: IconColor;
  boxClass: string;
  iconBoxClass: string;
  arrowClass: string;
  onPress: () => void;
}

function ProblemOption({ title, subtitle, icon, iconColor, boxClass, iconBoxClass, arrowClass, onPress }: ProblemOptionProps) {
  return (
    <Pressable onPress={onPress} className={`flex-row items-center gap-3 rounded-[18px] border-[1.5px] bg-card p-3.5 active:opacity-80 ${boxClass}`}>
      <View className={`h-10 w-10 items-center justify-center rounded-xl ${iconBoxClass}`}>
        <Icon name={icon} color={iconColor} size={18} strokeWidth={2.6} />
      </View>
      <View className="flex-1">
        <Text className="font-inter-bold text-[16px] text-ink">{title}</Text>
        <Text className="font-inter text-[13px] text-muted">{subtitle}</Text>
      </View>
      <Text className={`font-inter-bold text-[20px] ${arrowClass}`}>›</Text>
    </Pressable>
  );
}

interface FlightProblemSheetProps {
  routeText: string;
  onChoose: (state: FlightState) => void;
}

export function FlightProblemSheet({ routeText, onChoose }: FlightProblemSheetProps) {
  const t = useT();
  return (
    <SheetPanel>
      <View className="gap-2.5">
        <MonoLabel className="mt-1.5">{routeText}</MonoLabel>
        <Text className="font-inter-extrabold text-[22px] tracking-[-0.4px] text-ink">{t("whatHappened")}</Text>
        <Text className="mb-1 font-inter text-[14px] leading-5 text-text2">
          {t("whatHappenedHint")}
        </Text>
        <ProblemOption
          title={t("problemCancelled")}
          subtitle={t("problemCancelledHint")}
          icon="close"
          iconColor="red"
          boxClass="border-red-light"
          iconBoxClass="bg-red-soft"
          arrowClass="text-red"
          onPress={() => onChoose("cancelled")}
        />
        <ProblemOption
          title={t("problemDelayed")}
          subtitle={t("problemDelayedHint")}
          icon="clock"
          iconColor="orange-dark"
          boxClass="border-orange-light"
          iconBoxClass="bg-orange-soft"
          arrowClass="text-orange-dark"
          onPress={() => onChoose("delayed")}
        />
        <ProblemOption
          title={t("problemMissed")}
          subtitle={t("problemMissedHint")}
          icon="planeDeparture"
          iconColor="text2"
          boxClass="border-line"
          iconBoxClass="bg-stone"
          arrowClass="text-muted"
          onPress={() => onChoose("missed")}
        />
        <Pressable onPress={() => onChoose("on_time")} className="mt-1 h-11 items-center justify-center rounded-2xl active:bg-field">
          <Text className="font-inter-semibold text-[15px] text-muted">{t("everythingFine")}</Text>
        </Pressable>
      </View>
    </SheetPanel>
  );
}
