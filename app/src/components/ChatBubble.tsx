import { router } from "expo-router";
import { Text, View } from "react-native";
import Markdown from "react-native-markdown-display";

import colors from "@/colors";
import { Button } from "@/components/Button";
import { ConfidenceLine } from "@/components/ConfidenceLine";
import { SourceChip } from "@/components/SourceChip";
import type { Action, UiChatMessage } from "@/types";

const markdownStyles = {
  body: { color: colors.ink, fontSize: 17, lineHeight: 25 },
  paragraph: { marginTop: 0, marginBottom: 0 },
  strong: { fontWeight: "700" as const },
  link: { color: colors.primary },
};

function runAction(action: Action) {
  if (action.type === "show_route") {
    router.navigate({ pathname: "/map", params: { routeTo: action.to_place_id } });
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
  if (action.screen === "disruption") {
    router.push("/disruption");
    return;
  }
  router.navigate("/flight");
}

function actionTitle(action: Action): string {
  if (action.type === "show_route") {
    return "Show route on map";
  }
  if (action.type === "show_places") {
    return "Show places on map";
  }
  if (action.screen === "disruption") {
    return "What should I do?";
  }
  if (action.screen === "map") {
    return "Open map";
  }
  return "Open my flight";
}

function ActionButton({ action }: { action: Action }) {
  const icon = action.type === "open_screen" && action.screen === "disruption" ? "warning" : "map";
  return <Button title={actionTitle(action)} icon={icon} variant="soft" onPress={() => runAction(action)} />;
}

interface ChatBubbleProps {
  message: UiChatMessage;
}

export function ChatBubble({ message }: ChatBubbleProps) {
  if (message.role === "user") {
    return (
      <View className="max-w-[85%] self-end rounded-3xl rounded-br-md bg-primary px-4 py-3">
        <Text className="text-lg text-white">{message.content}</Text>
      </View>
    );
  }

  const sources = message.sources ?? [];
  const actions = message.actions ?? [];

  return (
    <View className="max-w-[94%] gap-3 self-start rounded-3xl rounded-bl-md bg-bg p-4 shadow-sm">
      <Markdown style={markdownStyles}>{message.content}</Markdown>
      {sources.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {sources.map((source) => (
            <SourceChip key={source.title} source={source} />
          ))}
        </View>
      ) : null}
      {message.confidence ? <ConfidenceLine confidence={message.confidence} /> : null}
      {actions.map((action, index) => (
        <ActionButton key={index} action={action} />
      ))}
    </View>
  );
}

export function TypingBubble() {
  return (
    <View className="self-start rounded-3xl rounded-bl-md bg-bg px-4 py-3 shadow-sm">
      <Text className="text-lg text-muted">Thinking…</Text>
    </View>
  );
}
