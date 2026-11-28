/**
 * Дизайн-система BUD Buddy.
 *
 * Темна тема: аеропорт = ніч, табло, неон. Один акцентний колір (ментол)
 * для дії, один попереджувальний (амбер) для збою, один критичний (корал).
 * Усі розміри кратні 4 — щоб верстка не «гуляла».
 */

export const colors = {
  // фон
  bg: '#080B14',
  bgElevated: '#0E1420',
  surface: '#141C2B',
  surfacePressed: '#1B2537',
  border: '#22304A',
  borderStrong: '#2E3E5C',

  // текст
  text: '#F2F6FF',
  textMuted: '#94A3BE',
  textFaint: '#5E6B85',

  // акценти
  accent: '#38E8C8',
  accentDim: '#1FA88F',
  accentGlow: 'rgba(56, 232, 200, 0.14)',

  // стани
  warn: '#FFB547',
  warnGlow: 'rgba(255, 181, 71, 0.14)',
  danger: '#FF6B6B',
  dangerGlow: 'rgba(255, 107, 107, 0.14)',
  success: '#4ADE80',
  successGlow: 'rgba(74, 222, 128, 0.14)',
  info: '#6BA6FF',
  infoGlow: 'rgba(107, 166, 255, 0.14)',

  // зони терміналу на карті
  zoneLandside: '#3D4F6E',
  zoneSchengen: '#1FA88F',
  zoneNonSchengen: '#8B6BC8',

  white: '#FFFFFF',
  black: '#000000',
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

export const font = {
  // RN не має власних шрифтів у Expo Go — використовуємо системні з вагами
  hero: { fontSize: 34, fontWeight: '800' as const, letterSpacing: -0.8 },
  title: { fontSize: 24, fontWeight: '700' as const, letterSpacing: -0.4 },
  subtitle: { fontSize: 18, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400' as const },
  bodyStrong: { fontSize: 15, fontWeight: '600' as const },
  label: { fontSize: 13, fontWeight: '600' as const, letterSpacing: 0.2 },
  caption: { fontSize: 12, fontWeight: '500' as const },
  mono: { fontSize: 13, fontFamily: 'Courier' },
} as const;

/** Тіні для карток — на темному фоні працює тонка рамка + м'яка тінь. */
export const shadow = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  glow: (color: string) => ({
    shadowColor: color,
    shadowOpacity: 0.6,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  }),
} as const;

/** Кольори статусу рейсу -> палітра. */
export const statusTheme = {
  scheduled: { fg: colors.info, bg: colors.infoGlow, label: 'За розкладом' },
  boarding: { fg: colors.accent, bg: colors.accentGlow, label: 'Посадка' },
  delayed: { fg: colors.warn, bg: colors.warnGlow, label: 'Затримано' },
  cancelled: { fg: colors.danger, bg: colors.dangerGlow, label: 'Скасовано' },
  departed: { fg: colors.textMuted, bg: 'rgba(148,163,190,0.12)', label: 'Вилетів' },
} as const;

/** Іконки категорій місць (Ionicons). */
export const categoryIcon: Record<string, string> = {
  food: 'restaurant',
  cafe: 'cafe',
  toilet: 'water',
  pharmacy: 'medkit',
  gate: 'airplane',
  info: 'information-circle',
  prm_assist: 'accessibility',
  atm: 'card',
  shop: 'bag-handle',
  lounge: 'wine',
  seating: 'bed',
  security: 'shield-checkmark',
  passport: 'passport',
  exit: 'exit',
  luggage_storage: 'briefcase',
  medical: 'heart',
};

export const categoryLabel: Record<string, string> = {
  food: 'Їжа',
  cafe: 'Кава',
  toilet: 'Туалет',
  pharmacy: 'Аптека',
  gate: 'Гейт',
  info: 'Довідка',
  prm_assist: 'PRM',
  atm: 'Банкомат',
  shop: 'Магазин',
  lounge: 'Лаунж',
  seating: 'Сидіння',
  security: 'Безпека',
  passport: 'Паспорт',
  exit: 'Вихід',
  luggage_storage: 'Камера схову',
  medical: 'Медик',
};

export const zoneLabel: Record<string, string> = {
  landside: 'Landside',
  airside_schengen: 'Airside · Шенген',
  airside_non_schengen: 'Airside · Не-Шенген',
};

export const zoneColor: Record<string, string> = {
  landside: colors.zoneLandside,
  airside_schengen: colors.zoneSchengen,
  airside_non_schengen: colors.zoneNonSchengen,
};
