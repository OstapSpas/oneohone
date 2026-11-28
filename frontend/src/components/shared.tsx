/**
 * Спільні віджети, які використовують кілька екранів.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { FlightStatus, Ticket } from '../api/types';
import { useNav } from '../navigation';
import { colors, font, radius, space, statusTheme } from '../theme';
import { AppText, Badge, Card, Row } from './ui';

/** «HH:MM» з ISO-рядка (з урахуванням зсуву, який уже є в рядку). */
export function hhmm(iso?: string | null): string {
  if (!iso) return '—';
  const match = iso.match(/T(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : '—';
}

/** «22 червня» з ISO-рядка. */
export function prettyDate(iso?: string | null): string {
  if (!iso) return '—';
  const months = [
    'січня', 'лютого', 'березня', 'квітня', 'травня', 'червня',
    'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня',
  ];
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso;
  const month = months[Number(match[2]) - 1] ?? '';
  return `${Number(match[3])} ${month}`;
}

/** Скільки хвилин лишилось до події (негативне — подія минула). */
export function minutesUntil(iso?: string | null): number | null {
  if (!iso) return null;
  const target = Date.parse(iso);
  if (Number.isNaN(target)) return null;
  return Math.round((target - Date.now()) / 60000);
}

/** «через 2 год 15 хв» / «12 хв тому». */
export function humanizeMinutes(minutes: number | null): string {
  if (minutes === null) return '—';
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  const body = hours > 0 ? `${hours} год ${mins} хв` : `${mins} хв`;
  return minutes >= 0 ? `через ${body}` : `${body} тому`;
}

// --- Шапка екрана ------------------------------------------------------
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable onPress={onBack} style={styles.backButton} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <AppText variant="title">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
    </View>
  );
}

// --- Компактна картка рейсу -------------------------------------------
export function FlightSummaryCard({
  flight,
  ticket,
  onPress,
}: {
  flight: FlightStatus | null;
  ticket: Ticket | null;
  onPress?: () => void;
}) {
  const nav = useNav();
  const theme = statusTheme[(flight?.status ?? 'scheduled') as keyof typeof statusTheme];

  return (
    <Card onPress={onPress ?? (() => nav.navigate('flight'))} glow={theme.fg}>
      <View style={styles.rowBetween}>
        <View>
          <AppText variant="caption" color={colors.textMuted}>
            {ticket ? `${ticket.airline_iata} · ${prettyDate(ticket.date)}` : 'Рейс'}
          </AppText>
          <AppText variant="hero" style={{ marginTop: 2 }}>
            {flight?.flight_iata ?? ticket?.flight_iata ?? '—'}
          </AppText>
        </View>
        <Badge label={theme.label} color={theme.fg} background={theme.bg} />
      </View>

      <View style={styles.flightPath}>
        <View style={{ flex: 1 }}>
          <AppText variant="title">{ticket?.from ?? 'BUD'}</AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {hhmm(flight?.scheduled_dep)}
          </AppText>
        </View>
        <View style={styles.pathLine}>
          <View style={styles.pathDash} />
          <Ionicons name="airplane" size={17} color={theme.fg} />
          <View style={styles.pathDash} />
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <AppText variant="title">{ticket?.to ?? '—'}</AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {flight?.gate ? `гейт ${flight.gate}` : 'гейт —'}
          </AppText>
        </View>
      </View>

      {flight?.status === 'delayed' && flight.delay_min ? (
        <View style={styles.noticeRow}>
          <Ionicons name="time-outline" size={15} color={colors.warn} />
          <AppText variant="caption" color={colors.warn}>
            Затримка {flight.delay_min} хв · виліт {hhmm(flight.estimated_dep)}
          </AppText>
        </View>
      ) : null}

      {flight?.status === 'cancelled' ? (
        <View style={styles.noticeRow}>
          <Ionicons name="close-circle-outline" size={15} color={colors.danger} />
          <AppText variant="caption" color={colors.danger}>
            Рейс скасовано — перевірте свої права
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

// --- Плитка швидкої дії ------------------------------------------------
export function QuickAction({
  icon,
  label,
  onPress,
  tint = colors.accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.quickAction, pressed && { opacity: 0.7 }]}
    >
      <View style={[styles.quickIcon, { backgroundColor: `${tint}22`, borderColor: `${tint}55` }]}>
        <Ionicons name={icon} size={21} color={tint} />
      </View>
      <AppText variant="caption" color={colors.text} center style={{ marginTop: space.sm }}>
        {label}
      </AppText>
    </Pressable>
  );
}

// --- Картка «потрібно знати» ------------------------------------------
export function InfoCard({
  icon,
  title,
  body,
  tint = colors.info,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  tint?: string;
  onPress?: () => void;
}) {
  const content = (
    <View style={[styles.infoCard, { borderColor: `${tint}44`, backgroundColor: `${tint}11` }]}>
      <Ionicons name={icon} size={18} color={tint} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong" color={tint}>
          {title}
        </AppText>
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
          {body}
        </AppText>
      </View>
    </View>
  );

  return onPress ? <Pressable onPress={onPress}>{content}</Pressable> : content;
}

export const ticketRows = (ticket: Ticket) => [
  { icon: 'person-outline' as const, label: 'Пасажир', value: ticket.passenger_name },
  { icon: 'barcode-outline' as const, label: 'PNR', value: ticket.pnr },
  { icon: 'airplane-outline' as const, label: 'Рейс', value: ticket.flight_iata },
  { icon: 'calendar-outline' as const, label: 'Дата', value: prettyDate(ticket.date) },
  { icon: 'grid-outline' as const, label: 'Місце', value: ticket.seat ?? '—' },
];

export function TicketDetails({ ticket }: { ticket: Ticket }) {
  return (
    <Card padded={false} style={{ paddingHorizontal: space.lg }}>
      {ticketRows(ticket).map((row, index, all) => (
        <Row
          key={row.label}
          icon={row.icon}
          label={row.label}
          value={row.value}
          last={index === all.length - 1}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingBottom: space.lg,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  flightPath: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.lg,
  },
  pathLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: space.md,
  },
  pathDash: {
    width: 22,
    height: 1,
    backgroundColor: colors.borderStrong,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: space.md,
  },
  quickAction: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.md,
  },
  quickIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  infoCard: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
});
