/**
 * Екран рейсу. Показує статус, таймлайн і — головне — режим збою:
 * якщо рейс скасовано або затримано, першим екраном іде план дій,
 * а не сухе табло.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as api from '../api/client';
import type { FlightStatus } from '../api/types';
import {
  FlightSummaryCard,
  InfoCard,
  QuickAction,
  ScreenHeader,
  TicketDetails,
  hhmm,
  humanizeMinutes,
  minutesUntil,
  prettyDate,
} from '../components/shared';
import {
  AppText,
  Badge,
  Button,
  Card,
  Chip,
  Divider,
  ErrorNote,
  Loading,
  SectionTitle,
} from '../components/ui';
import { useNav } from '../navigation';
import { useApp } from '../state/AppContext';
import { colors, radius, space, statusTheme } from '../theme';

export default function FlightScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { ticket, flight, flightLoading, flightError, refreshFlight, setTicket } = useApp();

  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  // автооновлення кожні 60 с, поки екран відкритий
  useEffect(() => {
    const timer = setInterval(() => void refreshFlight(true), 60_000);
    return () => clearInterval(timer);
  }, [refreshFlight]);

  const applyDemo = useCallback(
    async (status: FlightStatus['status'], delay?: number) => {
      if (!ticket) return;
      setDemoBusy(status);
      setDemoError(null);
      try {
        await api.setDemoFlight({
          flight_iata: ticket.flight_iata,
          status,
          delay_min: delay,
          gate: status === 'cancelled' ? undefined : 'A12',
        });
        await refreshFlight(true);
      } catch (error) {
        setDemoError(error instanceof api.ApiError ? error.friendly : 'Не вдалось змінити стан');
      } finally {
        setDemoBusy(null);
      }
    },
    [ticket, refreshFlight],
  );

  const resetDemo = useCallback(async () => {
    setDemoBusy('reset');
    setDemoError(null);
    try {
      await api.resetDemoFlight();
      await refreshFlight(true);
    } catch (error) {
      setDemoError(error instanceof api.ApiError ? error.friendly : 'Не вдалось скинути');
    } finally {
      setDemoBusy(null);
    }
  }, [refreshFlight]);

  if (!ticket) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + space.lg }]}>
        <View style={{ paddingHorizontal: space.lg }}>
          <ScreenHeader title="Рейс" subtitle="Спершу скануйте посадковий талон" />
          <Button label="Сканувати QR" icon="scan-outline" onPress={() => nav.navigate('scan')} full />
        </View>
      </View>
    );
  }

  const theme = statusTheme[flight?.status ?? 'scheduled'];
  const disrupted = flight?.status === 'cancelled' || flight?.status === 'delayed';
  const departureIn = minutesUntil(flight?.estimated_dep ?? flight?.scheduled_dep);
  const boardingIn = minutesUntil(flight?.boarding_start);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + space.lg,
        paddingBottom: insets.bottom + 110,
        paddingHorizontal: space.lg,
      }}
      refreshControl={
        <RefreshControl
          refreshing={flightLoading}
          onRefresh={() => void refreshFlight()}
          tintColor={colors.accent}
        />
      }
    >
      <ScreenHeader
        title="Ваш рейс"
        subtitle={`${ticket.passenger_name} · PNR ${ticket.pnr}`}
        right={
          <Button
            label=""
            icon="refresh"
            variant="ghost"
            onPress={() => void refreshFlight()}
            loading={flightLoading}
          />
        }
      />

      {flightLoading && !flight ? (
        <Loading label="Отримуємо статус рейсу…" />
      ) : (
        <FlightSummaryCard flight={flight} ticket={ticket} onPress={() => {}} />
      )}

      {flightError ? (
        <View style={{ marginTop: space.md }}>
          <ErrorNote message={flightError} onRetry={() => void refreshFlight()} />
        </View>
      ) : null}

      {/* --- Режим збою: план дій понад усім --- */}
      {disrupted ? (
        <Card
          style={{
            marginTop: space.lg,
            borderColor: theme.fg,
            backgroundColor: theme.bg,
          }}
        >
          <View style={styles.disruptionHeader}>
            <Ionicons
              name={flight?.status === 'cancelled' ? 'close-circle' : 'time'}
              size={26}
              color={theme.fg}
            />
            <View style={{ flex: 1 }}>
              <AppText variant="subtitle" color={theme.fg}>
                {flight?.status === 'cancelled' ? 'Рейс скасовано' : `Затримка ${flight?.delay_min ?? 0} хв`}
              </AppText>
              <AppText variant="caption" color={colors.textMuted}>
                {flight?.status === 'cancelled'
                  ? 'Ви маєте право на компенсацію та допомогу'
                  : `Новий час вильоту: ${hhmm(flight?.estimated_dep)}`}
              </AppText>
            </View>
          </View>

          <Divider style={{ marginVertical: space.md, backgroundColor: `${theme.fg}44` }} />

          <AppText variant="label" color={colors.textMuted} style={{ marginBottom: space.sm }}>
            Що робити зараз
          </AppText>

          <View style={{ gap: space.sm }}>
            <DisruptionStep
              index={1}
              text={
                flight?.status === 'cancelled'
                  ? 'Підійдіть до стійки перевізника — вам зобовʼязані запропонувати альтернативний рейс.'
                  : 'Залишайтесь у зоні вильоту: гейт може змінитись, посадка почнеться пізніше.'
              }
            />
            <DisruptionStep
              index={2}
              text="Вимагайте ваучер на їжу та напої — це ваше право за EU261 при очікуванні понад 2 години."
            />
            <DisruptionStep
              index={3}
              text="Збережіть усі чеки та посадковий талон — вони знадобляться для компенсації."
            />
          </View>

          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
            <Button
              label="Мої права"
              icon="shield-checkmark-outline"
              onPress={() => nav.navigate('rights')}
              style={{ flex: 1 }}
            />
            <Button
              label="Скарга"
              icon="document-text-outline"
              variant="secondary"
              onPress={() => nav.navigate('complaint', { disruption: true })}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      ) : null}

      {/* --- Табло --- */}
      <Card style={{ marginTop: space.lg }}>
        <SectionTitle title="Табло" />
        <View style={styles.boardRow}>
          <BoardCell label="Статус" value={theme.label} color={theme.fg} />
          <BoardCell label="Гейт" value={flight?.gate ?? '—'} />
          <BoardCell label="Термінал" value={flight?.terminal ?? '2A'} />
        </View>
        <Divider style={{ marginVertical: space.md }} />
        <View style={styles.boardRow}>
          <BoardCell label="За розкладом" value={hhmm(flight?.scheduled_dep)} />
          <BoardCell
            label="Очікується"
            value={hhmm(flight?.estimated_dep ?? flight?.scheduled_dep)}
            color={flight?.delay_min ? colors.warn : colors.text}
          />
          <BoardCell label="Посадка" value={hhmm(flight?.boarding_start)} color={colors.accent} />
        </View>
        <Divider style={{ marginVertical: space.md }} />
        <View style={styles.boardRow}>
          <BoardCell label="До вильоту" value={humanizeMinutes(departureIn)} />
          <BoardCell label="До посадки" value={humanizeMinutes(boardingIn)} />
          <BoardCell label="Дата" value={prettyDate(flight?.scheduled_dep ?? ticket.date)} />
        </View>
      </Card>

      {/* --- Таймлайн --- */}
      <Card style={{ marginTop: space.md }}>
        <SectionTitle title="Хід подій" />
        <Timeline flight={flight} />
      </Card>

      {/* --- Квиток --- */}
      <View style={{ marginTop: space.lg }}>
        <SectionTitle title="Посадковий талон" />
        <TicketDetails ticket={ticket} />
      </View>

      {/* --- Швидкі дії --- */}
      <View style={styles.quickRow}>
        <QuickAction
          icon="map-outline"
          label="До гейта"
          onPress={() =>
            nav.navigate('map', {
              toPlaceId: `gate_${(flight?.gate ?? 'a2').toLowerCase().replace(/[^a-z0-9]/g, '')}`,
            })
          }
        />
        <QuickAction
          icon="camera-outline"
          label="Де я?"
          tint={colors.info}
          onPress={() => nav.navigate('locate')}
        />
        <QuickAction
          icon="bed-outline"
          label="Готелі"
          tint={colors.success}
          onPress={() => nav.navigate('hotels')}
        />
      </View>

      {/* --- Демо-перемикач --- */}
      <Card style={{ marginTop: space.lg, borderColor: colors.borderStrong }}>
        <View style={styles.demoHeader}>
          <Ionicons name="flask-outline" size={16} color={colors.textFaint} />
          <AppText variant="caption" color={colors.textFaint}>
            Демо-режим сцени
          </AppText>
        </View>
        <AppText variant="caption" color={colors.textMuted} style={{ marginBottom: space.sm }}>
          Миттєво показати режим збою — без реального скасування рейсу.
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Chip
            label="Скасувати"
            icon="close-circle-outline"
            onPress={() => void applyDemo('cancelled')}
          />
          <Chip
            label="Затримати 45 хв"
            icon="time-outline"
            onPress={() => void applyDemo('delayed', 45)}
          />
          <Chip label="Посадка" icon="enter-outline" onPress={() => void applyDemo('boarding')} />
          <Chip label="Скинути" icon="refresh-outline" onPress={() => void resetDemo()} />
        </View>
        {demoBusy ? (
          <AppText variant="caption" color={colors.accent} style={{ marginTop: space.sm }}>
            Застосовуємо…
          </AppText>
        ) : null}
        {demoError ? (
          <View style={{ marginTop: space.sm }}>
            <ErrorNote message={demoError} />
          </View>
        ) : null}
      </Card>

      <Button
        label="Сканувати інший квиток"
        icon="scan-outline"
        variant="ghost"
        onPress={() => nav.navigate('scan')}
        full
        style={{ marginTop: space.lg }}
      />

      <Button
        label="Скинути квиток"
        icon="trash-outline"
        variant="ghost"
        onPress={() => {
          Alert.alert('Скинути квиток?', 'Дані рейсу й історія будуть видалені з цього пристрою.', [
            { text: 'Скасувати', style: 'cancel' },
            {
              text: 'Скинути',
              style: 'destructive',
              onPress: () => {
                void setTicket(null);
                nav.resetTo('home');
              },
            },
          ]);
        }}
        full
        style={{ marginTop: space.sm }}
      />
    </ScrollView>
  );
}

