import { Pressable, TextInput, View } from "react-native";

import colors from "@/colors";
import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/useT";

interface FilterButtonProps {
  open: boolean;
  onPress: () => void;
}

function FilterButton({ open, onPress }: FilterButtonProps) {
  const t = useT();
  const layerClass = open ? "bg-blue-dark" : "bg-line";
  const faceClass = open ? "border-blue bg-blue" : "border-line bg-card";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("filters")}
      accessibilityState={{ expanded: open }}
      className="h-[51px] w-12"
    >
      {({ pressed }) => (
        <>
          <View className={`absolute left-0 top-[3px] h-12 w-12 rounded-2xl ${layerClass}`} />
          <View
            className={`h-12 w-12 items-center justify-center rounded-2xl border ${faceClass}`}
            style={{ transform: [{ translateY: pressed ? 3 : 0 }] }}
          >
            <Icon name="sliders" color={open ? "white" : "ink"} size={19} strokeWidth={2.2} />
          </View>
        </>
      )}
    </Pressable>
  );
}

interface SearchBarProps {
  query: string;
  onChangeQuery: (text: string) => void;
  filtersOpen: boolean;
  onToggleFilters: () => void;
}

export function SearchBar({ query, onChangeQuery, filtersOpen, onToggleFilters }: SearchBarProps) {
  const t = useT();
  return (
    <View className="flex-row gap-2">
      <View className="h-12 flex-1 flex-row items-center gap-2.5 rounded-2xl border border-line bg-card px-3.5">
        <Icon name="search" color="muted" size={18} strokeWidth={2.2} />
        <TextInput
          value={query}
          onChangeText={onChangeQuery}
          placeholder={t("searchPlaceholder")}
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={t("searchPlaces")}
          className="h-12 flex-1 font-inter text-[14.5px] text-ink"
        />
      </View>
      <FilterButton open={filtersOpen} onPress={onToggleFilters} />
    </View>
  );
}
