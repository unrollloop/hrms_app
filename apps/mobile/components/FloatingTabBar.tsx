import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DRAWER_SECTIONS, DrawerItemDef, MobileNavKey } from './SideNavigationDrawer';

interface FloatingTabBarProps {
  currentTab: MobileNavKey;
  onSelectTab: (tab: MobileNavKey) => void;
  unreadMessagesCount: number;
  userName: string;
  userRoleLabel: string;
  orgName: string;
  isAdmin: boolean;
  isHr: boolean;
  permissions?: string[];
  enabledModules?: string[];
  hasMultipleOrgs: boolean;
  onSwitchOrg: () => void;
  onSignOut: () => void;
  moreOpenExternal?: boolean;
  onMoreOpenChange?: (open: boolean) => void;
}

const PRIMARY_TABS: Array<{
  key: MobileNavKey;
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}> = [
  { key: 'dashboard', label: 'Home', icon: 'view-dashboard-outline' },
  { key: 'attendance', label: 'Attend', icon: 'clock-check-outline' },
  { key: 'leave', label: 'Leave', icon: 'calendar-check-outline' },
  { key: 'messages', label: 'Chat', icon: 'message-text-outline' },
];

const PRIMARY_KEYS = new Set<MobileNavKey>(PRIMARY_TABS.map(t => t.key));

export const FloatingTabBar: React.FC<FloatingTabBarProps> = ({
  currentTab,
  onSelectTab,
  unreadMessagesCount,
  userName,
  userRoleLabel,
  orgName,
  isAdmin,
  isHr,
  permissions = [],
  enabledModules,
  hasMultipleOrgs,
  onSwitchOrg,
  onSignOut,
  moreOpenExternal,
  onMoreOpenChange,
}) => {
  const [internalMoreOpen, setInternalMoreOpen] = useState(false);
  const moreOpen = moreOpenExternal !== undefined ? moreOpenExternal : internalMoreOpen;
  const setMoreOpen = (v: boolean) => {
    setInternalMoreOpen(v);
    onMoreOpenChange?.(v);
  };

  const canAccessItem = (item: DrawerItemDef) => {
    if (item.requiredModuleKey && Array.isArray(enabledModules) && !enabledModules.includes(item.requiredModuleKey)) {
      return false;
    }
    if (!item.adminOnly) return true;
    if (isAdmin) return true;
    if (item.hrAllowed && isHr) return true;
    if (item.requiredPermissions && item.requiredPermissions.some(p => permissions.includes(p))) {
      return true;
    }
    return false;
  };

  const moreSections = DRAWER_SECTIONS.map(sec => ({
    title: sec.title,
    items: sec.items.filter(item => !PRIMARY_KEYS.has(item.key) && canAccessItem(item)),
  })).filter(sec => sec.items.length > 0);

  const isMoreActive = !PRIMARY_KEYS.has(currentTab);

  return (
    <>
      <View style={styles.wrapper} pointerEvents="box-none">
        <View style={styles.pillBar}>
          {PRIMARY_TABS.map(tab => {
            const active = currentTab === tab.key;
            const showBadge = tab.key === 'messages' && unreadMessagesCount > 0;
            return (
              <Pressable
                key={tab.key}
                onPress={() => onSelectTab(tab.key)}
                style={({ pressed }) => [
                  styles.tabBtn,
                  active && styles.tabBtnActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <View style={{ position: 'relative' }}>
                  <MaterialCommunityIcons
                    name={tab.icon}
                    size={21}
                    color={active ? '#FFFFFF' : '#475569'}
                  />
                  {showBadge && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>
                        {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                      </Text>
                    </View>
                  )}
                </View>
                {active && (
                  <Text style={styles.activeLabel} numberOfLines={1}>
                    {tab.label}
                  </Text>
                )}
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setMoreOpen(true)}
            style={({ pressed }) => [
              styles.tabBtn,
              isMoreActive && styles.tabBtnActive,
              pressed && { opacity: 0.85 },
            ]}
          >
            <MaterialCommunityIcons
              name="apps"
              size={21}
              color={isMoreActive ? '#FFFFFF' : '#475569'}
            />
            {isMoreActive && (
              <Text style={styles.activeLabel} numberOfLines={1}>
                More
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      <Modal
        visible={moreOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setMoreOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setMoreOpen(false)} />
          <View style={styles.sheetCard}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetUser}>{userName}</Text>
                <Text style={styles.sheetMeta}>
                  {userRoleLabel} • {orgName}
                </Text>
              </View>
              <Pressable onPress={() => setMoreOpen(false)} style={styles.closeBtn}>
                <MaterialCommunityIcons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {moreSections.map(sec => (
                <View key={sec.title} style={{ marginBottom: 14 }}>
                  <Text style={styles.secTitle}>{sec.title}</Text>
                  <View style={styles.grid}>
                    {sec.items.map(item => {
                      const active = currentTab === item.key;
                      return (
                        <Pressable
                          key={item.key}
                          onPress={() => {
                            onSelectTab(item.key);
                            setMoreOpen(false);
                          }}
                          style={[styles.gridItem, active && styles.gridItemActive]}
                        >
                          <MaterialCommunityIcons
                            name={item.icon}
                            size={20}
                            color={active ? '#4F46E5' : '#334155'}
                          />
                          <Text
                            style={[styles.gridLabel, active && { color: '#4F46E5', fontWeight: '800' }]}
                            numberOfLines={2}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>

            <View style={styles.sheetFooter}>
              {hasMultipleOrgs && (
                <Pressable
                  onPress={() => {
                    setMoreOpen(false);
                    onSwitchOrg();
                  }}
                  style={styles.footerBtn}
                >
                  <MaterialCommunityIcons name="swap-horizontal" size={18} color="#4F46E5" />
                  <Text style={[styles.footerBtnText, { color: '#4F46E5' }]}>Switch Hospital</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
                style={[styles.footerBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
              >
                <MaterialCommunityIcons name="logout" size={18} color="#DC2626" />
                <Text style={[styles.footerBtnText, { color: '#DC2626' }]}>Sign Out</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 12,
    zIndex: 40,
  },
  pillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(248, 250, 252, 0.86)',
    borderRadius: 32,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderWidth: 1.25,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 24,
  },
  tabBtnActive: {
    backgroundColor: 'rgba(79, 70, 229, 0.92)',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    shadowColor: '#4F46E5',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  activeLabel: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -9,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sheetUser: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  sheetMeta: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  gridItem: {
    width: '31.5%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 78,
  },
  gridItemActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#818CF8',
  },
  gridLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    textAlign: 'center',
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  footerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  footerBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
});
