import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export const BRAND_NAME = 'Prasad Netralaya';
export const BRAND_SUBTITLE = 'Super Speciality Eye Hospital';

export const THEME = {
  navy: '#0B132B',
  sidebar: '#172554',
  surface: '#F4F7FC',
  card: '#FFFFFF',
  border: '#E2E8F0',
  primary: '#4F46E5',
  primaryDark: '#3730A3',
  primarySoft: '#EEF2FF',
  emerald: '#10B981',
  emeraldDark: '#047857',
  emeraldSoft: '#DCFCE7',
  amber: '#F59E0B',
  amberDark: '#B45309',
  amberSoft: '#FEF3C7',
  rose: '#E11D48',
  roseSoft: '#FFE4E6',
  text: '#0F172A',
  textMuted: '#64748B',
  textSubtle: '#94A3B8',
};

interface NativeButtonProps {
  label: string;
  onPress: () => void;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'emerald';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  compact?: boolean;
}

export const NativeButton: React.FC<NativeButtonProps> = ({
  label,
  onPress,
  icon,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  compact = false,
}) => {
  const isDisabled = disabled || loading;
  const bgMap: Record<string, string> = {
    primary: THEME.primary,
    emerald: THEME.emeraldDark,
    secondary: '#F1F5F9',
    outline: '#FFFFFF',
    danger: THEME.roseSoft,
  };
  const fgMap: Record<string, string> = {
    primary: '#FFFFFF',
    emerald: '#FFFFFF',
    secondary: '#1E293B',
    outline: '#1E293B',
    danger: '#B91C1C',
  };
  const rippleColor =
    variant === 'primary' || variant === 'emerald'
      ? 'rgba(255,255,255,0.28)'
      : 'rgba(79,70,229,0.16)';

  return (
    <View
      style={[
        styles.btnShell,
        {
          backgroundColor: bgMap[variant],
          borderColor: variant === 'outline' ? '#CBD5E1' : variant === 'danger' ? '#FECDD3' : 'transparent',
          borderWidth: variant === 'outline' || variant === 'danger' ? 1 : 0,
          elevation: variant === 'primary' || variant === 'emerald' ? 2 : 0,
        },
        isDisabled && { opacity: 0.55 },
        style,
      ]}
    >
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        android_ripple={{ color: rippleColor, borderless: false }}
        style={({ pressed }) => [
          styles.btnInner,
          compact && styles.btnInnerCompact,
          Platform.OS !== 'android' && pressed && { opacity: 0.8 },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={fgMap[variant]} />
        ) : (
          <>
            {icon && <MaterialCommunityIcons name={icon} size={compact ? 16 : 18} color={fgMap[variant]} />}
            <Text style={[styles.btnText, compact && { fontSize: 12 }, { color: fgMap[variant] }]} numberOfLines={1}>
              {label}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
};

export const NativeCard: React.FC<{
  children: React.ReactNode;
  style?: ViewStyle;
}> = ({ children, style }) => <View style={[styles.card, style]}>{children}</View>;

export const NativeKpiCard: React.FC<{
  title: string;
  value: string | number;
  unit?: string;
  subtitle: string;
  progressPercent?: number;
  accentColor?: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  onPress?: () => void;
}> = ({
  title,
  value,
  unit,
  subtitle,
  progressPercent = 75,
  accentColor = THEME.emerald,
  icon,
  onPress,
}) => {
  const clamped = Math.max(8, Math.min(100, progressPercent));
  return (
    <View style={styles.kpiShell}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        android_ripple={{ color: 'rgba(79,70,229,0.12)' }}
        style={styles.kpiInner}
      >
        <View style={styles.kpiTopRow}>
          <Text style={styles.kpiTitle} numberOfLines={1}>
            {title}
          </Text>
          <View style={[styles.kpiIconBox, { backgroundColor: `${accentColor}18` }]}>
            <MaterialCommunityIcons name={icon} size={18} color={accentColor} />
          </View>
        </View>
        <Text style={styles.kpiSub} numberOfLines={1}>
          {subtitle}
        </Text>
        <View style={styles.kpiBarTrack}>
          <View style={[styles.kpiBarFill, { width: `${clamped}%`, backgroundColor: accentColor }]} />
        </View>
        <View style={styles.kpiValueRow}>
          <Text style={styles.kpiValue}>{value}</Text>
          {unit ? <Text style={styles.kpiUnit}>{unit}</Text> : null}
        </View>
      </Pressable>
    </View>
  );
};

export const NativeChip: React.FC<{
  label: string;
  active?: boolean;
  onPress: () => void;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
}> = ({ label, active, onPress, icon }) => (
  <View
    style={[
      styles.chipShell,
      active ? styles.chipShellActive : styles.chipShellIdle,
    ]}
  >
    <Pressable
      onPress={onPress}
      android_ripple={{ color: active ? 'rgba(255,255,255,0.25)' : 'rgba(79,70,229,0.15)' }}
      style={styles.chipInner}
    >
      {icon && (
        <MaterialCommunityIcons
          name={icon}
          size={14}
          color={active ? '#FFFFFF' : THEME.textMuted}
        />
      )}
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  btnShell: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  btnInnerCompact: {
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  btnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  kpiShell: {
    backgroundColor: THEME.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    elevation: 2,
    overflow: 'hidden',
  },
  kpiInner: {
    padding: 16,
  },
  kpiTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  kpiTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.text,
    flex: 1,
  },
  kpiIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
    marginBottom: 10,
  },
  kpiBarTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
    marginBottom: 10,
  },
  kpiBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  kpiValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: '900',
    color: THEME.text,
  },
  kpiUnit: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  chipShell: {
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
  },
  chipShellIdle: {
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.92)',
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  chipShellActive: {
    backgroundColor: 'rgba(79, 70, 229, 0.92)',
    borderColor: 'rgba(199, 210, 254, 0.7)',
    shadowColor: '#4F46E5',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  chipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
});
