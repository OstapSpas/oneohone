/**
 * Головний екран. Два стани:
 *   • квитка немає  -> заклик сканувати посадковий талон;
 *   • квиток є      -> статус рейсу + швидкі дії + підказки.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useNav } from '../navigation';
import { useApp } from '../state/AppContext';
import { colors, font, radius, space } from '../theme';
import {
  FlightSummaryCard,
  InfoCard,
  QuickAction,
  hhmm,
  humanizeMinutes,
  minutesUntil,
  prettyDate,
} from '../components/shared';
import { AppText, Badge, Button, Card, ErrorNote, Row } from '../components/ui';
export default function HomeScreen() {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const { ticket, flight, flightLoading, flightError, refreshFlight, setTicket } = useApp();

  const onRefresh = useCallback(() => {
    void refreshFlight();
  }, [refreshFlight]);

  const boardingIn = minutesUntil(flight?.boarding_start);
  const departureIn = minutesUntil(flight?.estimated_dep ?? flight?.scheduled_dep);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{
        paddingTop: insets.top + space.lg,
        paddingBottom: insets.bottom + 100,
        paddingHorizontal: space.lg,
      }}
      refreshControl={
        ticket ? (
          <RefreshControl
            refreshing={flightLoading}
            onRefresh={onRefresh}
            tintColor={colors.accent}
          />
        ) : undefined
      }
    >
      {/* --- Шапка --- */}
      <View style={styles.brandRow}>
        <View style={styles.logo}>
          <Ionicons name="airplane" size={19} color={colors.bg} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="subtitle">BUD Buddy</AppText>
          <AppText variant="caption" color={colors.textMuted}>
            Аеропорт, який відповідає
          </AppText>
        </View>
        <Pressable onPress={() => nav.navigate('chat')} hitSlop={8} style={styles.iconButton}>
          <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.accent} />
        </Pressable>
      </View>

      {!ticket ? (
        <NoTicketState onScan={() => nav.navigate('scan')} />
      ) : (
        <>
          <FlightSummaryCard flight={flight} ticket={ticket} />

          {flightError ? (
            <View style={{ marginTop: space.md }}>
              <ErrorNote message={flightError} onRetry={onRefresh} />
            </View>
          ) : null}

          {/* --- Зворотний відлік --- */}
          <Card style={{ marginTop: space.md }}>
            <View style={styles.countdownRow}>
              <View style={{ flex: 1 }}>
                <AppText variant="caption" color={colors.textMuted}>
                  {flight?.status === 'cancelled' ? 'Рейс скасовано' : 'До вильоту'}
                </AppText>
                <AppText
                  variant="title"
                  color={flight?.status === 'cancelled' ? colors.danger : colors.text}
                >
                  {flight?.status === 'cancelled'
                    ? '—'
                    : humanizeMinutes(departureIn)}
                </AppText>
                <AppText variant="caption" color={colors.textFaint}>
                  {prettyDate(flight?.scheduled_dep ?? ticket.date)} ·{' '}
                  {hhmm(flight?.estimated_dep ?? flight?.scheduled_dep)}
                </AppText>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <AppText variant="caption" color={colors.textMuted}>
                  Посадка
                </AppText>
                <AppText variant="bodyStrong" color={colors.accent}>
                  {hhmm(flight?.boarding_start)}
                </AppText>
                {boardingIn !== null && boardingIn > 0 ? (
                  <Badge
                    label={`за ${boardingIn} хв`}
                    color={colors.accent}
                    background={colors.accentGlow}
                  />
                ) : null}
              </View>
            </View>
          </Card>

          {/* --- Режим збою --- */}
          {flight?.status === 'cancelled' || flight?.status === 'delayed' ? (
            <Card
              style={{ marginTop: space.md, borderColor: colors.warn, backgroundColor: colors.warnGlow }}
              onPress={() => nav.navigate('rights')}
            >
              <View style={styles.alertRow}>
                <Ionicons name="alert-circle" size={22} color={colors.warn} />
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong" color={colors.warn}>
                    {flight.status === 'cancelled' ? 'Рейс скасовано' : 'Рейс затримано'}
                  </AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    У вас можуть бути права на компенсацію до 600 €. Перевірте за 30 секунд.
                  </AppText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.warn} />
              </View>
            </Card>
          ) : null}

          {/* --- Швидкі дії --- */}
          <View style={styles.quickRow}>
            <QuickAction
              icon="map-outline"
              label="До гейта"
              onPress={() => nav.navigate('map', { toPlaceId: gatePlaceId(flight?.gate) })}
            />
            <QuickAction
              icon="camera-outline"
              label="Де я?"
              onPress={() => nav.navigate('locate')}
              tint={colors.info}
            />
            <QuickAction
              icon="fast-food-outline"
              label="Поїсти"
              onPress={() => nav.navigate('map', { category: 'food' })}
              tint={colors.warn}
            />
            <QuickAction
              icon="bus-outline"
              label="Транспорт"
              onPress={() => nav.navigate('transit')}
              tint={colors.success}
            />
          </View>

          {/* --- Підказки --- */}
          <View style={{ marginTop: space.lg, gap: space.md }}>
            <InfoCard
              icon="shield-checkmark-outline"
              title={
                ticket.schengen
                  ? 'Шенгенський рейс — паспортний контроль не потрібен'
                  : 'Не-Шенгенський рейс — потрібен паспортний контроль'
              }
              body={
                ticket.schengen
                  ? 'Після контролю безпеки йдіть прямо до Pier A.'
                  : 'Після контролю безпеки поверніть праворуч до паспортного контролю, далі Pier B.'
              }
              tint={ticket.schengen ? colors.success : colors.info}
            />
            <InfoCard
              icon="time-outline"
              title="Радимо бути біля гейта за 35 хв"
              body={`Посадка починається о ${hhmm(flight?.boarding_start)}. Гейт закривається за 15 хв до вильоту.`}
              tint={colors.warn}
            />
          </View>

          <Pressable
            onPress={() => {
              Alert.alert('Скинути квиток?', 'Дані рейсу й історія будуть видалені з цього пристрою.', [
                { text: 'Скасувати', style: 'cancel' },
                { text: 'Скинути', style: 'destructive', onPress: () => void setTicket(null) },
              ]);
            }}
            style={styles.resetButton}
          >
            <AppText variant="caption" color={colors.textFaint}>
              Скинути квиток
            </AppText>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

/** «A12» -> «gate_a12»; якщо номера немає — центральний гейт. */
function gatePlaceId(gate?: string | null): string {
  if (!gate) return 'gate_a2';
  const normalized = gate.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return `gate_${normalized}`;
}

function NoTicketState({ onScan }: { onScan: () => void }) {
  const nav = useNav();

  return (
    <>
      <Card style={{ marginTop: space.xl, alignItems: 'center', paddingVertical: space.xxl }}>
        <View style={styles.scanBadge}>
          <Ionicons name="qr-code-outline" size={42} color={colors.accent} />
        </View>
        <AppText variant="title" center style={{ marginTop: space.lg }}>
          Скануйте посадковий талон
        </AppText>
        <AppText
          variant="body"
          color={colors.textMuted}
          center
          style={{ marginTop: space.sm, maxWidth: 280 }}
        >
          Один QR-код — і застосунок знає ваш рейс, гейт, час посадки та весь маршрут
          терміналом.
        </AppText>
        <Button
          label="Сканувати QR"
          icon="scan-outline"
          onPress={onScan}
          full
          style={{ marginTop: space.xl }}
        />
      </Card>

      <View style={{ marginTop: space.lg }}>
        <Card padded={false} style={{ paddingHorizontal: space.lg }}>
          <Row
            icon="map-outline"
            label="Карта терміналу"
            onPress={() => nav.navigate('map')}
          />
          <Row
            icon="chatbubble-ellipses-outline"
            label="Запитати AI"
            onPress={() => nav.navigate('chat')}
          />
          <Row
            icon="bus-outline"
            label="Транспорт до міста"
            onPress={() => nav.navigate('transit')}
          />
          <Row
            icon="bed-outline"
            label="Готелі поруч"
            onPress={() => nav.navigate('hotels')}
            last
          />
        </Card>
      </View>

      <View style={{ marginTop: space.lg }}>
        <InfoCard
          icon="information-circle-outline"
          title="Немає посадкового талона під рукою?"
          body="Натисніть «Сканувати QR» — на екрані буде кнопка з демо-квитком для перевірки."
          tint={colors.info}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginBottom: space.xl,
  },
  logo: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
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
  scanBadge: {
    width: 96,
    height: 96,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentGlow,
    borderWidth: 1.5,
    borderColor: colors.accentDim,
  },
  resetButton: {
    alignSelf: 'center',
    marginTop: space.xl,
    padding: space.md,
  },
});
