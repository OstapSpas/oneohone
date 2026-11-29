import { router } from "expo-router";
import { Text, View } from "react-native";
import Markdown from "react-native-markdown-display";

import colors from "@/colors";
import { Button } from "@/components/Button";
import { ConfidenceLine } from "@/components/ConfidenceLine";
import { Icon, type IconName } from "@/components/Icon";
import { SourceChip } from "@/components/SourceChip";
import { gateCode } from "@/mapBridge";
import { openMap } from "@/navigation";
import { useStore } from "@/store";
import type { Action, NavDestination, UiChatMessage } from "@/types";
import { useT, type TFunction } from "@/i18n/useT";

const markdownStyles = {
  body: { color: colors.ink, fontSize: 15, lineHeight: 21, fontFamily: "Inter_400Regular" },
  paragraph: { marginTop: 0, marginBottom: 6 },
  strong: { fontFamily: "Inter_600SemiBold", fontWeight: "600" as const },
  link: { color: colors.blue },
  ordered_list: { marginBottom: 6 },
  list_item: { color: colors.ink, fontSize: 14, lineHeight: 19, marginBottom: 4 },
  ordered_list_icon: { color: colors.blue, fontFamily: "JetBrainsMono_600SemiBold", marginRight: 8 },
  bullet_list_icon: { color: colors.blue, marginRight: 8 },
};

function destinationFor(placeId: string): NavDestination {
  if (placeId === "exit") {
    return { type: "exit" };
  }
  const code = gateCode(placeId);
  if (code) {
    return { type: "gate", id: code };
  }
  return { type: "place", id: placeId };
}

function runAction(action: Action) {
  if (action.type === "show_route") {
    openMap(destinationFor(action.to_place_id));
    return;
  }
  if (action.type === "show_places") {
    router.navigate({ pathname: "/map", params: { places: action.place_ids.join(",") } });
    return;
  }
  if (action.screen === "map") {
    router.navigate("/map");
    return;
  }
  if (action.screen === "disruption" && useStore.getState().ticket) {
    router.push("/disruption");
    return;
  }
  router.navigate("/flight");
}

function actionTitle(action: Action, t: TFunction): string {
  if (action.type === "show_route") {
    return t("actionRoute");
  }
  if (action.type === "show_places") {
    return t("actionPlaces");
  }
  if (action.screen === "disruption") {
    return t("actionDisruption");
  }
  if (action.screen === "map") {
    return t("actionMap");
  }
  return t("actionFlight");
}

function actionIcon(action: Action): IconName {
  if (action.type === "open_screen" && action.screen === "disruption") {
    return "warning";
  }
  if (action.type === "open_screen" && action.screen === "flight") {
    return "plane";
  }
  return "map";
}

function BuddyAvatar() {
  return (
    <View className="h-[30px] w-[30px] items-center justify-center rounded-[10px] bg-blue">
      <Icon name="plane" color="white" size={15} strokeWidth={2.2} />
    </View>
  );
}

function UserAvatar({ initial }: { initial: string }) {
  return (
    <View className="h-[30px] w-[30px] items-center justify-center rounded-full bg-ink">
      <Text className="font-inter-bold text-[13px] text-white">{initial}</Text>
    </View>
  );
}

interface ChatBubbleProps {
  message: UiChatMessage;
  userInitial: string;
}

export function ChatBubble({ message, userInitial }: ChatBubbleProps) {
  const t = useT();
  if (message.role === "user") {
    return (
      <View className="flex-row items-end justify-end gap-2">
        <View className="max-w-[78%] rounded-[20px] rounded-br-md bg-blue px-3.5 py-2.5">
          <Text className="font-inter text-[15px] leading-[21px] text-white">{message.content}</Text>
        </View>
        <UserAvatar initial={userInitial} />
      </View>
    );
  }

  const sources = message.sources ?? [];
  const actions = message.actions ?? [];

  return (
    <View className="flex-row items-end gap-2">
      <BuddyAvatar />
      <View className="flex-1 gap-2 rounded-[20px] rounded-bl-md border border-line bg-card px-3.5 py-3">
        <Markdown style={markdownStyles}>{message.content}</Markdown>
        {sources.length > 0 || message.confidence ? (
          <View className="flex-row flex-wrap items-center gap-1.5">
            {sources.map((source) => (
              <SourceChip key={source.title} source={source} />
            ))}
            {message.confidence ? <ConfidenceLine confidence={message.confidence} /> : null}
          </View>
        ) : null}
        {actions.map((action, index) => (
          <Button
            key={index}
            variant="soft"
            title={actionTitle(action, t)}
            icon={actionIcon(action)}
            width="full"
            height={42}
            radius={14}
            fontSize={14}
            onPress={() => runAction(action)}
          />
        ))}
      </View>
    </View>
  );
}

export function TypingBubble() {
  const t = useT();
  return (
    <View className="flex-row items-end gap-2">
      <BuddyAvatar />
      <View className="rounded-[20px] rounded-bl-md border border-line bg-card px-3.5 py-3">
        <Text className="font-inter text-[15px] text-muted">{t("thinking")}</Text>
      </View>
    </View>
  );
}
