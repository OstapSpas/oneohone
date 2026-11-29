import { useRef } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChatBubble, TypingBubble } from "@/components/ChatBubble";
import { ChatInput } from "@/components/ChatInput";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon } from "@/components/Icon";
import { LogoBadge } from "@/components/LogoBadge";
import { MonoLabel } from "@/components/MonoLabel";
import { QuickQuestions } from "@/components/QuickQuestions";
import { flightNumber, passengerFirstName } from "@/format";
import { DEFAULT_AIRPORT, useStore } from "@/store";
import type { Need, UiChatMessage } from "@/types";

const NEED_LABELS: Record<Need, string> = {
  wheelchair: "Wheelchair",
  kids: "With kids",
  pet: "Pet",
  luggage: "Large luggage",
};

const DEFAULT_LOCATION = "SkyCourt";

function useContextChips(): string[] {
  const ticket = useStore((state) => state.ticket);
  const needs = useStore((state) => state.needs);
  const airport = useStore((state) => state.airport);
  const chips: string[] = [];
  if (ticket) {
    chips.push(flightNumber(ticket.flight_iata));
  }
  if (airport && airport.iata !== DEFAULT_AIRPORT) {
    chips.push(airport.city);
  } else {
    chips.push(DEFAULT_LOCATION);
  }
  for (const need of needs) {
    chips.push(NEED_LABELS[need]);
  }
  return chips;
}

interface WelcomeProps {
  firstName: string;
  chips: string[];
  onAsk: (question: string) => void;
}

function Welcome({ firstName, chips, onAsk }: WelcomeProps) {
  const greeting = firstName ? `Hi ${firstName}, how can I help?` : "Hi, how can I help?";
  return (
    <ScrollView contentContainerClassName="flex-grow justify-center gap-[22px] px-5 py-4" keyboardShouldPersistTaps="handled">
      <View className="items-center">
        <FadeInUp index={0} className="mb-[18px]">
          <LogoBadge size={72} radius={24} depth={6} iconSize={34} />
        </FadeInUp>
        <FadeInUp index={1} className="items-center">
          <Text className="text-center font-inter-extrabold text-[26px] leading-[30px] tracking-[-0.6px] text-ink">{greeting}</Text>
          <Text className="mt-2 text-center font-inter text-[15px] leading-[22px] text-text2">
            Ask me anything about the airport.{"\n"}I already know your trip.
          </Text>
        </FadeInUp>
        <FadeInUp index={2} className="mt-3 flex-row flex-wrap justify-center gap-1.5">
          {chips.map((chip) => (
            <View key={chip} className="rounded-[9px] border border-line bg-card px-[9px] py-[5px]">
              <MonoLabel colorClass="text-text2" sizeClass="text-[10.5px] tracking-[1px]">
                {chip}
              </MonoLabel>
            </View>
          ))}
        </FadeInUp>
      </View>
      <QuickQuestions onAsk={onAsk} />
    </ScrollView>
  );
}

interface ChatHeaderProps {
  chips: string[];
  onNewChat: () => void;
}

function ChatHeader({ chips, onNewChat }: ChatHeaderProps) {
  return (
    <View className="flex-row items-center gap-2.5 border-b border-line bg-bg px-4 pb-3">
      <View className="h-11 w-10">
        <View className="absolute left-0 top-[3px] h-10 w-10 rounded-[14px] bg-blue-dark" />
        <View className="h-10 w-10 items-center justify-center rounded-[14px] bg-blue">
          <Icon name="plane" color="white" size={20} />
        </View>
      </View>
      <View className="flex-1">
        <Text className="font-inter-extrabold text-[17px] text-ink">BUD Buddy</Text>
        <MonoLabel sizeClass="text-[10px] tracking-[0.8px]" className="mt-0.5">
          {["Knows", ...chips].join(" · ")}
        </MonoLabel>
      </View>
      <Pressable
        onPress={onNewChat}
        accessibilityLabel="New chat"
        className="h-10 w-10 items-center justify-center rounded-full border border-line bg-card active:bg-bg"
      >
        <Icon name="edit" size={18} />
      </Pressable>
    </View>
  );
}

interface ConversationProps {
  chat: UiChatMessage[];
  loading: boolean;
  userInitial: string;
}

function Conversation({ chat, loading, userInitial }: ConversationProps) {
  const listRef = useRef<FlatList>(null);
  return (
    <FlatList
      ref={listRef}
      data={chat}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <FadeInUp distance={14}>
          <ChatBubble message={item} userInitial={userInitial} />
        </FadeInUp>
      )}
      contentContainerClassName="flex-grow justify-end gap-3 px-3.5 pb-1.5 pt-3.5"
      ListFooterComponent={loading ? <TypingBubble /> : undefined}
      onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
      keyboardShouldPersistTaps="handled"
    />
  );
}

export default function AssistantScreen() {
  const insets = useSafeAreaInsets();
  const ticket = useStore((state) => state.ticket);
  const chat = useStore((state) => state.chat);
  const chatLoading = useStore((state) => state.chatLoading);
  const askBuddy = useStore((state) => state.askBuddy);
  const clearChat = useStore((state) => state.clearChat);
  const chips = useContextChips();

  const firstName = ticket?.passenger_name ? passengerFirstName(ticket.passenger_name) : "";
  const userInitial = firstName ? firstName.charAt(0) : "?";
  const isEmpty = chat.length === 0 && !chatLoading;

  return (
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View className="flex-1" style={{ paddingTop: insets.top + (isEmpty ? 0 : 6) }}>
        {isEmpty ? (
          <Welcome firstName={firstName} chips={chips} onAsk={askBuddy} />
        ) : (
          <>
            <ChatHeader chips={chips} onNewChat={clearChat} />
            <Conversation chat={chat} loading={chatLoading} userInitial={userInitial} />
          </>
        )}
      </View>
      <View className="pb-3">
        <ChatInput onSend={askBuddy} disabled={chatLoading} />
      </View>
    </KeyboardAvoidingView>
  );
}
