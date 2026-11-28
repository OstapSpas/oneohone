/**
 * Базові UI-примітиви. Усе інше збирається з них, тому вигляд
 * застосунку змінюється в одному місці.
 */
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { colors, font, radius, shadow, space } from '../theme';

// --- Текст -------------------------------------------------------------
type TextVariant = keyof typeof font;

export function AppText({
  children,
  variant = 'body',
  color = colors.text,
  style,
  numberOfLines,
  center,
}: {
  children: React.ReactNode;
  variant?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  center?: boolean;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[font[variant], { color }, center && { textAlign: 'center' }, style]}
    >
      {children}
    </Text>
  );
}

// --- Картка ------------------------------------------------------------
export function Card({
  children,
  style,
  onPress,
  padded = true,
  glow,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  padded?: boolean;
  glow?: string;
}) {
  const base: StyleProp<ViewStyle> = [
    styles.card,
    padded && { padding: space.lg },
    glow ? shadow.glow(glow) : shadow.card,
    style,
  ];

  if (!onPress) return <View style={base}>{children}</View>;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { backgroundColor: colors.surfacePressed }]}
    >
      {children}
    </Pressable>
  );
}

// --- Кнопка ------------------------------------------------------------
export function Button({
  label,
  onPress,
  icon,
  variant = 'primary',
  loading,
  disabled,
  style,
  full,
}: {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  full?: boolean;
}) {
  const inactive = disabled || loading;

  if (variant === 'primary') {
    return (
      <Pressable
        onPress={onPress}
        disabled={inactive}
        style={({ pressed }) => [
          full && { alignSelf: 'stretch' },
          shadow.glow(colors.accent),
          { opacity: inactive ? 0.5 : pressed ? 0.85 : 1 },
          style,
        ]}
      >
        <LinearGradient
          colors={[colors.accent, colors.accentDim]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.primaryButton}
        >
          {loading ? (
            <ActivityIndicator color={colors.bg} />
          ) : (
            <>
              {icon ? <Ionicons name={icon} size={19} color={colors.bg} /> : null}
              <Text style={styles.primaryLabel}>{label}</Text>
            </>
          )}
        </LinearGradient>
      </Pressable>
    );
  }

  const tint = variant === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.outlineButton,
        variant === 'ghost' && styles.ghostButton,
        variant === 'danger' && { borderColor: colors.danger },
        full && { alignSelf: 'stretch' },
        { opacity: inactive ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tint} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={tint} /> : null}
          <Text style={[styles.outlineLabel, { color: tint }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

// --- Чип / бейдж ------------------------------------------------------
export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: colors.accentGlow, borderColor: colors.accent },
        pressed && onPress ? { opacity: 0.7 } : null,
      ]}
    >
      {icon ? (
        <Ionicons name={icon} size={14} color={selected ? colors.accent : colors.textMuted} />
      ) : null}
      <Text
        style={[
          font.label,
          { color: selected ? colors.accent : colors.textMuted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Badge({
  label,
  color,
  background,
  icon,
}: {
  label: string;
  color: string;
  background: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: background, borderColor: color }]}>
      {icon ? <Ionicons name={icon} size={13} color={color} /> : null}
      <Text style={[font.caption, { color, fontWeight: '700' }]}>{label}</Text>
    </View>
  );
}

// --- Роздільники та службове --------------------------------------------
export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.divider, style]} />;
}

export function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionRow}>
      <AppText variant="subtitle">{title}</AppText>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <AppText variant="label" color={colors.accent}>
            {action}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Row({
  icon,
  label,
  value,
  valueColor,
  onPress,
  last,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  valueColor?: string;
  onPress?: () => void;
  last?: boolean;
}) {
  const content = (
    <View style={[styles.row, !last && styles.rowBorder]}>
      {icon ? (
        <View style={styles.rowIcon}>
          <Ionicons name={icon} size={17} color={colors.accent} />
        </View>
      ) : null}
      <AppText variant="body" color={colors.textMuted} style={{ flex: 1 }}>
        {label}
      </AppText>
      {value ? (
        <AppText variant="bodyStrong" color={valueColor ?? colors.text}>
          {value}
        </AppText>
      ) : null}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textFaint} /> : null}
    </View>
  );

  return onPress ? <Pressable onPress={onPress}>{content}</Pressable> : content;
}

// --- Порожній стан / помилка / завантаження ----------------------------
export function EmptyState({
  icon = 'information-circle-outline',
  title,
  hint,
  action,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={30} color={colors.textFaint} />
      </View>
      <AppText variant="bodyStrong" center>
        {title}
      </AppText>
      {hint ? (
        <AppText variant="caption" color={colors.textMuted} center style={{ marginTop: space.xs }}>
          {hint}
        </AppText>
      ) : null}
      {action ? <View style={{ marginTop: space.lg }}>{action}</View> : null}
    </View>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.errorNote}>
      <Ionicons name="warning-outline" size={17} color={colors.danger} />
      <AppText variant="caption" color={colors.danger} style={{ flex: 1 }}>
        {message}
      </AppText>
      {onRetry ? (
        <Pressable onPress={onRetry} hitSlop={8}>
          <AppText variant="caption" color={colors.accent} style={{ fontWeight: '700' }}>
            Повторити
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} />
      {label ? (
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: 15,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
  },
  primaryLabel: {
    color: colors.bg,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  outlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: 13,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  ghostButton: {
    backgroundColor: 'transparent',
    borderColor: colors.border,
  },
  outlineLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 13,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentGlow,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: space.xxl,
    paddingHorizontal: space.lg,
  },
  emptyIcon: {
    width: 62,
    height: 62,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: space.lg,
  },
  errorNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerGlow,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  loading: {
    alignItems: 'center',
    paddingVertical: space.xl,
  },
});
