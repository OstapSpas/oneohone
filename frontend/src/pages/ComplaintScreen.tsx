/**
 * Скарга авіакомпанії — генерується бекендом (LLM або шаблон),
 * користувач лише додає деталі й надсилає через будь-який клієнт пошти.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import type { ComplaintResponse } from '../api/types';
import { ScreenHeader } from '../components/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Loading,
  SectionTitle,
} from '../components/ui';
import { useNav } from '../navigation';
import { useApp } from '../state/AppContext';
import { colors, font, radius, space } from '../theme';

const DETAIL_HINTS = [
  'Затримка 5 годин, представник не допоміг',
  'Рейс скасували за 2 дні, заміну не запропонували',
  'Втратив багаж, компенсацію не виплатили',
];

export default function ComplaintScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { ticket, flight } = useApp();

  const [details, setDetails] = useState('');
  const [draft, setDraft] = useState<ComplaintResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const generate = useCallback(async () => {
    if (!ticket) return;
    setLoading(true);
    setError(null);
    try {
      const complaint = await api.writeComplaint({
        ticket,
        flight: flight ?? {
          flight_iata: ticket.flight_iata,
          status: 'cancelled',
          scheduled_dep: `${ticket.date}T15:40:00`,
          source: 'local',
          updated_at: new Date().toISOString(),
        },
        lang: 'uk',
        details: details.trim() || undefined,
      });
      setDraft(complaint);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setError(err instanceof api.ApiError ? err.friendly : 'Не вдалось скласти скаргу');
    } finally {
      setLoading(false);
    }
  }, [ticket, flight, details]);

  const fullText = useMemo(
    () => (draft ? `${draft.subject}\n\n${draft.body}` : ''),
    [draft],
  );

  const copy = useCallback(async () => {
    if (!fullText) return;
    await Clipboard.setStringAsync(fullText);
    setCopied(true);
    await Haptics.selectionAsync();
    setTimeout(() => setCopied(false), 2000);
  }, [fullText]);

  const share = useCallback(async () => {
    if (!fullText) return;
    await Share.share({ title: draft?.subject ?? 'Скарга', message: fullText });
  }, [fullText, draft]);

  const mailto = useMemo(() => {
    if (!draft) return null;
    const to = draft.to_email ?? '';
    return `mailto:${to}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(
      draft.body,
    )}`;
  }, [draft]);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space.lg,
          paddingBottom: insets.bottom + space.xxl,
          paddingHorizontal: space.lg,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <ScreenHeader
          title="Скарга"
          subtitle="Офіційна претензія до авіакомпанії"
          onBack={() => nav.goBack()}
        />

        {!ticket ? (
          <EmptyState
            icon="document-text-outline"
            title="Потрібен посадковий талон"
            hint="Скарга складається з даних вашого рейсу."
            action={<Button label="Сканувати талон" onPress={() => nav.navigate('scan')} />}
          />
        ) : (
          <>
            {/* --- Дані рейсу --- */}
            <Card>
              <SectionTitle title="Дані для скарги" />
              <Detail label="Пасажир" value={ticket.passenger_name} />
              <Detail label="Рейс" value={`${ticket.flight_iata} · ${ticket.from} → ${ticket.to}`} />
              <Detail label="PNR" value={ticket.pnr} last />
            </Card>

            {/* --- Деталі --- */}
            <Card style={{ marginTop: space.lg }}>
              <SectionTitle title="Що сталося" />
              <TextInput
                value={details}
                onChangeText={setDetails}
                placeholder="Опишіть ситуацію своїми словами (необовʼязково)"
                placeholderTextColor={colors.textFaint}
                multiline
                style={styles.input}
                textAlignVertical="top"
              />
              <View style={styles.hintRow}>
                {DETAIL_HINTS.map((hint) => (
                  <Pressable
                    key={hint}
                    onPress={() => setDetails(hint)}
                    style={({ pressed }) => [styles.hintChip, pressed && { opacity: 0.7 }]}
                  >
                    <AppText variant="caption" color={colors.textMuted}>
                      {hint}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            </Card>

            <Button
              label={draft ? 'Скласти заново' : 'Скласти скаргу'}
              icon="sparkles"
              onPress={() => void generate()}
              loading={loading}
              full
              style={{ marginTop: space.lg }}
            />

            {loading ? <Loading label="Генеруємо текст претензії…" /> : null}
            {error ? <ErrorNote message={error} onRetry={() => void generate()} /> : null}

            {draft ? (
              <>
                <Card style={{ marginTop: space.lg, borderColor: colors.accentDim }}>
                  <SectionTitle title="Готовий текст" />
                  <AppText variant="bodyStrong" style={{ marginBottom: space.sm }}>
                    {draft.subject}
                  </AppText>
                  <AppText variant="caption" color={colors.textMuted} style={{ lineHeight: 20 }}>
                    {draft.body}
                  </AppText>

                  {draft.to_email ? (
                    <View style={styles.emailRow}>
                      <Ionicons name="mail-outline" size={14} color={colors.accent} />
                      <AppText variant="caption" color={colors.accent}>
                        {draft.to_email}
                      </AppText>
                    </View>
                  ) : null}
                </Card>

                <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
                  <Button
                    label={copied ? 'Скопійовано' : 'Копіювати'}
                    icon={copied ? 'checkmark' : 'copy-outline'}
                    variant="secondary"
                    onPress={() => void copy()}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Поділитись"
                    icon="share-outline"
                    variant="secondary"
                    onPress={() => void share()}
                    style={{ flex: 1 }}
                  />
                </View>

                {mailto ? (
                  <Button
                    label="Надіслати поштою"
                    icon="send"
                    onPress={() => void Linking.openURL(mailto)}
                    full
                    style={{ marginTop: space.sm }}
                  />
                ) : null}
              </>
            ) : null}

            <Card style={{ marginTop: space.lg }}>
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <Ionicons name="information-circle-outline" size={18} color={colors.info} />
                <AppText variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
                  Авіакомпанія має відповісти протягом 2 місяців. Якщо відповіді немає —
                  звертайтесь до національного органу з прав пасажирів (Україна: ДАСУ,
                  Угорщина: NKH).
                </AppText>
              </View>
            </Card>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Detail({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.detail, !last && styles.detailBorder]}>
      <AppText variant="caption" color={colors.textMuted}>
        {label}
      </AppText>
      <AppText variant="bodyStrong">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  detail: {
    paddingVertical: space.md,
  },
  detailBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  input: {
    minHeight: 110,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    color: colors.text,
    padding: space.md,
    ...font.body,
  },
  hintRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.md,
  },
  hintChip: {
    paddingVertical: 6,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
