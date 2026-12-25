import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  DrawerLayoutAndroid,
  Easing,
  Image,
  Linking,
  Modal,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  ToastAndroid,
  View,
  useWindowDimensions,
} from 'react-native';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { calculateHaversineDistance } from '@minihrms/geofencing';
import { MobileChatSection } from './components/MobileChatSection';
import { DeviceSecurityPanel } from './components/DeviceSecurityPanel';
import { ModernAlertHost, modernAlert } from './components/ModernAlertModal';
import {
  MobileAttendancePoliciesSection,
  MobileDailyRegisterSection,
  MobileLiveStreamSection,
  MobileMyAttendanceSection,
  MobileOvertimeSection,
} from './components/MobileAttendanceSubTabs';
import {
  buildDeviceContextHeaders,
  clearMobileSession,
  getNativeDeviceDetails,
  loadMobileSession,
  safeParseJson,
  saveMobileSession,
  setDeviceContextMetadata,
  setNativeSecurityBridge,
} from './components/deviceSecurityClient';
import {
  BRAND_NAME,
  NativeButton,
  NativeCard,
  NativeChip,
  NativeKpiCard,
  THEME,
} from './components/NativeUI';
import {
  MobileNavKey,
  SideNavigationDrawer,
} from './components/SideNavigationDrawer';
import { FloatingTabBar } from './components/FloatingTabBar';
import { AdminModulesSection } from './components/AdminModulesSection';
import { AttendanceApprovalSection } from './components/AttendanceApprovalSection';
import {
  MobileAttendanceManageSection,
  MobileCampsSection,
  MobileOverviewHolidaysCard,
  MobilePayrollSetupCard,
  MobileRosterSection,
} from './components/MobileWorkforceModules';
import {
  MobileLeaveQuotasCard,
  MobilePayrollBatchesCard,
} from './components/MobileLeavePayrollAdmin';
import { DrishtiMobileAssistant } from './components/DrishtiMobileAssistant';

// Keep native splash screen visible until stored session boots
void SplashScreen.preventAutoHideAsync().catch(() => {});

// Bind native Android Keystore + SharedPreferences + SIM bridge
setNativeSecurityBridge(NativeModules?.MiniHrmsDeviceSecurity, PermissionsAndroid);

