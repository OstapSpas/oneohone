import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, Text, View } from "react-native";
import Markdown from "react-native-markdown-display";

import colors from "@/colors";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import type { Action, Confidence, Source, UiChatMessage } from "@/types";

const markdownStyles = {
  body: { color: colors.ink, fontSize: 17, lineHeight: 25 },
  paragraph: { marginTop: 0, marginBottom: 0 },
  strong: { fontWeight: "700" as const },
  link: { color: colors.primary },
};

interface ConfidenceInfo {
  text: string;
  dotClass: string;
  textClass: string;
}

const CONFIDENCE: Record<Confidence, ConfidenceInfo> = {
  high: { text: "High confidence · direct source", dotClass: "bg-success", textClass: "text-success-text" },
  medium: { text: "Medium confidence · data may be outdated", dotClass: "bg-warning", textClass: "text-warning" },
  low: { text: "Low confidence · please double-check", dotClass: "bg-danger", textClass: "text-danger" },
};

function SourceChip({ source }: { source: Source }) {
  function openSource() {
    if (source.url) {
      WebBrowser.openBrowserAsync(source.url);
    }
  }
  return (
    <Pressable onPress={openSource} className="flex-row items-center gap-1 self-start rounded-full bg-surface px-3 py-1.5">
      <Text className="text-sm font-semibold text-ink">{source.title}</Text>
      {source.url ? <Icon name="external" color="ink" size={12} /> : null}
    </Pressable>
  );
}

function ConfidenceLine({ confidence }: { confidence: Confidence }) {
  const info = CONFIDENCE[confidence];
  return (
    <View className="flex-row items-center gap-2">
      <View className={`h-3 w-3 rounded-full ${info.dotClass}`} />
      <Text className={`flex-1 text-sm font-semibold ${info.textClass}`}>{info.text}</Text>
    </View>
  );
}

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
