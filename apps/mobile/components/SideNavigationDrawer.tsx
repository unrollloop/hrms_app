import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BRAND_NAME, BRAND_SUBTITLE, THEME } from './NativeUI';

export type MobileNavKey =
  | 'dashboard'
  | 'attendance'
  | 'rosters'
  | 'leave'
  | 'payroll'
  | 'camps'
  | 'doctor-availability'
  | 'circulars'
  | 'messages'
  | 'centres'
  | 'employees'
  | 'admin-doctors'
  | 'admin-doctor-cabins'
  | 'device-security'
  | 'biometrics'
  | 'audit'
  | 'settings';

export interface DrawerItemDef {
  key: MobileNavKey;
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  adminOnly?: boolean;
  hrAllowed?: boolean;
  requiredPermissions?: string[];
  requiredModuleKey?: string;
}

export interface DrawerSectionDef {
  title: string;
  items: DrawerItemDef[];
}

export const DRAWER_SECTIONS: DrawerSectionDef[] = [
  {
    title: 'WORKFORCE OPERATIONS',
    items: [
      { key: 'dashboard', label: 'Hospital Overview', icon: 'view-dashboard-outline' },
      { key: 'attendance', label: 'Attendance & GPS', icon: 'clock-check-outline' },
      { key: 'rosters', label: 'Duty Rosters', icon: 'calendar-clock-outline' },
      { key: 'leave', label: 'Leave & Comp-Off', icon: 'calendar-check-outline' },
      { key: 'payroll', label: 'Indian Payroll & TDS', icon: 'cash-multiple' },
      { key: 'camps', label: 'Medical Camps', icon: 'tent' },
      { key: 'doctor-availability', label: 'Doctor Availability', icon: 'stethoscope' },
      { key: 'circulars', label: 'Circulars & Notices', icon: 'bulletin-board' },
      { key: 'messages', label: 'Chat & Messages', icon: 'message-text-outline' },
    ],
  },
  {
    title: 'ADMINISTRATION & GOVERNANCE',
    items: [
      { key: 'centres', label: 'Centres & Geofence', icon: 'office-building-marker-outline', adminOnly: true, requiredPermissions: ['centre:manage'] },
      { key: 'employees', label: 'Staff Directory', icon: 'account-group-outline', adminOnly: true, hrAllowed: true, requiredPermissions: ['staff:read_all', 'staff:write'] },
      { key: 'admin-doctors', label: 'Doctor Directory', icon: 'doctor', adminOnly: true, requiredPermissions: ['settings:manage', 'staff:write'] },
      { key: 'admin-doctor-cabins', label: 'Doctor Cabins', icon: 'door-open', adminOnly: true, requiredPermissions: ['settings:manage', 'centre:manage'] },
      { key: 'device-security', label: 'Device & SIM Governance', icon: 'cellphone-lock', adminOnly: true, requiredPermissions: ['attendance:correct', 'settings:manage'] },
      { key: 'biometrics', label: 'Biometrics (EasyTimePro)', icon: 'fingerprint', adminOnly: true, hrAllowed: true, requiredPermissions: ['attendance:correct', 'settings:manage'], requiredModuleKey: 'biometrics' },
      { key: 'audit', label: 'Operational Audit Log', icon: 'shield-check-outline', adminOnly: true, hrAllowed: true, requiredPermissions: ['audit:view'] },
      { key: 'settings', label: 'Organisation Settings', icon: 'cog-outline', adminOnly: true, requiredPermissions: ['settings:manage'] },
    ],
  },
];

interface SideNavigationDrawerProps {
  currentTab: MobileNavKey;
  onSelectTab: (tab: MobileNavKey) => void;
  userName: string;
  userRoleLabel: string;
  orgName: string;
  isAdmin: boolean;
  isHr: boolean;
  permissions?: string[];
  enabledModules?: string[];
  unreadMessagesCount: number;
  hasMultipleOrgs: boolean;
  onSwitchOrg: () => void;
  onSignOut: () => void;
  onCloseDrawer: () => void;
}

