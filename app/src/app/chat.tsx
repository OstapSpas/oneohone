import { router } from "expo-router";
import { useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChatBubble, TypingBubble } from "@/components/ChatBubble";
import { DisruptionBanner } from "@/components/DisruptionBanner";
import { Icon } from "@/components/Icon";
import { QuickQuestions } from "@/components/QuickQuestions";
import { flightNumber } from "@/format";
import { useTopPadding } from "@/hooks";
import { useStore } from "@/store";
import type { Need } from "@/types";

const NEED_LABELS: Record<Need, string> = {
  wheelchair: "wheelchair",
  kids: "with kids",
  pet: "pet",
  luggage: "large luggage",
};

function EmptyChat({ onAsk }: { onAsk: (question: string) => void }) {
  return (
    <View className="gap-4">
      <View className="self-start rounded-3xl rounded-bl-md bg-bg p-4 shadow-sm">
        <Text className="text-lg text-ink">
          Hi! I know your flight and where you are. Ask me anything about the airport, in any language.
        </Text>
      </View>
      <QuickQuestions onAsk={onAsk} />
    </View>
  );
}

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const headerTopPadding = useTopPadding(12);
  const ticket = useStore((state) => state.ticket);
  const needs = useStore((state) => state.needs);
  const chat = useStore((state) => state.chat);
  const chatLoading = useStore((state) => state.chatLoading);
  const askBuddy = useStore((state) => state.askBuddy);
  const [text, setText] = useState("");
  const listRef = useRef<FlatList>(null);

  const subtitleParts: string[] = [];
  if (ticket) {
    subtitleParts.push(`Knows your flight ${flightNumber(ticket.flight_iata)}`);
  }
  for (const need of needs) {
    subtitleParts.push(NEED_LABELS[need]);
  }

  function send() {
    const message = text.trim();
    if (!message || chatLoading) {
      return;
    }
    setText("");
    askBuddy(message);
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <DisruptionBanner />
      <View className="flex-row items-center gap-3 border-b border-border bg-bg px-3 pb-3" style={{ paddingTop: headerTopPadding }}>
        <Pressable onPress={goBack} className="h-11 w-11 items-center justify-center" accessibilityLabel="Back">
          <Icon name="back" />
        </Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-ink">AI assistant</Text>
          {subtitleParts.length > 0 ? (
            <Text className="text-sm text-muted" numberOfLines={1}>
              {subtitleParts.join(" · ")}
            </Text>
          ) : null}
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={chat}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ChatBubble message={item} />}
        contentContainerClassName="gap-4 p-4"
        ListEmptyComponent={<EmptyChat onAsk={askBuddy} />}
        ListFooterComponent={chatLoading ? <TypingBubble /> : undefined}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
      />

      <View className="flex-row items-center gap-3 border-t border-border bg-bg px-4 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Ask in any language…"
          returnKeyType="send"
          onSubmitEditing={send}
          className="h-14 flex-1 rounded-full border border-border bg-surface px-5 text-lg text-ink"
        />
        <Pressable
          onPress={send}
          disabled={chatLoading}
          accessibilityLabel="Send"
          className={`h-14 w-14 items-center justify-center rounded-full bg-primary ${chatLoading ? "opacity-60" : ""}`}
        >
          <Icon name="send" color="white" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