// --- Дрібні підкомпоненти ---------------------------------------------
function BoardCell({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <AppText variant="caption" color={colors.textFaint}>
        {label}
      </AppText>
      <AppText variant="bodyStrong" color={color ?? colors.text} numberOfLines={1}>
        {value}
      </AppText>
    </View>
  );
}

function DisruptionStep({ index, text }: { index: number; text: string }) {
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepIndex}>
        <AppText variant="caption" color={colors.bg} style={{ fontWeight: '800' }}>
          {index}
        </AppText>
      </View>
      <AppText variant="caption" color={colors.text} style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
}

function Timeline({ flight }: { flight: FlightStatus | null }) {
  const steps: { label: string; time: string; done: boolean; active: boolean }[] = [
    {
      label: 'Реєстрація та багаж',
      time: 'за 3 год',
      done: true,
      active: false,
    },
    {
      label: 'Контроль безпеки',
      time: 'за 1 год 30 хв',
      done: true,
      active: false,
    },
    {
      label: 'Біля гейта',
      time: 'за 35 хв',
      done: false,
      active: flight?.status === 'boarding',
    },
    {
      label: 'Посадка',
      time: hhmm(flight?.boarding_start),
      done: flight?.status === 'departed',
      active: flight?.status === 'boarding',
    },
    {
      label: 'Виліт',
      time: hhmm(flight?.estimated_dep ?? flight?.scheduled_dep),
      done: flight?.status === 'departed',
      active: false,
    },
  ];

  return (
    <View style={{ gap: space.md }}>
      {steps.map((step, index) => (
        <View key={step.label} style={styles.timelineRow}>
          <View style={styles.timelineTrack}>
            <View
              style={[
                styles.timelineDot,
                step.done && { backgroundColor: colors.accent, borderColor: colors.accent },
                step.active && { borderColor: colors.accent },
              ]}
            />
            {index < steps.length - 1 ? <View style={styles.timelineLine} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: space.xs }}>
            <AppText
              variant="bodyStrong"
              color={step.active ? colors.accent : step.done ? colors.text : colors.textMuted}
            >
              {step.label}
            </AppText>
            <AppText variant="caption" color={colors.textFaint}>
              {step.time}
            </AppText>
          </View>
          {step.active ? (
            <Badge label="зараз" color={colors.accent} background={colors.accentGlow} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  disruptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  boardRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  stepIndex: {
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  timelineTrack: {
    alignItems: 'center',
    width: 14,
  },
  timelineDot: {
    width: 13,
    height: 13,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
  },
  timelineLine: {
    flex: 1,
    width: 1.5,
    backgroundColor: colors.border,
    marginTop: 2,
  },
  quickRow: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  demoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: space.xs,
  },
});