const MOBILE_API_BASE =
  (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ||
  'https://minihrms.unrollloop.com';

const SCREEN_TITLES: Record<MobileNavKey, string> = {
  dashboard: 'Hospital Overview',
  attendance: 'Attendance & GPS',
  rosters: 'Duty Rosters',
  leave: 'Leave & Comp-Off',
  payroll: 'Indian Payroll & TDS',
  camps: 'Medical Camps',
  'doctor-availability': 'Doctor Availability',
  circulars: 'Circulars & Notices',
  messages: 'Chat & Messages',
  centres: 'Centres & Geofence',
  employees: 'Staff Directory',
  'admin-doctors': 'Doctor Directory',
  'admin-doctor-cabins': 'Doctor Cabins',
  'device-security': 'Device & SIM Governance',
  biometrics: 'Biometrics (EasyTimePro)',
  audit: 'Operational Audit Log',
  settings: 'Organisation Settings',
};

interface MobileSession {
  token: string;
  user: any;
  person: any;
  memberships: any[];
  activeOrganisationId: string;
  activeMembershipId: string;
  roles: string[];
  permissions?: string[];
  enabledModules?: string[];
}

const showToast = (msg: string) => {
  if (Platform.OS === 'android') {
    ToastAndroid.show(msg, ToastAndroid.SHORT);
  }
};

export default function App() {
  const { width } = useWindowDimensions();
  const isTabletOrDesktop = width >= 768;
  const drawerRef = useRef<DrawerLayoutAndroid | null>(null);
  const [fallbackDrawerOpen, setFallbackDrawerOpen] = useState(false);

  // Boot & Authentication State
  const [appReady, setAppReady] = useState(false);
  const [session, setSession] = useState<MobileSession | null>(null);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginAuthMode, setLoginAuthMode] = useState<'email' | 'phone'>('email');
  const [switcherTrackWidth, setSwitcherTrackWidth] = useState(280);
  const loginModeAnim = useRef(new Animated.Value(0)).current;
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);

  const animateLoginMode = useCallback(
    (nextMode: 'email' | 'phone') => {
      setLoginAuthMode(prev => {
        if (prev === nextMode) return prev;
        Animated.spring(loginModeAnim, {
          toValue: nextMode === 'phone' ? 1 : 0,
          friction: 7,
          tension: 70,
          useNativeDriver: true,
        }).start();
        return nextMode;
      });
    },
    [loginModeAnim]
  );

  const handleLoginIdentifierChange = (val: string) => {
    setLoginEmail(val);
    const trimmed = val.trim();
    if (!trimmed) return;
    if (/[a-zA-Z@]/.test(trimmed)) {
      animateLoginMode('email');
    } else if (/^[\+\d][\d\s().-]*$/.test(trimmed)) {
      animateLoginMode('phone');
    }
  };

  // Side Drawer Navigation
  const [currentTab, setCurrentTab] = useState<MobileNavKey>('dashboard');
  const [attendanceSubTab, setAttendanceSubTab] = useState<
    'checkin' | 'my_attendance' | 'stream' | 'register' | 'overview' | 'regularisation' | 'overtime' | 'policies' | 'devices'
  >('checkin');
  const [mobileChatUnread, setMobileChatUnread] = useState(0);
  const [drawerOpenState, setDrawerOpenState] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  // Attendance, Camera Selfie & Device Security
  const [boundDeviceCtx, setBoundDeviceCtx] = useState<any>(null);
  const [deviceOwnerMismatch, setDeviceOwnerMismatch] = useState<string | null>(null);
  const [deviceSecurityStatus, setDeviceSecurityStatus] = useState<{
    boundDevice: any;
    simVerified: boolean;
    ownerMismatchError: string | null;
  } | null>(null);
  const [deviceRefreshTick, setDeviceRefreshTick] = useState(0);
  const [attendanceStatus, setAttendanceStatus] = useState<string>('Not Checked In');
  const [lastPunchTime, setLastPunchTime] = useState<string | null>(null);
  const [recentPunches, setRecentPunches] = useState<any[]>([]);
  const [isPunching, setIsPunching] = useState(false);
  const [centres, setCentres] = useState<any[]>([]);
  const [selectedCentreIdx, setSelectedCentreIdx] = useState(0);
  const [locationCoords, setLocationCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
  } | null>(null);
  const [locationPermission, setLocationPermission] = useState<string>('checking');
  const [calculatedDistance, setCalculatedDistance] = useState<number | null>(null);

  // Native Selfie Camera Modal
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const [pendingPunchType, setPendingPunchType] = useState<
    'check_in' | 'break_start' | 'break_end' | 'check_out' | null
  >(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [capturingSelfie, setCapturingSelfie] = useState(false);
  const [geoRejectApproval, setGeoRejectApproval] = useState<{
    eventType: 'check_in' | 'break_start' | 'break_end' | 'check_out';
    distance: number;
    radiusMeters: number;
    centreName: string;
    attendanceDate: string;
    timeHHMM: string;
    status: string;
  } | null>(null);
  const [geoRejectNote, setGeoRejectNote] = useState('');
  const [submittingGeoApproval, setSubmittingGeoApproval] = useState(false);

  // Live Hospital Data
  const [staffCount, setStaffCount] = useState<number>(0);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [openRegModalTrigger, setOpenRegModalTrigger] = useState(0);
  const [doctorBoard, setDoctorBoard] = useState<any[]>([]);
  const [rosterShifts, setRosterShifts] = useState<any[]>([]);
  const [rosterAssignments, setRosterAssignments] = useState<any[]>([]);
  const [camps, setCamps] = useState<any[]>([]);
  const [selectedCampIdx, setSelectedCampIdx] = useState(0);
  const [campSlots, setCampSlots] = useState<any[]>([]);
  const [campRegistrations, setCampRegistrations] = useState<any[]>([]);
  const [campFilter, setCampFilter] = useState<'ALL' | 'checked_in' | 'registered'>('ALL');
  const [leaveTypes, setLeaveTypes] = useState<any[]>([]);
  const [leaveBalances, setLeaveBalances] = useState<any[]>([]);
  const [leaveApps, setLeaveApps] = useState<any[]>([]);
  const [payslips, setPayslips] = useState<any[]>([]);
  const [circulars, setCirculars] = useState<any[]>([]);
  const [syncingData, setSyncingData] = useState(false);

  // Modals
  const [showApplyLeaveModal, setShowApplyLeaveModal] = useState(false);
  const [leaveTypeCode, setLeaveTypeCode] = useState('casual_leave');
  const [leaveDays, setLeaveDays] = useState('1');
  const [leaveReason, setLeaveReason] = useState('');
  const [selectedPayslip, setSelectedPayslip] = useState<any>(null);
  const [showCircularModal, setShowCircularModal] = useState(false);
  const [circNumber, setCircNumber] = useState(`CIRC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`);
  const [circTitle, setCircTitle] = useState('');
  const [circBody, setCircBody] = useState('');
  const [circMandatory, setCircMandatory] = useState(false);
  const [circPublishing, setCircPublishing] = useState(false);

  // Restore persisted session on launch before hiding native splash screen
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const saved = await loadMobileSession();
        if (mounted && saved?.token) {
          setSession(saved);
        }
      } finally {
        if (mounted) {
          setAppReady(true);
          void SplashScreen.hideAsync().catch(() => {});
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const openDrawer = useCallback(() => {
    if (Platform.OS === 'android' && drawerRef.current) {
      drawerRef.current.openDrawer();
      setDrawerOpenState(true);
    } else {
      setFallbackDrawerOpen(true);
    }
  }, []);

  const closeDrawer = useCallback(() => {
    if (Platform.OS === 'android' && drawerRef.current) {
      drawerRef.current.closeDrawer();
      setDrawerOpenState(false);
    } else {
      setFallbackDrawerOpen(false);
    }
  }, []);

  // Android Hardware Back Button handling
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (drawerOpenState || fallbackDrawerOpen) {
        closeDrawer();
        return true;
      }
      if (pendingPunchType) {
        setPendingPunchType(null);
        return true;
      }
      if (showApplyLeaveModal) {
        setShowApplyLeaveModal(false);
        return true;
      }
      if (selectedPayslip) {
        setSelectedPayslip(null);
        return true;
      }
      if (session && currentTab !== 'dashboard') {
        setCurrentTab('dashboard');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    drawerOpenState,
    fallbackDrawerOpen,
    pendingPunchType,
    showApplyLeaveModal,
    selectedPayslip,
    session,
    currentTab,
    closeDrawer,
  ]);

  const activeOrgId = session?.activeOrganisationId || 'org-prasad-netralaya';
  const activeMembership =
    session?.memberships?.find((m: any) => m.organisationId === activeOrgId) ||
    session?.memberships?.[0] ||
    null;

  const upperRoles = (session?.roles || []).map((r: string) => r.toUpperCase());
  const sessionPermissions = Array.isArray(session?.permissions) ? session.permissions : [];
  const isAdmin =
    Boolean(session?.user?.isSuperadmin || session?.user?.isPlatformSuperadmin) ||
    upperRoles.some(
      r =>
        r.includes('SUPER ADMIN') ||
        r.includes('SUPER_ADMIN') ||
        r.includes('ORGANISATION ADMIN') ||
        r.includes('DIRECTOR') ||
        r === 'ADMIN'
    ) ||
    sessionPermissions.includes('settings:manage') ||
    sessionPermissions.includes('org:manage');
  const isHr =
    isAdmin ||
    upperRoles.some(r => r.includes('HR') || r.includes('HUMAN RESOURCE')) ||
    sessionPermissions.includes('staff:read_all') ||
    sessionPermissions.includes('staff:write');

  const activeCentre = centres[selectedCentreIdx] || centres[0] || {
    id: 'centre-prasad-udupi',
    name: 'Prasad Netralaya Udupi Main Campus',
    city: 'Udupi',
    latitude: 13.338978887011029,
    longitude: 74.74678650894408,
    geofenceRadiusMeters: 150,
  };

  const apiFetch = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      if (!session?.token) throw new Error('Not authenticated');
      const res = await fetch(`${MOBILE_API_BASE}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
          'X-Organisation-ID': activeOrgId,
          ...buildDeviceContextHeaders({
            installationId: boundDeviceCtx?.device?.installationId || null,
            platform: Platform.OS,
            appVersion: `${Constants.expoConfig?.version || '1.0.1'}-v${
              Platform.OS === 'ios'
                ? Constants.expoConfig?.ios?.buildNumber || '17'
                : Constants.expoConfig?.android?.versionCode || 17
            }`,
          }),
          ...(init.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setSession(null);
        setBoundDeviceCtx(null);
        void clearMobileSession();
        throw new Error(json.error || 'Session expired or revoked. Please sign in again.');
      }
      if (!res.ok) {
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      return json as T;
    },
    [session?.token, activeOrgId, boundDeviceCtx?.device?.installationId]
  );

  // Keep lightweight non-restricted device context headers synced across App & Chat requests
  useEffect(() => {
    setDeviceContextMetadata({
      installationId: boundDeviceCtx?.device?.installationId || null,
      platform: Platform.OS,
      appVersion: Constants.expoConfig?.version || '1.0.0',
    });
  }, [boundDeviceCtx?.device?.installationId]);

  // Unified Sign-In (Email or Phone) + Keystore-Encrypted SharedPreferences Persistence
  const handleLogin = async () => {
    const cleanIdentifier = loginEmail.trim();
    if (!cleanIdentifier || !loginPassword) {
      modernAlert('Credentials Required', 'Please enter your registered email or mobile number and password.');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await fetch(`${MOBILE_API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildDeviceContextHeaders({
            platform: Platform.OS,
            appVersion: `${Constants.expoConfig?.version || '1.0.1'}-v${
              Platform.OS === 'ios'
                ? Constants.expoConfig?.ios?.buildNumber || '17'
                : Constants.expoConfig?.android?.versionCode || 17
            }`,
          }),
        },
        body: JSON.stringify({
          identifier: cleanIdentifier,
          ...(loginAuthMode === 'phone' ? { phone: cleanIdentifier } : { email: cleanIdentifier }),
          password: loginPassword,
        }),
      });
      const data = await safeParseJson<any>(res);
      if (!res.ok) throw new Error(data.error || `Authentication failed (${res.status})`);
      const nextSession: MobileSession = {
        token: data.token,
        user: data.user,
        person: data.person,
        memberships: data.memberships || [],
        activeOrganisationId:
          data.activeOrganisationId || data.memberships?.[0]?.organisationId || 'org-prasad-netralaya',
        activeMembershipId: data.activeMembershipId || data.memberships?.[0]?.id || '',
        roles: data.roles || [],
        permissions: data.permissions || [],
        enabledModules: Array.isArray(data.enabledModules) ? data.enabledModules : [],
      };
      setSession(nextSession);
      await saveMobileSession(nextSession);
      showToast(`Signed in to ${BRAND_NAME}`);
    } catch (err: any) {
      modernAlert('Sign-In Failed', err?.message || 'Unable to connect to Prasad Netralaya server.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = () => {
    modernAlert('Sign Out', `Sign out of ${BRAND_NAME}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          if (session?.token) {
            await fetch(`${MOBILE_API_BASE}/api/v1/auth/logout`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${session.token}`,
                ...(activeOrgId ? { 'X-Organisation-ID': activeOrgId } : {}),
              },
            }).catch(() => undefined);
          }
          await clearMobileSession();
          setSession(null);
          setBoundDeviceCtx(null);
          setCurrentTab('dashboard');
          showToast('Signed out');
        },
      },
    ]);
  };

  const handleSwitchOrg = async () => {
    if (!session || (session.memberships || []).length <= 1) {
      return;
    }
    const orgs = session.memberships;
    const currentIdx = orgs.findIndex((m: any) => m.organisationId === activeOrgId);
    const nextOrg = orgs[(currentIdx + 1) % orgs.length];
    try {
      const data = await apiFetch<any>('/api/v1/auth/switch-org', {
        method: 'POST',
        body: JSON.stringify({ targetOrganisationId: nextOrg.organisationId }),
      });
      if (!data?.token || !Array.isArray(data.roles)) {
        throw new Error('Invalid switch-organisation response from server');
      }
      const updatedSession: MobileSession = {
        ...session,
        token: data.token,
        activeOrganisationId: data.activeOrganisationId || nextOrg.organisationId,
        activeMembershipId: data.activeMembershipId || nextOrg.id,
        roles: data.roles,
        permissions: Array.isArray(data.permissions) ? data.permissions : [],
        enabledModules: Array.isArray(data.enabledModules) ? data.enabledModules : session.enabledModules,
      };
      setSession(updatedSession);
      await saveMobileSession(updatedSession);
      setSelectedCentreIdx(0);
      setSelectedCampIdx(0);
      showToast(`Switched to ${nextOrg.organisationName || nextOrg.organisationId}`);
    } catch (err: any) {
      modernAlert('Switch Org Failed', err?.message || 'Unable to switch organisation');
    }
  };

  // Load live module data
  const syncLiveModules = useCallback(
    async (notifyUser = false) => {
      if (!session?.token || !activeOrgId) return;
      setSyncingData(true);
      try {
        const [
          centresRes,
          attStatusRes,
          attEventsRes,
          staffRes,
          boardRes,
          shiftsRes,
          assignRes,
          campsRes,
          leaveTypesRes,
          leaveBalRes,
          leaveAppRes,
          mySlipsRes,
          allSlipsRes,
          notifRes,
        ] = await Promise.all([
          apiFetch<any[]>('/api/v1/centres').catch(() => []),
          apiFetch<any>('/api/v1/attendance/status/me').catch(() => null),
          apiFetch<any[]>('/api/v1/attendance/events').catch(() => []),
          apiFetch<any[]>('/api/v1/staff').catch(() => []),
          apiFetch<any[]>('/api/v1/doctor-status/board').catch(() => []),
          apiFetch<any[]>('/api/v1/roster/shifts').catch(() => []),
          apiFetch<any[]>('/api/v1/roster/assignments').catch(() => []),
          apiFetch<any[]>('/api/v1/camps').catch(() => []),
          apiFetch<any[]>('/api/v1/leave/types').catch(() => []),
          apiFetch<any[]>('/api/v1/leave/balances').catch(() => []),
          apiFetch<any[]>('/api/v1/leave/applications').catch(() => []),
          apiFetch<any[]>('/api/v1/payroll/my-slips').catch(() => []),
          apiFetch<any[]>('/api/v1/payroll/payslips').catch(() => []),
          apiFetch<any[]>('/api/v1/notifications').catch(() => []),
        ]);

        setCentres(Array.isArray(centresRes) ? centresRes : []);
        setRecentPunches(Array.isArray(attEventsRes) ? attEventsRes : []);
        const validStaff = Array.isArray(staffRes) ? staffRes : [];
        setStaffList(validStaff);
        setStaffCount(validStaff.length);

        const fallbackLast =
          attStatusRes?.lastEvent &&
          (attStatusRes.lastEvent.status === 'verified' ||
            attStatusRes.lastEvent.status === 'exception_approved')
            ? attStatusRes.lastEvent
            : null;
        const resolvedEventType = attStatusRes?.lastEventType || fallbackLast?.eventType || null;
        const resolvedPunchAt =
          attStatusRes?.lastPunchAt ||
          fallbackLast?.serverTimestamp ||
          fallbackLast?.clientTimestamp ||
          fallbackLast?.createdAt ||
          null;

        if (resolvedEventType) {
          const map: Record<string, string> = {
            check_in: 'Punched In (Active On Duty)',
            break_end: 'Punched In (Active On Duty)',
            break_start: 'On Break',
            check_out: 'Checked Out',
          };
          setAttendanceStatus(map[resolvedEventType] || 'Not Checked In');
          if (resolvedPunchAt) {
            setLastPunchTime(
              new Date(resolvedPunchAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            );
          }
        } else {
          setAttendanceStatus('Not Checked In');
        }

        setDoctorBoard(Array.isArray(boardRes) ? boardRes : []);
        setRosterShifts(Array.isArray(shiftsRes) ? shiftsRes : []);
        setRosterAssignments(Array.isArray(assignRes) ? assignRes : []);

        const campsList = Array.isArray(campsRes) ? campsRes : [];
        setCamps(campsList);
        if (campsList.length > 0) {
          const c = campsList[Math.min(selectedCampIdx, campsList.length - 1)];
          const [slotsRes, regsRes] = await Promise.all([
            apiFetch<any[]>(`/api/v1/camps/${c.id}/slots`).catch(() => []),
            apiFetch<any[]>(`/api/v1/camps/${c.id}/registrations`).catch(() => []),
          ]);
          setCampSlots(Array.isArray(slotsRes) ? slotsRes : []);
          setCampRegistrations(Array.isArray(regsRes) ? regsRes : []);
        } else {
          setCampSlots([]);
          setCampRegistrations([]);
        }

        setLeaveTypes(Array.isArray(leaveTypesRes) ? leaveTypesRes : []);
        setLeaveBalances(Array.isArray(leaveBalRes) ? leaveBalRes : []);
        setLeaveApps(Array.isArray(leaveAppRes) ? leaveAppRes : []);
        const canViewAllSlips =
          (session.permissions || []).includes('payroll:view_all') ||
          (session.roles || []).some((r: string) =>
            ['Platform Super Admin', 'Organisation Admin', 'Payroll Manager', 'Accountant', 'Director', 'HR Manager'].includes(r)
          );
        const combinedSlips =
          Array.isArray(mySlipsRes) && mySlipsRes.length > 0
            ? mySlipsRes
            : canViewAllSlips && Array.isArray(allSlipsRes)
            ? allSlipsRes
            : [];
        setPayslips(combinedSlips);
        setCirculars(Array.isArray(notifRes) ? notifRes : []);

        if (notifyUser) showToast('Live hospital data synced');
      } finally {
        setSyncingData(false);
      }
    },
    [session?.token, activeOrgId, selectedCampIdx, apiFetch]
  );

  useEffect(() => {
    void syncLiveModules(false);
  }, [syncLiveModules]);

  const handleRefreshAll = useCallback(() => {
    setDeviceRefreshTick(t => t + 1);
    void syncLiveModules(true);
    if (!__DEV__ && Updates.isEnabled) {
      void Updates.checkForUpdateAsync()
        .then(async res => {
          if (res.isAvailable) {
            await Updates.fetchUpdateAsync();
            modernAlert(
              'App Update Ready',
              'A new signed update has been downloaded. Restart now to apply it?',
              [
                { text: 'Later', style: 'cancel' },
                { text: 'Restart Now', onPress: () => void Updates.reloadAsync() },
              ],
              'success'
            );
          }
        })
        .catch((err: any) => {
          modernAlert(
            'OTA Update Check Failed',
            String(err?.message || err || 'Unable to verify signed OTA update.'),
            [{ text: 'OK' }],
            'error'
          );
        });
    } else if (!__DEV__ && !Updates.isEnabled) {
      modernAlert(
        'OTA Updates Disabled',
        'Updates.isEnabled is false in this APK build. Reinstall the latest APK with expo-updates enabled.',
        [{ text: 'OK' }],
        'info'
      );
    }
  }, [syncLiveModules]);

  useEffect(() => {
    if (currentTab === 'attendance') {
      setDeviceRefreshTick(t => t + 1);
    }
  }, [currentTab]);

  // Refresh live permissions & roles from /api/v1/auth/me whenever authenticated/org changes
  useEffect(() => {
    if (!session?.token || !activeOrgId) return;
    let cancelled = false;
    apiFetch<any>('/api/v1/auth/me')
      .then(res => {
        if (cancelled || !res?.orgContext) return;
        const nextRoles = Array.isArray(res.orgContext.roles) ? res.orgContext.roles : session.roles;
        const nextPerms = Array.isArray(res.orgContext.permissions) ? res.orgContext.permissions : (session.permissions || []);
        const nextEnabledModules = Array.isArray(res.orgContext.enabledModules)
          ? res.orgContext.enabledModules
          : (session.enabledModules || []);
        setSession(prev => {
          if (!prev) return prev;
          const unchanged =
            JSON.stringify(prev.roles || []) === JSON.stringify(nextRoles) &&
            JSON.stringify(prev.permissions || []) === JSON.stringify(nextPerms) &&
            JSON.stringify(prev.enabledModules || []) === JSON.stringify(nextEnabledModules);
          if (unchanged) return prev;
          const updated = { ...prev, roles: nextRoles, permissions: nextPerms, enabledModules: nextEnabledModules };
          void saveMobileSession(updated);
          return updated;
        });
      })
      .catch(() => {});

    getNativeDeviceDetails(Platform.OS === 'ios' ? 'ios' : 'android')
      .then(details =>
        apiFetch<any>(
          `/api/v1/device-security/ownership?installationId=${encodeURIComponent(details.installationId)}`
        )
      )
      .then(ownRes => {
        if (cancelled) return;
        if (ownRes?.ownedByOtherAccount) {
          setDeviceOwnerMismatch(
            ownRes.error ||
              'Account does not match with the registered device owner. Attendance module is disabled.'
          );
          setBoundDeviceCtx(null);
        } else {
          setDeviceOwnerMismatch(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session?.token, activeOrgId, deviceRefreshTick, apiFetch]);

  // Native Hardware GPS Acquisition
  const refreshLocation = useCallback(
    async (interactive = false) => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        setLocationPermission(perm.status);
        if (perm.status !== 'granted') {
          if (interactive) {
            modernAlert(
              'Location Permission Required',
              'Please allow Location access for Prasad Netralaya in Android App Settings to verify your hospital geofence.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => void Linking.openSettings() },
              ],
              'info'
            );
          }
          return null;
        }

        const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
        if (!servicesEnabled) {
          if (interactive) {
            modernAlert(
              'Device Location Turned Off',
              'Please turn on GPS / Location in your phone Quick Settings, then tap Refresh GPS.',
              [{ text: 'OK' }],
              'info'
            );
          }
          return null;
        }

        let loc: Location.LocationObject | null = null;
        let lastErr: any = null;
        for (const accuracy of [Location.Accuracy.High, Location.Accuracy.Balanced]) {
          try {
            loc = await Location.getCurrentPositionAsync({ accuracy });
            if (loc?.coords) break;
          } catch (err) {
            lastErr = err;
          }
        }
        if (!loc?.coords) {
          loc = await Location.getLastKnownPositionAsync({ maxAge: 120000 }).catch(() => null);
        }
        if (!loc?.coords) {
          if (interactive) {
            modernAlert(
              'GPS Signal Unavailable',
              String(
                lastErr?.message ||
                  'Could not acquire a GPS fix. Move near a window or open area and tap Refresh GPS.'
              ),
              [{ text: 'OK' }],
              'error'
            );
          }
          return null;
        }

        const coords = {
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
          accuracy: Math.round(loc.coords.accuracy || 10),
        };
        setLocationCoords(coords);

        if (activeCentre?.latitude && activeCentre?.longitude) {
          const dist = calculateHaversineDistance(
            coords.latitude,
            coords.longitude,
            Number(activeCentre.latitude),
            Number(activeCentre.longitude)
          );
          setCalculatedDistance(Math.round(dist));
        }
        return coords;
      } catch (err: any) {
        if (interactive) {
          modernAlert(
            'Location Error',
            String(err?.message || 'Unable to read device GPS coordinates.'),
            [{ text: 'OK' }],
            'error'
          );
        }
        return null;
      }
    },
    [activeCentre?.latitude, activeCentre?.longitude]
  );

  useEffect(() => {
    void refreshLocation(false);
  }, [refreshLocation]);

  const radiusMeters = Number(activeCentre?.geofenceRadiusMeters || 150);
  const isInsideGeofence = calculatedDistance !== null && calculatedDistance <= radiusMeters + 30;

  // Signed Attendance Punch + Live Selfie Capture
  const handleInitiatePunch = async (
    type: 'check_in' | 'break_start' | 'break_end' | 'check_out'
  ) => {
    if (deviceOwnerMismatch) {
      modernAlert('Attendance Module Disabled', deviceOwnerMismatch);
      return;
    }
    if (!boundDeviceCtx) {
      modernAlert(
        'Device Binding Required',
        'Register and verify this Android device via OTP in the Device & SIM card above before marking attendance.'
      );
      return;
    }
    const perm = cameraPermission?.granted
      ? cameraPermission
      : await requestCameraPermission().catch(() => null);
    if (!perm?.granted) {
      modernAlert(
        'Camera Permission Required',
        'Please grant camera permission to capture a live attendance verification selfie.'
      );
      return;
    }
    setCameraReady(false);
    setPendingPunchType(type);
  };

  const handleCaptureSelfieAndPunch = async () => {
    if (!pendingPunchType || !cameraReady) return;
    setCapturingSelfie(true);
    try {
      let selfieBase64: string | undefined;
      if (cameraRef.current) {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.25,
          base64: true,
        });
        if (photo?.base64) {
          selfieBase64 = `data:image/jpeg;base64,${photo.base64}`;
        }
      }
      if (!selfieBase64) {
        throw new Error('Could not capture live attendance selfie');
      }
      const punchType = pendingPunchType;
      setPendingPunchType(null);
      await executeFinalPunch(punchType, selfieBase64);
    } catch (err: any) {
      modernAlert('Camera Error', err?.message || 'Unable to capture verification selfie.');
    } finally {
      setCapturingSelfie(false);
    }
  };

  const executeFinalPunch = async (
    type: 'check_in' | 'break_start' | 'break_end' | 'check_out',
    selfieBase64?: string
  ) => {
    setIsPunching(true);
    try {
      const freshCoords = await refreshLocation();
      if (!freshCoords) {
        throw new Error('Fresh genuine device GPS coordinates are required for attendance verification.');
      }
      const punchRes = await boundDeviceCtx.executeSignedPunch({
        eventType: type,
        latitude: freshCoords.latitude,
        longitude: freshCoords.longitude,
        accuracy: freshCoords.accuracy,
        selfieBase64,
        centreId: activeCentre?.id,
      });
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const isRejected = punchRes.status !== 'verified' && punchRes.status !== 'exception_approved';
      if (!isRejected) {
        setLastPunchTime(timeStr);
        if (type === 'check_in' || type === 'break_end') {
          setAttendanceStatus('Punched In (Active On Duty)');
        } else if (type === 'break_start') {
          setAttendanceStatus('On Break');
        } else if (type === 'check_out') {
          setAttendanceStatus('Checked Out');
        }
      }
      const distMeters = Math.round(Number(punchRes.calculatedDistance ?? calculatedDistance ?? 0));
      modernAlert(
        isRejected
          ? punchRes.status === 'rejected_accuracy'
            ? 'Poor GPS Accuracy — Punch Rejected'
            : punchRes.status === 'rejected_stale'
            ? 'Stale GPS — Punch Rejected'
            : 'Outside Geofence — Punch Rejected'
          : 'Signed Attendance Verified',
        `Android Keystore & GPS verified at ${activeCentre.name}.\nDistance: ${distMeters}m • Status: ${punchRes.status}\nTime: ${timeStr} IST`,
        isRejected
          ? [
              { text: 'Dismiss', style: 'cancel' },
              {
                text: 'Raise Approval',
                onPress: () => {
                  const now = new Date();
                  setGeoRejectNote('');
                  setGeoRejectApproval({
                    eventType: type,
                    distance: distMeters,
                    radiusMeters,
                    centreName: activeCentre.name,
                    attendanceDate: now.toISOString().slice(0, 10),
                    timeHHMM: now.toTimeString().slice(0, 5),
                    status: punchRes.status,
                  });
                },
              },
            ]
          : undefined,
        isRejected ? 'error' : 'success'
      );
      await syncLiveModules(false);
    } catch (err: any) {
      modernAlert(
        'Attendance Verification Blocked',
        err?.message || 'Device verification, geofence, or SIM continuity check failed.'
      );
    } finally {
      setIsPunching(false);
    }
  };

  const handleUpdateDoctorAvailability = async (doc: any, nextStatus: string) => {
    try {
      await apiFetch('/api/v1/doctor-status/update', {
        method: 'POST',
        body: JSON.stringify({
          targetDoctorMembershipId: doc.membershipId,
          status: nextStatus,
          cabinNumber: doc.cabinNumber || 'Cabin 101',
        }),
      });
      showToast(`${doc.doctorName} -> ${nextStatus.replace(/_/g, ' ')}`);
      await syncLiveModules(false);
    } catch (err: any) {
      modernAlert('Update Denied', err?.message || 'Not authorised to update doctor status.');
    }
  };

  const handleToggleCampCheckIn = async (reg: any) => {
    const nextStatus = reg.status === 'checked_in' ? 'registered' : 'checked_in';
    try {
      await apiFetch(`/api/v1/camps/registrations/${reg.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(nextStatus === 'checked_in' ? 'Patient marked arrived' : 'Check-in reverted');
      await syncLiveModules(false);
    } catch (err: any) {
      modernAlert('Check-In Error', err?.message || 'Could not update camp registration');
    }
  };

  const handleApplyLeave = async () => {
    if (!leaveReason.trim()) {
      modernAlert('Required Field', 'Please enter a reason for your leave application.');
      return;
    }
    const days = Math.max(0.5, parseFloat(leaveDays) || 1);
    const today = new Date().toISOString().slice(0, 10);
    try {
      await apiFetch('/api/v1/leave/applications', {
        method: 'POST',
        body: JSON.stringify({
          leaveTypeCode,
          startDate: today,
          endDate: today,
          totalDays: days,
          reason: leaveReason.trim(),
        }),
      });
      setShowApplyLeaveModal(false);
      setLeaveReason('');
      showToast('Leave application submitted');
      await syncLiveModules(false);
    } catch (err: any) {
      modernAlert('Leave Error', err?.message || 'Failed to apply for leave');
    }
  };

  const handleLeaveDecision = (appItem: any, decision: 'approve' | 'reject') => {
    modernAlert(
      `${decision === 'approve' ? 'Approve' : 'Reject'} Leave`,
      `${decision === 'approve' ? 'Approve' : 'Reject'} ${appItem.totalDays}d leave for ${appItem.employeeName || 'staff'}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: decision === 'approve' ? 'Approve' : 'Reject',
          style: decision === 'reject' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await apiFetch(`/api/v1/leave/applications/${appItem.id}/${decision}`, {
                method: 'POST',
                body: JSON.stringify({ reason: `Reviewed via Prasad Netralaya Android` }),
              });
              showToast(`Leave ${decision}d`);
              await syncLiveModules(false);
            } catch (err: any) {
              modernAlert('Action Denied', err?.message || 'Unable to process leave decision');
            }
          },
        },
      ]
    );
  };

  if (!appReady) {
    return null;
  }

  const displayUserName = session
    ? `${session.person?.firstName || ''} ${session.person?.lastName || ''}`.trim() ||
      session.user?.email
    : `${BRAND_NAME} Staff`;
  const orgDisplayName = activeMembership?.organisationName || BRAND_NAME;
  const userRoleLabel = session ? (session.roles || ['Staff']).join(', ') : 'Staff';

  // SIGN-IN SCREEN (GLASSMORPHIC ADAPTIVE EMAIL / PHONE UI)
  if (!session) {
    const isPhone = loginAuthMode === 'phone';
    const thumbWidth = Math.max(100, (switcherTrackWidth - 8) / 2);
    const thumbTranslateX = loginModeAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0, thumbWidth],
    });
    const badgeScale = loginModeAnim.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [1, 1.12, 1],
    });

    return (
      <SafeAreaView style={styles.loginSafeArea}>
        <ModernAlertHost />
        <StatusBar barStyle="light-content" backgroundColor="#070D1F" />
        <ScrollView contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.loginHero}>
            <View
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: 18,
                paddingHorizontal: 20,
                paddingVertical: 12,
                marginBottom: 8,
                elevation: 6,
              }}
            >
              <Image
                source={require('./assets/prasad-netralaya-logo.png')}
                style={{ width: 220, height: 48 }}
                resizeMode="contain"
              />
            </View>
          </View>

          <View
            style={[
              styles.loginGlassCard,
              isPhone
                ? { borderColor: 'rgba(52, 211, 153, 0.45)' }
                : { borderColor: 'rgba(165, 180, 252, 0.28)' },
            ]}
          >
            <Text style={styles.loginHeading}>Sign In</Text>
            <Text style={styles.loginHelper}>
              Enter your registered email or mobile number.
            </Text>

            {/* Sliding Glass Mode Switcher */}
            <View
              style={styles.modeSwitcherTrack}
              onLayout={e => setSwitcherTrackWidth(e.nativeEvent.layout.width)}
            >
              <Animated.View
                style={[
                  styles.modeSwitcherThumb,
                  {
                    width: thumbWidth,
                    backgroundColor: isPhone ? '#10B981' : '#4F46E5',
                    transform: [{ translateX: thumbTranslateX }],
                  },
                ]}
              />
              <Pressable
                style={styles.modeSwitcherBtn}
                onPress={() => {
                  animateLoginMode('email');
                  if (/^\+?[\d\s().-]+$/.test(loginEmail.trim())) setLoginEmail('');
                }}
              >
                <MaterialCommunityIcons
                  name="email-outline"
                  size={15}
                  color={!isPhone ? '#FFFFFF' : '#94A3B8'}
                />
                <Text style={[styles.modeSwitcherText, !isPhone && styles.modeSwitcherTextActive]}>
                  Email ID
                </Text>
              </Pressable>
              <Pressable
                style={styles.modeSwitcherBtn}
                onPress={() => {
                  animateLoginMode('phone');
                  if (/[a-zA-Z@]/.test(loginEmail)) setLoginEmail('');
                }}
              >
                <MaterialCommunityIcons
                  name="cellphone"
                  size={15}
                  color={isPhone ? '#FFFFFF' : '#94A3B8'}
                />
                <Text style={[styles.modeSwitcherText, isPhone && styles.modeSwitcherTextActive]}>
                  Phone Number
                </Text>
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
              <Text style={styles.loginGlassLabel}>
                {isPhone ? 'Registered Mobile (E.164)' : 'Official Email or Phone'}
              </Text>
              <View
                style={[
                  styles.modeBadgePill,
                  isPhone
                    ? { backgroundColor: 'rgba(16,185,129,0.18)', borderColor: 'rgba(52,211,153,0.4)' }
                    : { backgroundColor: 'rgba(99,102,241,0.18)', borderColor: 'rgba(129,140,248,0.4)' },
                ]}
              >
                <Text style={{ fontSize: 10, fontWeight: '800', color: isPhone ? '#6EE7B7' : '#A5B4FC' }}>
                  {isPhone ? 'Phone Mode' : 'Email Mode'}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.loginGlassInputRow,
                isPhone
                  ? { borderColor: 'rgba(52, 211, 153, 0.45)' }
                  : { borderColor: 'rgba(255, 255, 255, 0.2)' },
              ]}
            >
              <Animated.View
                style={[
                  styles.loginIconBadge,
                  {
                    backgroundColor: isPhone ? 'rgba(16,185,129,0.2)' : 'rgba(99,102,241,0.22)',
                    transform: [{ scale: badgeScale }],
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={isPhone ? 'cellphone' : 'email-outline'}
                  size={18}
                  color={isPhone ? '#34D399' : '#A5B4FC'}
                />
              </Animated.View>
              <TextInput
                value={loginEmail}
                onChangeText={handleLoginIdentifierChange}
                placeholder={isPhone ? '+91 98450 12345' : 'doctor@hospital.org or +91...'}
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                keyboardType={isPhone ? 'phone-pad' : 'email-address'}
                style={styles.loginGlassInputField}
              />
            </View>

            <Text style={styles.loginGlassLabel}>Password</Text>
            <View style={styles.loginGlassInputRow}>
              <View style={[styles.loginIconBadge, { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
                <MaterialCommunityIcons name="lock-outline" size={18} color="#CBD5E1" />
              </View>
              <TextInput
                value={loginPassword}
                onChangeText={setLoginPassword}
                placeholder="Enter password"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPassword}
                style={styles.loginGlassInputField}
              />
              <Pressable
                onPress={() => setShowPassword(p => !p)}
                android_ripple={{ color: 'rgba(255,255,255,0.2)', borderless: true }}
                style={{ padding: 4 }}
              >
                <MaterialCommunityIcons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#94A3B8"
                />
              </Pressable>
            </View>

            <View style={{ marginTop: 10 }}>
              <NativeButton
                label={isPhone ? `Sign In with Phone` : `Sign In to ${BRAND_NAME}`}
                icon={isPhone ? 'cellphone-check' : 'login'}
                loading={loggingIn}
                onPress={() => void handleLogin()}
              />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Dashboard Metrics computed from live endpoints
  const verifiedPunchesCount = recentPunches.filter(
    p => p.status === 'verified' || p.status === 'exception_approved'
  ).length;
  const geofenceRate =
    recentPunches.length > 0
      ? Math.round((verifiedPunchesCount / recentPunches.length) * 100)
      : 0;
  const isAdminSection =
    currentTab === 'centres' ||
    currentTab === 'employees' ||
    currentTab === 'admin-doctors' ||
    currentTab === 'admin-doctor-cabins' ||
    currentTab === 'device-security' ||
    currentTab === 'biometrics' ||
    currentTab === 'audit' ||
    currentTab === 'settings';

  const renderDrawer = () => (
    <SideNavigationDrawer
      currentTab={currentTab}
      onSelectTab={setCurrentTab}
      userName={displayUserName}
      userRoleLabel={userRoleLabel}
      orgName={orgDisplayName}
      isAdmin={isAdmin}
      isHr={isHr}
      permissions={sessionPermissions}
      enabledModules={session.enabledModules}
      unreadMessagesCount={mobileChatUnread}
      hasMultipleOrgs={(session.memberships || []).length > 1}
      onSwitchOrg={() => void handleSwitchOrg()}
      onSignOut={handleSignOut}
      onCloseDrawer={closeDrawer}
    />
  );

  const mainContent = (
    <SafeAreaView style={styles.appSafeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      {/* Android Material Top AppBar (Matching Web Header Drawer UX natively) */}
      <View style={styles.appBar}>
        <Pressable
          onPress={() => setMoreSheetOpen(true)}
          android_ripple={{ color: 'rgba(79,70,229,0.2)', borderless: true }}
          style={styles.appBarMenuBtn}
          accessibilityLabel="Open Navigation Menu"
        >
          <MaterialCommunityIcons name="apps" size={24} color={THEME.text} />
        </Pressable>

        <Pressable
          onPress={() => void handleSwitchOrg()}
          android_ripple={{ color: 'rgba(79,70,229,0.14)' }}
          style={styles.orgPillBtn}
        >
          <MaterialCommunityIcons name="hospital-building" size={16} color={THEME.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.orgPillText} numberOfLines={1}>
              {orgDisplayName}
            </Text>
            <Text style={styles.appBarSubTitle} numberOfLines={1}>
              {SCREEN_TITLES[currentTab]}
            </Text>
          </View>
          {(session.memberships || []).length > 1 && (
            <MaterialCommunityIcons name="chevron-down" size={16} color={THEME.textMuted} />
          )}
        </Pressable>

        <View style={styles.appBarActions}>
          <Pressable
            onPress={handleRefreshAll}
            android_ripple={{ color: 'rgba(79,70,229,0.2)', borderless: true }}
            style={styles.appBarIconBtn}
          >
            {syncingData ? (
              <ActivityIndicator size="small" color={THEME.primary} />
            ) : (
              <MaterialCommunityIcons name="refresh" size={21} color={THEME.primary} />
            )}
          </Pressable>

          <Pressable
            onPress={() => setCurrentTab('circulars')}
            android_ripple={{ color: 'rgba(79,70,229,0.2)', borderless: true }}
            style={styles.appBarIconBtn}
          >
            <MaterialCommunityIcons name="bell-outline" size={21} color={THEME.text} />
            {circulars.filter(c => !c.isRead).length > 0 && (
              <View style={styles.notifDot}>
                <Text style={styles.notifDotText}>
                  {circulars.filter(c => !c.isRead).length > 9
                    ? '9+'
                    : circulars.filter(c => !c.isRead).length}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      {/* Main Scrollable Screen Body with Native Pull-to-Refresh */}
      <ScrollView
        style={styles.scrollBg}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 110 },
          isTabletOrDesktop && { maxWidth: 920, alignSelf: 'center', width: '100%' },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={syncingData}
            onRefresh={handleRefreshAll}
            colors={[THEME.primary, THEME.emerald]}
          />
        }
      >
        {/* SCREEN: HOSPITAL OVERVIEW / WORKFORCE DASHBOARD */}
        {currentTab === 'dashboard' && (
          <View style={styles.sectionStack}>
            <View style={styles.onlineRow}>
              <View style={styles.onlinePulseDot} />
              <Text style={styles.onlineMonoLabel} numberOfLines={1}>
                {orgDisplayName.toUpperCase()} • ONLINE
              </Text>
            </View>

            <Text style={styles.dashHeading}>Hospital Overview</Text>
            <Text style={styles.dashSub}>
              Welcome back, {displayUserName} • {userRoleLabel}
            </Text>

            <View style={styles.dashActionRow}>
              <NativeButton
                label="Sync Live"
                icon="refresh"
                variant="outline"
                compact
                loading={syncingData}
                onPress={() => void syncLiveModules(true)}
              />
              <NativeButton
                label="Mark Attendance"
                icon="fingerprint"
                variant="primary"
                compact
                onPress={() => setCurrentTab('attendance')}
              />
              <NativeButton
                label="All Modules"
                icon="menu-open"
                variant="secondary"
                compact
                onPress={openDrawer}
              />
            </View>

            {/* KPI Cards Grid matching Web Mobile UI */}
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCol}>
                <NativeKpiCard
                  title="Active Hospitals"
                  value={centres.length || 1}
                  unit="campuses"
                  subtitle="Normal Range: 1 - 10"
                  progressPercent={Math.min(100, Math.max(25, centres.length * 25))}
                  accentColor={THEME.emerald}
                  icon="hospital-building"
                  onPress={() => isAdmin && setCurrentTab('centres')}
                />
              </View>
              <View style={styles.kpiCol}>
                <NativeKpiCard
                  title="Geofence Verified"
                  value={`${geofenceRate}%`}
                  subtitle="Normal Range: 90 - 100%"
                  progressPercent={geofenceRate}
                  accentColor={geofenceRate >= 90 ? THEME.emerald : THEME.amber}
                  icon="map-marker-check"
                  onPress={() => setCurrentTab('attendance')}
                />
              </View>
              <View style={styles.kpiCol}>
                <NativeKpiCard
                  title="Circulars & Notices"
                  value={circulars.length}
                  unit={`${circulars.filter(c => !c.isRead).length} unread`}
                  subtitle="Hospital Directives"
                  progressPercent={Math.min(100, Math.max(20, circulars.length * 15))}
                  accentColor={THEME.primary}
                  icon="bulletin-board"
                  onPress={() => setCurrentTab('circulars')}
                />
              </View>
              <View style={styles.kpiCol}>
                <NativeKpiCard
                  title="On Duty Today"
                  value={staffCount}
                  unit="staff"
                  subtitle="Directory & Rosters Live"
                  progressPercent={Math.min(100, Math.max(35, staffCount * 5))}
                  accentColor={THEME.emeraldDark}
                  icon="account-group"
                  onPress={() => (isHr ? setCurrentTab('employees') : setCurrentTab('rosters'))}
                />
              </View>
            </View>

            {/* Holidays (2026-2028), Events & Leaves Calendar Card */}
            <MobileOverviewHolidaysCard
              apiFetch={apiFetch}
              canManage={isAdmin}
            />

            {/* Quick Access Native Cards */}
            <NativeCard>
              <Text style={styles.sectionCardTitle}>QUICK HOSPITAL ACTIONS</Text>
              <View style={styles.quickGrid}>
                {[
                  { tab: 'attendance' as MobileNavKey, label: 'Selfie Check-In', icon: 'camera-account' as const, color: THEME.emeraldDark },
                  { tab: 'attendance' as MobileNavKey, label: 'Req. Attendance', icon: 'clock-edit-outline' as const, color: '#0F766E', openReg: true },
                  { tab: 'doctor-availability' as MobileNavKey, label: 'Doctor Cabins', icon: 'doctor' as const, color: THEME.primary },
                  { tab: 'rosters' as MobileNavKey, label: 'Duty Rosters', icon: 'calendar-clock' as const, color: '#0284C7' },
                  { tab: 'leave' as MobileNavKey, label: 'Leave & Comp-Off', icon: 'calendar-check' as const, color: '#D97706' },
                  { tab: 'messages' as MobileNavKey, label: 'Staff Chat', icon: 'message-text' as const, color: '#7C3AED' },
                ].map(item => (
                  <View key={item.label} style={styles.quickTileWrap}>
                    <Pressable
                      onPress={() => {
                        setCurrentTab(item.tab);
                        if ((item as any).openReg) {
                          setOpenRegModalTrigger(c => c + 1);
                        }
                      }}
                      android_ripple={{ color: 'rgba(79,70,229,0.16)' }}
                      style={styles.quickTileInner}
                    >
                      <View style={[styles.quickIconCircle, { backgroundColor: `${item.color}18` }]}>
                        <MaterialCommunityIcons name={item.icon} size={22} color={item.color} />
                      </View>
                      <Text style={styles.quickTileLabel} numberOfLines={1}>
                        {item.label}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </NativeCard>

            {/* Live Attendance Activity */}
            <NativeCard>
              <View style={styles.cardRowBetween}>
                <Text style={styles.sectionCardTitle}>RECENT ATTENDANCE PUNCHES</Text>
                <Text style={styles.badgeSmall}>{recentPunches.length} events</Text>
              </View>
              {recentPunches.length === 0 ? (
                <Text style={styles.mutedText}>No recent punches recorded today.</Text>
              ) : (
                recentPunches.slice(0, 5).map((ev, idx) => (
                  <View key={ev.id || idx} style={styles.punchHistoryRow}>
                    <MaterialCommunityIcons
                      name={ev.eventType === 'check_out' ? 'logout' : 'login'}
                      size={18}
                      color={ev.status === 'verified' ? THEME.emeraldDark : THEME.amberDark}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.punchHistoryTitle}>
                        {ev.employeeName || displayUserName} • {String(ev.eventType || 'punch').replace(/_/g, ' ')}
                      </Text>
                      <Text style={styles.mutedText}>
                        {ev.recordedAt ? new Date(ev.recordedAt).toLocaleString() : 'Just now'}
                      </Text>
                    </View>
                    <Text style={styles.statusTag}>
                      {String(ev.status || 'verified').toUpperCase()}
                    </Text>
                  </View>
                ))
              )}
            </NativeCard>
          </View>
        )}

        {/* SCREEN: ATTENDANCE & HARDWARE DEVICE/SIM SECURITY */}
        {currentTab === 'attendance' && (
          <View style={styles.sectionStack}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
            >
              {[
                { key: 'checkin' as const, label: 'Check-In & GPS' },
                { key: 'my_attendance' as const, label: 'My Attendance' },
                ...((isAdmin || isHr) ? [{ key: 'stream' as const, label: 'Live Stream' }] : []),
                ...((isAdmin || isHr) ? [{ key: 'register' as const, label: 'Daily Register' }] : []),
                ...((isAdmin || isHr) ? [{ key: 'overview' as const, label: 'Overview & Manage' }] : []),
                { key: 'regularisation' as const, label: 'Missed Attendance' },
                { key: 'overtime' as const, label: 'Overtime' },
                ...((isAdmin || isHr) ? [{ key: 'policies' as const, label: 'Policies' }] : []),
                { key: 'devices' as const, label: 'Device & Security' },
                ...((isAdmin || isHr) && (!Array.isArray(session.enabledModules) || session.enabledModules.includes('biometrics'))
                  ? [{ key: 'biometrics' as const, label: 'Biometrics' }]
                  : []),
              ].map(tab => (
                <NativeChip
                  key={tab.key}
                  label={tab.label}
                  active={attendanceSubTab === tab.key}
                  onPress={() => {
                    if (tab.key === 'biometrics') {
                      setCurrentTab('biometrics');
                    } else {
                      setAttendanceSubTab(tab.key);
                    }
                  }}
                />
              ))}
            </ScrollView>

            {attendanceSubTab === 'devices' && (
              <DeviceSecurityPanel
                activeOrgId={activeOrgId}
                apiBaseUrl={MOBILE_API_BASE}
                externalAuthToken={session.token}
                refreshTrigger={deviceRefreshTick}
                alwaysShow
                onOwnershipMismatch={setDeviceOwnerMismatch}
                onSecurityStatusChange={setDeviceSecurityStatus}
                onBoundReady={setBoundDeviceCtx}
              />
            )}

            {attendanceSubTab === 'checkin' && (
              <>
                {(!boundDeviceCtx || deviceOwnerMismatch) && (
                  <DeviceSecurityPanel
                    activeOrgId={activeOrgId}
                    apiBaseUrl={MOBILE_API_BASE}
                    externalAuthToken={session.token}
                    refreshTrigger={deviceRefreshTick}
                    onOwnershipMismatch={setDeviceOwnerMismatch}
                    onSecurityStatusChange={setDeviceSecurityStatus}
                    onBoundReady={setBoundDeviceCtx}
                  />
                )}

            {deviceOwnerMismatch ? (
              <NativeCard style={{ backgroundColor: '#FFF1F2', borderColor: '#FDA4AF' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <MaterialCommunityIcons name="shield-off-outline" size={20} color="#BE123C" />
                  <Text style={[styles.sectionHeading, { color: '#9F1239' }]}>
                    Attendance Module Disabled
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: '#881337', lineHeight: 18 }}>
                  {deviceOwnerMismatch}
                </Text>
              </NativeCard>
            ) : !boundDeviceCtx ? (
              <NativeCard style={{ backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <MaterialCommunityIcons name="cellphone-lock" size={20} color="#B45309" />
                  <Text style={[styles.sectionHeading, { color: '#92400E' }]}>
                    Device &amp; SIM Registration Required
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: '#78350F', lineHeight: 18 }}>
                  {deviceSecurityStatus?.boundDevice?.simStatus === 'Re-registration Pending'
                    ? 'Your device re-registration is awaiting administrator approval. Attendance marking will unlock once approved.'
                    : deviceSecurityStatus?.boundDevice && deviceSecurityStatus.boundDevice.registrationStatus !== 'revoked'
                    ? `SIM or device integrity changed (${deviceSecurityStatus.boundDevice.simStatus}). Tap "Register & Verify Device" in the security card above before marking attendance.`
                    : 'Register and verify this handset in the Device & SIM Security card above before marking attendance.'}
                </Text>
              </NativeCard>
            ) : (
              <>
            <NativeCard>
              <View style={styles.cardRowBetween}>
                <View style={styles.pillEmerald}>
                  <View style={styles.onlinePulseDot} />
                  <Text style={styles.pillEmeraldText}>ATTENDANCE CHECK-IN</Text>
                </View>
                <Text style={styles.clockText}>
                  {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} IST
                </Text>
              </View>

              <Text style={styles.sectionHeading}>Duty Presence Status</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 }}>
                <View
                  style={[
                    styles.presencePill,
                    attendanceStatus.includes('Punched In')
                      ? { backgroundColor: THEME.emeraldSoft }
                      : attendanceStatus.includes('On Break')
                      ? { backgroundColor: THEME.amberSoft }
                      : { backgroundColor: '#F1F5F9' },
                  ]}
                >
                  <Text style={styles.presencePillText}>{attendanceStatus}</Text>
                </View>
                {lastPunchTime ? <Text style={styles.mutedText}>Last: {lastPunchTime}</Text> : null}
              </View>

              {centres.length > 1 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  {centres.map((ct, idx) => (
                    <NativeChip
                      key={ct.id}
                      label={ct.code || ct.name}
                      active={selectedCentreIdx === idx}
                      onPress={() => setSelectedCentreIdx(idx)}
                    />
                  ))}
                </View>
              )}

              <View style={styles.gpsBox}>
                <View style={styles.cardRowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <MaterialCommunityIcons name="crosshairs-gps" size={18} color={THEME.primary} />
                    <Text style={styles.gpsTitle}>Device Hardware GPS</Text>
                  </View>
                  <NativeButton
                    label={locationPermission === 'granted' ? 'Refresh GPS' : 'Grant GPS'}
                    icon="radar"
                    variant={locationPermission === 'granted' ? 'secondary' : 'primary'}
                    compact
                    onPress={() => void refreshLocation(true)}
                  />
                </View>

                <Text style={styles.gpsCoords}>
                  {locationCoords
                    ? `Lat ${locationCoords.latitude.toFixed(5)} • Lon ${locationCoords.longitude.toFixed(5)} • ±${locationCoords.accuracy}m`
                    : 'Tap Grant GPS to acquire Android fused coordinates...'}
                </Text>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: isInsideGeofence ? THEME.emerald : THEME.amber,
                    }}
                  />
                  <Text style={styles.mutedText}>
                    Distance to {activeCentre.name}:{' '}
                    <Text style={{ fontWeight: '800', color: THEME.text }}>
                      {calculatedDistance !== null ? `${calculatedDistance}m` : 'Checking...'}
                    </Text>{' '}
                    (Limit {radiusMeters}m)
                  </Text>
                </View>
              </View>

              <View style={{ gap: 10, marginTop: 12 }}>
                {attendanceStatus.includes('Punched In') ? (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <NativeButton
                        label="Break Start"
                        icon="coffee-outline"
                        variant="secondary"
                        disabled={isPunching}
                        loading={isPunching}
                        onPress={() => void handleInitiatePunch('break_start')}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <NativeButton
                        label="Check-Out"
                        icon="logout"
                        variant="danger"
                        disabled={isPunching}
                        loading={isPunching}
                        onPress={() => void handleInitiatePunch('check_out')}
                      />
                    </View>
                  </View>
                ) : attendanceStatus === 'On Break' ? (
                  <NativeButton
                    label="Break End"
                    icon="play-circle-outline"
                    variant="emerald"
                    disabled={isPunching}
                    loading={isPunching}
                    onPress={() => void handleInitiatePunch('break_end')}
                  />
                ) : (
                  <NativeButton
                    label="Selfie + Check-In (Signed)"
                    icon="camera-iris"
                    variant="emerald"
                    loading={isPunching}
                    onPress={() => void handleInitiatePunch('check_in')}
                  />
                )}
              </View>
            </NativeCard>
              </>
            )}
              </>
            )}

            {attendanceSubTab === 'my_attendance' && (
              <MobileMyAttendanceSection
                apiFetch={apiFetch}
                myMembershipId={activeMembership?.id || session.activeMembershipId}
              />
            )}

            {attendanceSubTab === 'stream' && (isAdmin || isHr) && (
              <MobileLiveStreamSection
                apiFetch={apiFetch}
                isSuperAdmin={Boolean(
                  (session.roles || []).includes('Platform Super Admin')
                )}
              />
            )}

            {attendanceSubTab === 'register' && <MobileDailyRegisterSection apiFetch={apiFetch} />}

            {attendanceSubTab === 'regularisation' && (
              <AttendanceApprovalSection
                apiFetch={apiFetch}
                orgName={orgDisplayName}
                myMembershipId={activeMembership?.id || session.activeMembershipId}
                canApprove={isHr || sessionPermissions.includes('attendance:correct') || sessionPermissions.includes('attendance:exception')}
                employees={staffList}
                openRequestTrigger={openRegModalTrigger}
                onChanged={() => syncLiveModules(false)}
              />
            )}

            {attendanceSubTab === 'overview' && (
              <MobileAttendanceManageSection
                apiFetch={apiFetch}
                canManage={isAdmin || isHr}
              />
            )}

            {attendanceSubTab === 'overtime' && (
              <MobileOvertimeSection
                apiFetch={apiFetch}
                canApprove={isAdmin || isHr || sessionPermissions.includes('attendance:correct')}
              />
            )}

            {attendanceSubTab === 'policies' && (
              <MobileAttendancePoliciesSection
                apiFetch={apiFetch}
                canEdit={isAdmin || isHr}
              />
            )}
          </View>
        )}

        {/* SCREEN: DOCTOR AVAILABILITY */}
        {currentTab === 'doctor-availability' && (
          <View style={styles.sectionStack}>
            {doctorBoard.length === 0 ? (
              <NativeCard>
                <Text style={styles.sectionHeading}>Doctor Availability Board</Text>
                <Text style={styles.mutedText}>No active doctors found in this organisation.</Text>
              </NativeCard>
            ) : (
              doctorBoard.map(doc => {
                const isAvailable =
                  doc.currentStatus === 'available_cabin' ||
                  doc.currentStatus === 'in_opd' ||
                  doc.currentStatus === 'in_consultation';
                return (
                  <NativeCard key={doc.id || doc.membershipId}>
                    <View style={styles.cardRowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.sectionCardTitle}>
                          {doc.departmentName || doc.speciality || 'CONSULTANT'}
                        </Text>
                        <Text style={styles.sectionHeading}>{doc.doctorName}</Text>
                        <Text style={styles.mutedText}>
                          {doc.cabinDisplayName || doc.cabinNumber || 'Unassigned Cabin'}
                        </Text>
                      </View>
                      <Switch
                        value={isAvailable}
                        onValueChange={val =>
                          void handleUpdateDoctorAvailability(
                            doc,
                            val ? 'available_cabin' : 'stepped_out'
                          )
                        }
                        trackColor={{ false: '#CBD5E1', true: '#A5B4FC' }}
                        thumbColor={isAvailable ? THEME.primary : '#94A3B8'}
                      />
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                      {[
                        { code: 'available_cabin', label: 'Available' },
                        { code: 'in_consultation', label: 'Consulting' },
                        { code: 'in_ot', label: 'In OT' },
                        { code: 'in_opd', label: 'In OPD' },
                        { code: 'stepped_out', label: 'Out' },
                      ].map(st => (
                        <NativeChip
                          key={st.code}
                          label={st.label}
                          active={doc.currentStatus === st.code}
                          onPress={() => void handleUpdateDoctorAvailability(doc, st.code)}
                        />
                      ))}
                    </View>
                  </NativeCard>
                );
              })
            )}
          </View>
        )}

        {/* SCREEN: DUTY ROSTERS */}
        {currentTab === 'rosters' && (
          <View style={styles.sectionStack}>
            <MobileRosterSection
              shifts={rosterShifts}
              assignments={rosterAssignments}
              canManage={isAdmin || isHr}
              apiFetch={apiFetch}
              onRefresh={() => syncLiveModules(false)}
            />
          </View>
        )}

        {/* SCREEN: MEDICAL CAMPS (BIG CARDS + CREATE NEW CAMP + REGISTER ATTENDEE) */}
        {currentTab === 'camps' && (
          <View style={styles.sectionStack}>
            <MobileCampsSection
              camps={camps}
              selectedCampIdx={selectedCampIdx}
              onSelectCampIdx={setSelectedCampIdx}
              campSlots={campSlots}
              campRegistrations={campRegistrations}
              campFilter={campFilter}
              onChangeFilter={setCampFilter}
              onToggleCheckIn={handleToggleCampCheckIn}
              canManage={isAdmin || isHr}
              apiFetch={apiFetch}
              onRefresh={() => syncLiveModules(false)}
            />
          </View>
        )}

        {/* SCREEN: LEAVE & COMP-OFF */}
        {currentTab === 'leave' && (
          <View style={styles.sectionStack}>
            <NativeCard>
              <View style={styles.cardRowBetween}>
                <Text style={styles.sectionCardTitle}>LEAVE BALANCES</Text>
                <NativeButton
                  label="Apply Leave"
                  icon="plus"
                  compact
                  onPress={() => setShowApplyLeaveModal(true)}
                />
              </View>
              <View style={styles.kpiGrid}>
                {leaveBalances.map((b, i) => (
                  <View key={b.code || i} style={styles.leaveQuotaTile}>
                    <Text style={styles.leaveQuotaNum}>{b.balanceDays}</Text>
                    <Text style={styles.rowTitle}>{b.name}</Text>
                    <Text style={styles.mutedText}>
                      Used {b.usedDays}/{b.annualQuotaDays}
                    </Text>
                  </View>
                ))}
              </View>
            </NativeCard>

            <NativeCard>
              <Text style={styles.sectionCardTitle}>LEAVE APPLICATIONS ({leaveApps.length})</Text>
              {leaveApps.length === 0 ? (
                <Text style={styles.mutedText}>No leave applications found.</Text>
              ) : (
                leaveApps.map(appItem => (
                  <View key={appItem.id} style={styles.leaveRowBox}>
                    <View style={styles.cardRowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>
                          {appItem.employeeName || appItem.leaveTypeCode} ({appItem.totalDays}d)
                        </Text>
                        <Text style={styles.mutedText}>
                          {appItem.startDate} • {appItem.reason}
                        </Text>
                      </View>
                      <Text style={styles.statusTag}>
                        {String(appItem.status || 'pending').toUpperCase()}
                      </Text>
                    </View>
                    {isHr && String(appItem.status).toLowerCase() === 'pending' && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <NativeButton
                          label="Approve"
                          icon="check"
                          variant="emerald"
                          compact
                          onPress={() => handleLeaveDecision(appItem, 'approve')}
                        />
                        <NativeButton
                          label="Reject"
                          icon="close"
                          variant="danger"
                          compact
                          onPress={() => handleLeaveDecision(appItem, 'reject')}
                        />
                      </View>
                    )}
                  </View>
                ))
              )}
            </NativeCard>
            <MobileLeaveQuotasCard
              apiFetch={apiFetch}
              canManage={isAdmin || isHr}
              onRefreshParent={() => syncLiveModules(false)}
            />
          </View>
        )}

        {/* SCREEN: INDIAN PAYROLL & TDS */}
        {currentTab === 'payroll' && (
          <View style={styles.sectionStack}>
            {payslips.length === 0 ? (
              <NativeCard>
                <Text style={styles.sectionHeading}>Digital Payslips</Text>
                <Text style={styles.mutedText}>No released payslips available for this period yet.</Text>
              </NativeCard>
            ) : (
              payslips.map((slip: any, idx: number) => {
                const rec = slip.record || slip;
                const netPaise = rec.netPayPaise ?? rec.calculation?.netPayablePaise ?? 0;
                const grossPaise = rec.grossPaise ?? rec.calculation?.earnings?.totalGrossPaise ?? 0;
                const dedPaise = rec.deductionsPaise ?? rec.calculation?.deductions?.totalDeductionsPaise ?? 0;
                return (
                  <NativeCard key={slip.runId || slip.id || idx}>
                    <View style={styles.cardRowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.sectionCardTitle}>INDIAN STATUTORY PAYSLIP</Text>
                        <Text style={styles.sectionHeading}>{slip.payrollMonth || slip.period}</Text>
                        <Text style={styles.mutedText}>
                          {rec.employeeName || displayUserName} ({rec.staffCode || rec.employeeCode || ''})
                        </Text>
                      </View>
                      <NativeButton
                        label="Details"
                        icon="file-document-outline"
                        variant="outline"
                        compact
                        onPress={() => setSelectedPayslip({ slip, rec, netPaise, grossPaise, dedPaise })}
                      />
                    </View>
                    <View style={styles.netPayBanner}>
                      <Text style={styles.netPayCaption}>NET DISBURSABLE TAKE-HOME</Text>
                      <Text style={styles.netPayValue}>
                        ₹{Math.round(netPaise / 100).toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </NativeCard>
                );
              })
            )}

            <MobilePayrollBatchesCard
              apiFetch={apiFetch}
              canManage={isAdmin || isHr}
              onRefreshParent={() => syncLiveModules(false)}
            />

            <MobilePayrollSetupCard
              apiFetch={apiFetch}
              canManage={isAdmin || isHr}
            />
          </View>
        )}

        {/* SCREEN: CIRCULARS & NOTICES */}
        {currentTab === 'circulars' && (
          <View style={styles.sectionStack}>
            <View style={[styles.cardRowBetween, { flexWrap: 'wrap', gap: 8 }]}>
              <Text style={styles.sectionHeading}>Notifications &amp; Circulars</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {(isAdmin || isHr) && (
                  <NativeButton
                    label="New Circular"
                    icon="bullhorn-outline"
                    variant="primary"
                    compact
                    onPress={() => {
                      setCircNumber(`CIRC-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`);
                      setCircTitle('');
                      setCircBody('');
                      setCircMandatory(false);
                      setShowCircularModal(true);
                    }}
                  />
                )}
                {circulars.some(c => !c.isRead) && (
                  <NativeButton
                    label="Mark all read"
                    icon="check-all"
                    variant="secondary"
                    compact
                    onPress={async () => {
                      setCirculars(prev => prev.map(item => ({ ...item, isRead: true })));
                      await apiFetch('/api/v1/notifications/read-all', { method: 'POST' }).catch(() => undefined);
                      showToast('All notifications marked read');
                    }}
                  />
                )}
              </View>
            </View>
            {circulars.length === 0 ? (
              <NativeCard>
                <Text style={styles.sectionHeading}>Hospital Circulars</Text>
                <Text style={styles.mutedText}>No active notices or circulars published.</Text>
              </NativeCard>
            ) : (
              circulars.map(circ => (
                <NativeCard key={circ.id}>
                  <View style={styles.cardRowBetween}>
                    <Text style={styles.sectionCardTitle}>
                      {String(circ.category || 'CIRCULARS').toUpperCase()} • {circ.isRead ? 'READ' : 'UNREAD'}
                    </Text>
                    <Text style={styles.statusTag}>{String(circ.severity || 'INFO').toUpperCase()}</Text>
                  </View>
                  <Text style={styles.sectionHeading}>{circ.title}</Text>
                  <Text style={styles.mutedText}>{circ.body}</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    {!circ.isRead && (
                      <NativeButton
                        label="Mark Read"
                        icon="check"
                        variant="secondary"
                        compact
                        onPress={async () => {
                          setCirculars(prev =>
                            prev.map(item => (item.id === circ.id ? { ...item, isRead: true } : item))
                          );
                          await apiFetch(`/api/v1/notifications/${circ.id}/read`, { method: 'POST' }).catch(() => undefined);
                        }}
                      />
                    )}
                    {circ.deepLink && circ.deepLink !== 'circulars' && (
                      <NativeButton
                        label={`Open ${String(circ.category || circ.deepLink)}`}
                        icon="arrow-right"
                        variant="outline"
                        compact
                        onPress={async () => {
                          if (!circ.isRead) {
                            setCirculars(prev =>
                              prev.map(item => (item.id === circ.id ? { ...item, isRead: true } : item))
                            );
                            await apiFetch(`/api/v1/notifications/${circ.id}/read`, { method: 'POST' }).catch(() => undefined);
                          }
                          const ALLOWED_NAV_TABS: MobileNavKey[] = [
                            'dashboard',
                            'attendance',
                            'doctor-availability',
                            'rosters',
                            'leave',
                            'camps',
                            'payroll',
                            'circulars',
                            'messages',
                            ...(isHr ? (['employees', 'audit'] as MobileNavKey[]) : []),
                            ...(isAdmin
                              ? ([
                                  'centres',
                                  'admin-doctors',
                                  'admin-doctor-cabins',
                                  'device-security',
                                  'settings',
                                ] as MobileNavKey[])
                              : []),
                          ];
                          const targetTab = ALLOWED_NAV_TABS.includes(circ.deepLink as MobileNavKey)
                            ? (circ.deepLink as MobileNavKey)
                            : 'circulars';
                          setCurrentTab(targetTab);
                        }}
                      />
                    )}
                  </View>
                </NativeCard>
              ))
            )}
          </View>
        )}

        {/* SCREEN: CHAT & MESSAGES */}
        {currentTab === 'messages' && (
          <View style={styles.sectionStack}>
            <MobileChatSection
              activeOrgId={activeOrgId}
              isTabletOrDesktop={isTabletOrDesktop}
              onUnreadCountChange={setMobileChatUnread}
              apiBaseUrl={MOBILE_API_BASE}
              externalAuthToken={session.token}
              externalSessionUser={{
                id: session.user?.id,
                email: session.user?.email,
                fullName: displayUserName,
              }}
            />
          </View>
        )}

        {/* ADMIN & GOVERNANCE MODULES */}
        {isAdminSection && (
          <AdminModulesSection
            currentTab={currentTab}
            apiFetch={apiFetch}
            centres={centres}
            activeOrgId={activeOrgId}
            locationCoords={locationCoords}
            onRefreshParent={() => {
              setDeviceRefreshTick(t => t + 1);
              return syncLiveModules(false);
            }}
          />
        )}
      </ScrollView>

      {/* NATIVE CAMERA SELFIE MODAL */}
      <Modal visible={Boolean(pendingPunchType)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Live Selfie Verification</Text>
            <Text style={styles.mutedText}>
              {cameraReady
                ? 'Align your face inside the frame for your Android Keystore signed punch.'
                : 'Initializing front camera...'}
            </Text>
            <View style={styles.cameraBox} collapsable={false}>
              <CameraView
                ref={cameraRef}
                style={{ width: '100%', height: 280 }}
                facing="front"
                onCameraReady={() => setCameraReady(true)}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Cancel"
                  variant="secondary"
                  disabled={capturingSelfie}
                  onPress={() => {
                    setCameraReady(false);
                    setPendingPunchType(null);
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label={cameraReady ? 'Capture & Punch' : 'Starting Camera...'}
                  icon="camera"
                  disabled={!cameraReady}
                  loading={capturingSelfie}
                  onPress={() => void handleCaptureSelfieAndPunch()}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* APPLY LEAVE MODAL */}
      <Modal visible={showApplyLeaveModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Apply for Leave</Text>
            <Text style={styles.mutedText}>Submitted to {BRAND_NAME} Leave Workflow</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
              {(leaveTypes.length > 0
                ? leaveTypes
                : [
                    { code: 'casual_leave', name: 'Casual Leave' },
                    { code: 'sick_leave', name: 'Sick Leave' },
                    { code: 'earned_leave', name: 'Earned Leave' },
                  ]
              ).map((lt: any) => (
                <NativeChip
                  key={lt.code}
                  label={lt.name}
                  active={leaveTypeCode === lt.code}
                  onPress={() => setLeaveTypeCode(lt.code)}
                />
              ))}
            </View>
            <Text style={styles.inputLabel}>Duration (Days)</Text>
            <TextInput
              style={styles.modalInput}
              keyboardType="numeric"
              value={leaveDays}
              onChangeText={setLeaveDays}
            />
            <Text style={styles.inputLabel}>Reason for Leave</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Reason..."
              value={leaveReason}
              onChangeText={setLeaveReason}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Cancel"
                  variant="secondary"
                  onPress={() => setShowApplyLeaveModal(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Submit"
                  icon="check"
                  onPress={() => void handleApplyLeave()}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* POST NEW CIRCULAR / ANNOUNCEMENT MODAL */}
      <Modal visible={showCircularModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Publish Hospital Circular</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Reference No. (e.g. CIRC-2026-412)"
              value={circNumber}
              onChangeText={setCircNumber}
            />
            <TextInput
              style={styles.modalInput}
              placeholder="Circular / Announcement Title"
              value={circTitle}
              onChangeText={setCircTitle}
            />
            <TextInput
              style={[styles.modalInput, { minHeight: 90, textAlignVertical: 'top' }]}
              placeholder="Enter full announcement or directive for staff..."
              value={circBody}
              onChangeText={setCircBody}
              multiline
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={styles.mutedText}>Mandatory Acknowledgement (High Priority)</Text>
              <Switch value={circMandatory} onValueChange={setCircMandatory} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowCircularModal(false)} />
              <NativeButton
                label="Broadcast"
                icon="send"
                compact
                loading={circPublishing}
                onPress={async () => {
                  if (!circTitle.trim() || !circBody.trim()) {
                    modernAlert('Required', 'Please enter both title and message content.');
                    return;
                  }
                  setCircPublishing(true);
                  try {
                    await apiFetch('/api/v1/communication/circulars', {
                      method: 'POST',
                      body: JSON.stringify({
                        circularNumber: circNumber.trim(),
                        title: circTitle.trim(),
                        content: circBody.trim(),
                        isMandatoryAck: circMandatory,
                      }),
                    });
                    setShowCircularModal(false);
                    showToast('Circular published to all staff');
                    await syncLiveModules(false);
                  } catch (err: any) {
                    modernAlert('Publish Failed', err?.message || 'Unable to publish circular');
                  } finally {
                    setCircPublishing(false);
                  }
                }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* PAYSLIP BREAKDOWN MODAL */}
      <Modal visible={Boolean(selectedPayslip)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Payslip • {selectedPayslip?.slip?.payrollMonth || selectedPayslip?.slip?.period}
            </Text>
            <View style={styles.payDetailRow}>
              <Text style={styles.mutedText}>Gross Earnings</Text>
              <Text style={styles.rowTitle}>
                ₹{Math.round((selectedPayslip?.grossPaise || 0) / 100).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.payDetailRow}>
              <Text style={styles.mutedText}>Statutory Deductions (PF/ESI/PT/TDS)</Text>
              <Text style={[styles.rowTitle, { color: THEME.rose }]}>
                - ₹{Math.round((selectedPayslip?.dedPaise || 0) / 100).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.payDetailRow}>
              <Text style={styles.rowTitle}>Net Disbursable</Text>
              <Text style={[styles.rowTitle, { color: THEME.emeraldDark }]}>
                ₹{Math.round((selectedPayslip?.netPaise || 0) / 100).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={{ marginTop: 14 }}>
              <NativeButton
                label="Close"
                variant="secondary"
                onPress={() => setSelectedPayslip(null)}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Geofence Rejection Approval Modal (Mandatory Note) */}
      <Modal
        visible={Boolean(geoRejectApproval)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => !submittingGeoApproval && setGeoRejectApproval(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  backgroundColor: '#FEF2F2',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <MaterialCommunityIcons name="map-marker-alert-outline" size={22} color="#DC2626" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionHeading}>Raise Geofence Rejection Approval</Text>
                <Text style={styles.mutedText}>
                  {geoRejectApproval?.centreName} • {geoRejectApproval?.distance}m (Limit {geoRejectApproval?.radiusMeters}m)
                </Text>
              </View>
            </View>

            <Text style={styles.inputLabel}>
              Mandatory Note / Reason <Text style={{ color: '#DC2626' }}>*</Text>
            </Text>
            <TextInput
              style={[styles.modalInput, { minHeight: 88, textAlignVertical: 'top', marginTop: 6 }]}
              value={geoRejectNote}
              onChangeText={setGeoRejectNote}
              multiline
              placeholder="Explain why punch was outside campus geofence (e.g., outreach camp, field duty, patient escort)..."
              placeholderTextColor="#94A3B8"
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Cancel"
                  variant="secondary"
                  disabled={submittingGeoApproval}
                  onPress={() => setGeoRejectApproval(null)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label={submittingGeoApproval ? 'Submitting...' : 'Submit Approval'}
                  variant="primary"
                  loading={submittingGeoApproval}
                  onPress={async () => {
                    if (!geoRejectApproval) return;
                    if (!geoRejectNote.trim()) {
                      modernAlert(
                        'Mandatory Note Required',
                        'Please enter a note explaining the outside-geofence attendance before submitting.',
                        undefined,
                        'warning'
                      );
                      return;
                    }
                    setSubmittingGeoApproval(true);
                    try {
                      const missedEvent =
                        geoRejectApproval.eventType === 'check_out' ? 'check_out' : 'check_in';
                      const isoTime = `${geoRejectApproval.attendanceDate}T${geoRejectApproval.timeHHMM}:00Z`;
                      await apiFetch('/api/v1/attendance/regularisation/requests', {
                        method: 'POST',
                        body: JSON.stringify({
                          membershipId: activeMembership?.id || session.activeMembershipId,
                          attendanceDate: geoRejectApproval.attendanceDate,
                          missedEvent,
                          ...(missedEvent === 'check_in'
                            ? { requestedCheckInAt: isoTime }
                            : { requestedCheckOutAt: isoTime }),
                          reason: geoRejectNote.trim(),
                          approverMessage: `Geofence rejection approval (${geoRejectApproval.status}) at ${geoRejectApproval.centreName} — Distance: ${geoRejectApproval.distance}m (Limit: ${geoRejectApproval.radiusMeters}m).`,
                          saveAsDraft: false,
                        }),
                      });
                      setGeoRejectApproval(null);
                      setGeoRejectNote('');
                      modernAlert(
                        'Approval Request Submitted',
                        'Your geofence rejection approval request has been sent to HR/Admin for review.',
                        undefined,
                        'success'
                      );
                      await syncLiveModules(false);
                    } catch (err: any) {
                      modernAlert(
                        'Submission Failed',
                        err?.message || 'Unable to submit geofence approval request.',
                        undefined,
                        'error'
                      );
                    } finally {
                      setSubmittingGeoApproval(false);
                    }
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Non-Android Slide Drawer Fallback */}
      {Platform.OS !== 'android' && (
        <Modal visible={fallbackDrawerOpen} transparent animationType="fade">
          <View style={{ flex: 1, flexDirection: 'row', backgroundColor: 'rgba(15,23,42,0.55)' }}>
            <View style={{ width: 300, flex: 1, maxWidth: 300 }}>{renderDrawer()}</View>
            <Pressable style={{ flex: 1 }} onPress={closeDrawer} />
          </View>
        </Modal>
      )}
      {/* Floating Pill + Label Reveal + Badge Count Bottom Tab Bar */}
      <FloatingTabBar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        unreadMessagesCount={mobileChatUnread}
        userName={displayUserName}
        userRoleLabel={userRoleLabel}
        orgName={orgDisplayName}
        isAdmin={isAdmin}
        isHr={isHr}
        permissions={sessionPermissions}
        enabledModules={session.enabledModules}
        hasMultipleOrgs={(session.memberships || []).length > 1}
        onSwitchOrg={() => void handleSwitchOrg()}
        onSignOut={handleSignOut}
        moreOpenExternal={moreSheetOpen}
        onMoreOpenChange={setMoreSheetOpen}
      />
      {/* Drishti AI Assistant (controlled by Super Admin 'ai_assistant' module toggle) */}
      <DrishtiMobileAssistant
        apiFetch={apiFetch}
        enabled={
          !Array.isArray(session.enabledModules) ||
          session.enabledModules.includes('ai_assistant')
        }
        isHrAdmin={isAdmin || isHr}
      />
      <ModernAlertHost />
    </SafeAreaView>
  );

  return mainContent;
}

const styles = StyleSheet.create({
  loginSafeArea: { flex: 1, backgroundColor: '#070D1F' },
  loginScroll: { padding: 20, paddingTop: 42, paddingBottom: 40, gap: 20 },
  loginHero: { alignItems: 'center', gap: 8 },
  loginLogo: { width: 88, height: 88, borderRadius: 22 },
  loginBrandTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: 0.4 },
  loginBrandSub: { color: '#93C5FD', fontSize: 12, fontWeight: '700' },
  loginGlassCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderRadius: 24,
    padding: 20,
    gap: 12,
  },
  loginHeading: { fontSize: 19, fontWeight: '900', color: '#FFFFFF' },
  loginHelper: { fontSize: 12, color: '#CBD5E1', lineHeight: 18 },
  modeSwitcherTrack: {
    position: 'relative',
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 16,
    padding: 4,
    marginTop: 4,
  },
  modeSwitcherThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
  },
  modeSwitcherBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    zIndex: 2,
  },
  modeSwitcherText: { fontSize: 12, fontWeight: '800', color: '#94A3B8' },
  modeSwitcherTextActive: { color: '#FFFFFF' },
  modeBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  loginGlassLabel: { fontSize: 11, fontWeight: '800', color: '#E2E8F0', marginTop: 4 },
  loginGlassInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  loginIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginGlassInputField: { flex: 1, fontSize: 14, color: '#FFFFFF', paddingVertical: 6 },
  loginCard: { gap: 10 },
  inputLabel: { fontSize: 11, fontWeight: '800', color: '#475569', marginTop: 4 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  inputField: { flex: 1, fontSize: 14, color: THEME.text, paddingVertical: 6 },

  appSafeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    elevation: 3,
  },
  appBarMenuBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orgPillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F5F7FC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  orgPillText: { fontSize: 12, fontWeight: '800', color: THEME.text },
  appBarSubTitle: { fontSize: 10, fontWeight: '700', color: THEME.primary },
  appBarActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  appBarIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: THEME.rose,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  notifDotText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900' },

  scrollBg: { flex: 1, backgroundColor: THEME.surface },
  scrollContent: { padding: 14, paddingBottom: 42 },
  sectionStack: { gap: 14 },

  onlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  onlinePulseDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: THEME.emerald },
  onlineMonoLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.emeraldDark,
    letterSpacing: 0.8,
  },
  dashHeading: { fontSize: 22, fontWeight: '900', color: THEME.text },
  dashSub: { fontSize: 12, color: THEME.textMuted, marginTop: -8 },
  dashActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCol: {
    width: '48%',
    flexGrow: 1,
  },
  sectionCardTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  sectionHeading: { fontSize: 16, fontWeight: '900', color: THEME.text },
  mutedText: { fontSize: 12, color: THEME.textMuted },
  cardRowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  badgeSmall: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.primary,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },

  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickTileWrap: {
    width: '30%',
    flexGrow: 1,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  quickTileInner: { alignItems: 'center', paddingVertical: 12, paddingHorizontal: 6, gap: 6 },
  quickIconCircle: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  quickTileLabel: { fontSize: 11, fontWeight: '700', color: THEME.text, textAlign: 'center' },

  punchHistoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  punchHistoryTitle: { fontSize: 13, fontWeight: '700', color: THEME.text },
  statusTag: {
    fontSize: 10,
    fontWeight: '800',
    color: THEME.primary,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },

  pillEmerald: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.emeraldSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillEmeraldText: { fontSize: 10, fontWeight: '800', color: THEME.emeraldDark },
  clockText: { fontSize: 12, fontWeight: '800', color: THEME.text },
  presencePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  presencePillText: { fontSize: 12, fontWeight: '800', color: THEME.text },

  gpsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  gpsTitle: { fontSize: 13, fontWeight: '800', color: THEME.text },
  gpsCoords: { fontSize: 12, color: THEME.primary, fontWeight: '600' },

  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  codeBadge: {
    backgroundColor: THEME.primarySoft,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  codeBadgeText: { fontSize: 11, fontWeight: '900', color: THEME.primary },
  rowTitle: { fontSize: 13, fontWeight: '800', color: THEME.text },

  slotCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 10,
    minWidth: 100,
    alignItems: 'center',
  },
  campRegBox: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },

  leaveQuotaTile: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 2,
  },
  leaveQuotaNum: { fontSize: 22, fontWeight: '900', color: THEME.primary },
  leaveRowBox: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' },

  netPayBanner: {
    marginTop: 12,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  netPayCaption: { fontSize: 10, fontWeight: '800', color: THEME.emeraldDark },
  netPayValue: { fontSize: 22, fontWeight: '900', color: '#065F46', marginTop: 2 },
  payDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    elevation: 8,
    overflow: 'hidden',
  },
  modalTitle: { fontSize: 17, fontWeight: '900', color: THEME.text, marginBottom: 4 },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: THEME.text,
    marginBottom: 10,
  },
  cameraBox: {
    width: '100%',
    height: 280,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    marginVertical: 14,
    position: 'relative',
  },
});