export const SideNavigationDrawer: React.FC<SideNavigationDrawerProps> = ({
  currentTab,
  onSelectTab,
  userName,
  userRoleLabel,
  orgName,
  isAdmin,
  isHr,
  permissions = [],
  enabledModules,
  unreadMessagesCount,
  hasMultipleOrgs,
  onSwitchOrg,
  onSignOut,
  onCloseDrawer,
}) => {
  const initials = userName
    .split(' ')
    .filter(Boolean)
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'PN';

  return (
    <View style={styles.container}>
      {/* Brand Header */}
      <View style={styles.brandHeader}>
        <View style={styles.brandBadge}>
          <MaterialCommunityIcons name="eye-check-outline" size={24} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.brandTitle} numberOfLines={1}>
            {BRAND_NAME}
          </Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            {BRAND_SUBTITLE}
          </Text>
        </View>
        <Pressable
          onPress={onCloseDrawer}
          android_ripple={{ color: 'rgba(255,255,255,0.2)', borderless: true }}
          style={styles.closeIconBtn}
        >
          <MaterialCommunityIcons name="close" size={20} color="#94A3B8" />
        </Pressable>
      </View>

      {/* Active User & Organisation Card */}
      <View style={styles.userCard}>
        <View style={styles.userAvatar}>
          <Text style={styles.userAvatarText}>{initials}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.userName} numberOfLines={1}>
            {userName}
          </Text>
          <Text style={styles.userRole} numberOfLines={1}>
            {userRoleLabel}
          </Text>
          <Text style={styles.userOrg} numberOfLines={1}>
            {orgName}
          </Text>
        </View>
        {hasMultipleOrgs && (
          <Pressable
            onPress={() => {
              onCloseDrawer();
              onSwitchOrg();
            }}
            android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
            style={styles.orgSwitchChip}
          >
            <MaterialCommunityIcons name="swap-horizontal" size={16} color="#C7D2FE" />
          </Pressable>
        )}
      </View>

      {/* Scrollable Navigation Sections */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {DRAWER_SECTIONS.map(section => {
          const visibleItems = section.items.filter(item => {
            if (item.requiredModuleKey && (!Array.isArray(enabledModules) || !enabledModules.includes(item.requiredModuleKey))) {
              return false;
            }
            if (!item.adminOnly) return true;
            if (isAdmin) return true;
            if (item.hrAllowed && isHr) return true;
            if (item.requiredPermissions?.some(p => permissions.includes(p))) return true;
            return false;
          });
          if (visibleItems.length === 0) return null;

          return (
            <View key={section.title} style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              {visibleItems.map(item => {
                const isActive = currentTab === item.key;
                return (
                  <View
                    key={item.key}
                    style={[
                      styles.navRowWrap,
                      isActive && styles.navRowWrapActive,
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        onSelectTab(item.key);
                        onCloseDrawer();
                      }}
                      android_ripple={{ color: 'rgba(129, 140, 248, 0.28)' }}
                      style={({ pressed }) => [
                        styles.navRowInner,
                        Platform.OS !== 'android' && pressed && { opacity: 0.8 },
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={item.icon}
                        size={20}
                        color={isActive ? '#FFFFFF' : '#93C5FD'}
                      />
                      <Text
                        style={[styles.navRowText, isActive && styles.navRowTextActive]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                      {item.key === 'messages' && unreadMessagesCount > 0 && (
                        <View style={styles.badgePill}>
                          <Text style={styles.badgeText}>{unreadMessagesCount}</Text>
                        </View>
                      )}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          );
        })}
      </ScrollView>

      {/* Sign Out & Cloud Version Footer */}
      <View style={styles.footer}>
        <View style={styles.signOutWrap}>
          <Pressable
            onPress={() => {
              onCloseDrawer();
              onSignOut();
            }}
            android_ripple={{ color: 'rgba(255,255,255,0.28)' }}
            style={styles.signOutInner}
          >
            <MaterialCommunityIcons name="logout" size={18} color="#FFFFFF" />
            <Text style={styles.signOutText}>Sign Out</Text>
          </Pressable>
        </View>
        <View style={styles.statusFooter}>
          <View style={styles.statusDot} />
          <Text style={styles.statusLabel}>Android Native v1.0.0</Text>
          <Text style={styles.statusEdge}>Cloud Live</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.sidebar,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 14,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  brandBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: THEME.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  brandSub: {
    color: '#A5B4FC',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  closeIconBtn: {
    padding: 6,
    borderRadius: 16,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    margin: 12,
    marginBottom: 4,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  userAvatar: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13,
  },
  userName: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  userRole: {
    color: '#A5B4FC',
    fontSize: 11,
    fontWeight: '600',
  },
  userOrg: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  orgSwitchChip: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(79,70,229,0.35)',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 14,
  },
  sectionBlock: {
    gap: 4,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: 'rgba(165, 180, 252, 0.65)',
    paddingHorizontal: 10,
    marginBottom: 4,
  },
  navRowWrap: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  navRowWrapActive: {
    backgroundColor: THEME.primary,
    elevation: 2,
  },
  navRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  navRowText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#CBD5E1',
  },
  navRowTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  badgePill: {
    backgroundColor: '#EC4899',
    borderRadius: 999,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  footer: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    backgroundColor: '#0F172A',
    gap: 10,
  },
  signOutWrap: {
    borderRadius: 12,
    backgroundColor: '#E11D48',
    overflow: 'hidden',
    elevation: 2,
  },
  signOutInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  signOutText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  statusFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  statusLabel: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  statusEdge: {
    color: '#A5B4FC',
    fontSize: 10,
    fontWeight: '700',
  },
});
