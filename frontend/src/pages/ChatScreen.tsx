/**
 * AI-чат. Бекенд повертає не лише текст, а й `actions` — тож відповідь
 * може сама відкрити карту з маршрутом або екран рейсу.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import type { ChatAction, ChatResponse, Source } from '../api/types';
import { ScreenHeader } from '../components/shared';
import { AppText, Badge, Card, Chip, ErrorNote } from '../components/ui';
import { useNav } from '../navigation';
import { useApp } from '../state/AppContext';
import { colors, font, radius, space } from '../theme';

interface Bubble {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: Source[];
  actions?: ChatAction[];
  confidence?: string;
}

const SUGGESTIONS = [
  'Де найближча аптека?',
  'Скільки йти до мого гейта?',
  'Де поїсти недорого?',
  'Що робити, якщо рейс скасували?',
  'Де курити?',
  'Як дістатись до центру?',
];

export default function ChatScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { ticket, flight, currentPlaceId, chatHistory, pushChat, resetChat } = useApp();

  const [bubbles, setBubbles] = useState<Bubble[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: ticket
        ? `Вітаю, ${ticket.passenger_name.split(' ')[0]}! Я знаю ваш рейс ${ticket.flight_iata} і термінал. Запитуйте будь-що — покажу маршрут, поясню права, знайду каву.`
        : 'Вітаю! Я помічник аеропорту BUD. Можу показати маршрут, знайти їжу, пояснити права пасажира. Скануйте квиток — і я знатиму ваш рейс.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // підтягуємо історію зі стану застосунку
  useEffect(() => {
    if (chatHistory.length > 0) {
      setBubbles((prev) => [
        ...prev,
        ...chatHistory
          .filter((message) => !prev.some((b) => b.text === message.content && b.role === message.role))
          .map((message, index) => ({
            id: `hist-${index}-${message.content.slice(0, 10)}`,
            role: message.role,
            text: message.content,
          })),
      ]);
    }
  }, [chatHistory]);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || sending) return;

      setInput('');
      setError(null);
      setSending(true);
      setBubbles((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', text: message },
      ]);
      pushChat({ role: 'user', content: message });
      scrollToEnd();

      try {
        const response: ChatResponse = await api.chat({
          message,
          lang: 'uk',
          ticket,
          flight,
          location_node: currentPlaceId,
          needs: [],
          history: chatHistory.slice(-6),
        });

        setBubbles((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: response.answer,
            sources: response.sources,
            actions: response.actions,
            confidence: response.confidence,
          },
        ]);
        pushChat({ role: 'assistant', content: response.answer });
        scrollToEnd();
      } catch (err) {
        setError(err instanceof api.ApiError ? err.friendly : 'Помічник недоступний');
      } finally {
        setSending(false);
      }
    },
    [sending, ticket, flight, currentPlaceId, chatHistory, pushChat, scrollToEnd],
  );

  const runAction = useCallback(
    (action: ChatAction) => {
      if (action.type === 'show_route') {
        nav.navigate('map', { toPlaceId: action.to_place_id });
      } else if (action.type === 'show_places') {
        nav.navigate('map', {});
      } else if (action.type === 'open_screen') {
        if (action.screen === 'map') nav.navigate('map');
        else if (action.screen === 'flight') nav.navigate('flight');
        else nav.navigate('rights', { disruption: true });
      }
    },
    [nav],
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      <View style={{ paddingHorizontal: space.lg, paddingTop: insets.top + space.lg }}>
        <ScreenHeader
          title="AI-помічник"
          subtitle="Знає термінал, ваш рейс і правила"
          right={
            <Pressable onPress={resetChat} hitSlop={8} style={styles.iconButton}>
              <Ionicons name="trash-outline" size={17} color={colors.textMuted} />
            </Pressable>
          }
        />
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: space.lg,
          paddingBottom: space.lg,
          gap: space.md,
        }}
        onContentSizeChange={scrollToEnd}
      >
        {bubbles.map((bubble) => (
          <BubbleView key={bubble.id} bubble={bubble} onAction={runAction} />
        ))}

        {sending ? (
          <View style={styles.typing}>
            <ActivityIndicator color={colors.accent} size="small" />
            <AppText variant="caption" color={colors.textMuted}>
              Помічник думає…
            </AppText>
          </View>
        ) : null}

        {error ? <ErrorNote message={error} /> : null}

        {bubbles.length <= 1 ? (
          <View style={styles.suggestions}>
            <AppText variant="caption" color={colors.textFaint} style={{ marginBottom: space.sm }}>
              Спробуйте запитати
            </AppText>
            <View style={styles.chipWrap}>
              {SUGGESTIONS.map((suggestion) => (
                <Chip key={suggestion} label={suggestion} onPress={() => void send(suggestion)} />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.inputBar,
          { paddingBottom: Math.max(insets.bottom, space.md) + 62 },
        ]}
      >
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Запитайте будь-що…"
          placeholderTextColor={colors.textFaint}
          multiline
          maxLength={400}
          style={styles.input}
          onSubmitEditing={() => void send(input)}
          returnKeyType="send"
        />
        <Pressable
          onPress={() => void send(input)}
          disabled={!input.trim() || sending}
          style={[
            styles.sendButton,
            (!input.trim() || sending) && { opacity: 0.4 },
          ]}
        >
          <Ionicons name="arrow-up" size={20} color={colors.bg} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

// --- Бульбашка повідомлення -------------------------------------------
function BubbleView({
  bubble,
  onAction,
}: {
  bubble: Bubble;
  onAction: (action: ChatAction) => void;
}) {
  const mine = bubble.role === 'user';

  return (
    <View style={[styles.bubbleRow, mine && { justifyContent: 'flex-end' }]}>
      {!mine ? (
        <View style={styles.avatar}>
          <Ionicons name="sparkles" size={15} color={colors.accent} />
        </View>
      ) : null}

      <View style={{ maxWidth: '82%', gap: space.sm }}>
        <View
          style={[
            styles.bubble,
            mine
              ? { backgroundColor: colors.accentDim, borderColor: colors.accentDim }
              : { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <AppText variant="body" color={mine ? colors.bg : colors.text}>
            {bubble.text}
          </AppText>
        </View>

        {/* дії з відповіді */}
        {bubble.actions && bubble.actions.length > 0 ? (
          <View style={{ gap: space.sm }}>
            {bubble.actions.map((action, index) => (
              <Pressable
                key={`${action.type}-${index}`}
                onPress={() => onAction(action)}
                style={styles.actionButton}
              >
                <Ionicons
                  name={
                    action.type === 'show_route'
                      ? 'navigate'
                      : action.type === 'open_screen'
                        ? 'open-outline'
                        : 'list'
                  }
                  size={15}
                  color={colors.accent}
                />
                <AppText variant="caption" color={colors.accent} style={{ flex: 1 }}>
                  {action.type === 'show_route'
                    ? 'Показати маршрут'
                    : action.type === 'show_places'
                      ? 'Показати на карті'
                      : action.screen === 'disruption'
                        ? 'Що робити далі'
                        : action.screen === 'flight'
                          ? 'Статус рейсу'
                          : 'Відкрити карту'}
                </AppText>
                <Ionicons name="chevron-forward" size={13} color={colors.accent} />
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* джерела та впевненість */}
        {bubble.sources && bubble.sources.length > 0 ? (
          <View style={{ gap: 3 }}>
            {bubble.sources.map((source) => (
              <AppText key={source.title} variant="caption" color={colors.textFaint}>
                джерело: {source.title}
              </AppText>
            ))}
          </View>
        ) : null}

        {bubble.confidence && bubble.confidence !== 'high' ? (
          <Badge
            label={bubble.confidence === 'low' ? 'низька впевненість' : 'перевірте інформацію'}
            color={colors.warn}
            background={colors.warnGlow}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bubbleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentGlow,
    borderWidth: 1,
    borderColor: colors.accentDim,
  },
  bubble: {
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentDim,
    backgroundColor: colors.accentGlow,
  },
  typing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  suggestions: {
    marginTop: space.md,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.bgElevated,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: space.lg,
    paddingTop: 12,
    paddingBottom: 12,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontSize: 15,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
});
