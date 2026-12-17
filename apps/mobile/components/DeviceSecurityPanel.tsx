import React, { useState, useCallback, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  NativeModules,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NativeButton } from './NativeUI';
import {
  checkNativeSimIntegrityWithServer,
  collectNativeAttestationPayload,
  copyTextToClipboard,
  generateDeviceBoundKeyPair,
  getKeyAliasForOrg,
  getNativeDeviceDetails,
  MobileDeviceKeyMaterial,
  MobilePlatform,
  readNativeSimSignals,
  setNativeSecurityBridge,
  signedMobilePunch,
} from './deviceSecurityClient';

// Register native Android Keystore + SIM SubscriptionManager module cleanly
setNativeSecurityBridge(NativeModules?.MiniHrmsDeviceSecurity, PermissionsAndroid);

interface DeviceSecurityPanelProps {
  activeOrgId: string;
  apiBaseUrl: string;
  externalAuthToken?: string | null;
  onAuthenticated?: (loginData: any) => void;
  onOwnershipMismatch?: (reason: string | null) => void;
  onBoundReady?: (ctx: {
    authToken: string;
    device: any;
    keyMaterial: MobileDeviceKeyMaterial;
    executeSignedPunch: (args: {
      eventType: 'check_in' | 'check_out' | 'break_start' | 'break_end';
      latitude: number;
      longitude: number;
      accuracy: number;
      selfieBase64?: string;
    }) => Promise<any>;
  } | null) => void;
}

export const DeviceSecurityPanel: React.FC<DeviceSecurityPanelProps> = ({
  activeOrgId,
  apiBaseUrl,
  externalAuthToken,
  onAuthenticated,
  onOwnershipMismatch,
  onBoundReady,
}) => {
  const detectedPlatform: MobilePlatform = Platform.OS === 'ios' ? 'ios' : 'android';

  const [internalToken, setInternalToken] = useState<string | null>(null);
  const authToken = externalAuthToken !== undefined ? externalAuthToken : internalToken;

  const [loginEmail, setLoginEmail] = useState('nurse.deepa@prasadnetralaya.org');
  const [loginPassword, setLoginPassword] = useState('');
  const [channelPolicy, setChannelPolicy] = useState<any>(null);
  const [boundDevice, setBoundDevice] = useState<any>(null);
  const [keyMaterial, setKeyMaterial] = useState<MobileDeviceKeyMaterial | null>(null);
  const [ownerMismatchError, setOwnerMismatchError] = useState<string | null>(null);

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [isReregisterMode, setIsReregisterMode] = useState(false);
  const [otpChallengeId, setOtpChallengeId] = useState('');
  const [otpPreview, setOtpPreview] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [deviceModel, setDeviceModel] = useState(
    detectedPlatform === 'ios' ? 'iPhone' : 'Android Device'
  );
  const [osVersion, setOsVersion] = useState(detectedPlatform === 'ios' ? 'iOS 17' : 'Android 14');
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [simSummary, setSimSummary] = useState('Reading OS SIM signals...');
  const [simAvailability, setSimAvailability] = useState<
    'supported' | 'unavailable_os_restricted' | 'no_sim'
  >('unavailable_os_restricted');
  const [busy, setBusy] = useState(false);

  const fetcher = useCallback(
    async (path: string, init: RequestInit = {}) => {
      return fetch(`${apiBaseUrl}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          'X-Organisation-ID': activeOrgId,
          ...(init.headers || {}),
        },
      });
    },
    [apiBaseUrl, authToken, activeOrgId]
  );

  // Inspect native hardware metadata & SIM descriptors on mount / modal open
  const inspectHardwareAndSim = useCallback(async () => {
    try {
      const details = await getNativeDeviceDetails(detectedPlatform);
      setDeviceModel(details.model);
      setOsVersion(details.osVersion);
      setAppVersion(details.appVersion);

      const sim = await readNativeSimSignals();
      setSimAvailability(sim.simSignalAvailability);
      if (sim.simSignalAvailability === 'supported') {
        const label = sim.carrierDescriptors
          .map(
            (d, idx) =>
              `Slot ${(d.slotIndex ?? idx) + 1}: ${d.carrierName || 'Carrier'}${d.isEsim ? ' (eSIM)' : ''}${d.isDataActive ? ' [Data]' : ''}`
          )
          .join(' • ');
        setSimSummary(label || 'SIM present');
      } else if (sim.simSignalAvailability === 'no_sim') {
        setSimSummary('No active SIM detected');
      } else {
        setSimSummary('OS restricted (Phone permission not granted or unavailable)');
      }
    } catch {
      setSimSummary('Unavailable on current runtime');
    }
  }, [detectedPlatform]);

  useEffect(() => {
    void inspectHardwareAndSim();
  }, [inspectHardwareAndSim]);

  const syncDeviceState = useCallback(async () => {
    if (!authToken || !activeOrgId) return;
    try {
      const details = await getNativeDeviceDetails(detectedPlatform);
      const [ownershipRes, polRes, devsRes] = await Promise.all([
        fetcher(
          `/api/v1/device-security/ownership?installationId=${encodeURIComponent(details.installationId)}`
        ),
        fetcher('/api/v1/device-security/policy'),
        fetcher('/api/v1/device-security/devices?mineOnly=true'),
      ]);

      if (polRes.ok) setChannelPolicy(await polRes.json());

      if (ownershipRes.ok) {
        const ownJson = await ownershipRes.json();
        if (ownJson?.ownedByOtherAccount) {
          const msg =
            ownJson.error ||
            'Account does not match with the registered device owner. Attendance module is disabled on this phone.';
          setOwnerMismatchError(msg);
          setBoundDevice(null);
          setKeyMaterial(null);
          onOwnershipMismatch?.(msg);
          return;
        }
      }

      setOwnerMismatchError(null);
      onOwnershipMismatch?.(null);

      if (devsRes.ok) {
        const list = await devsRes.json();
        const activeOrPending =
          (list || []).find(
            (d: any) => d.registrationStatus !== 'revoked' && d.installationId === details.installationId
          ) ||
          (list || []).find((d: any) => d.registrationStatus !== 'revoked') ||
          list?.[0] ||
          null;
        setBoundDevice(activeOrPending);

        // If device is already registered on backend & native Keystore exists, reload key handle cleanly
        if (activeOrPending && NativeModules?.MiniHrmsDeviceSecurity && !keyMaterial) {
          try {
            const alias = getKeyAliasForOrg(activeOrgId);
            const existingKey = await generateDeviceBoundKeyPair(
              detectedPlatform,
              activeOrPending.installationId,
              { keyAlias: alias, forceRotate: false }
            );
            setKeyMaterial(existingKey);
          } catch {
            // Key not yet generated locally; employee can register/re-register
          }
        }

        // Run live SIM continuity verification if device is active
        if (activeOrPending && activeOrPending.registrationStatus === 'active') {
          const checkRes = await checkNativeSimIntegrityWithServer({
            fetcher,
            deviceId: activeOrPending.id,
          }).catch(() => null);
          if (checkRes?.device) {
            setBoundDevice(checkRes.device);
          }
        }
      }
    } catch {
      // ignore transient network error
    }
  }, [authToken, activeOrgId, fetcher, detectedPlatform, keyMaterial, onOwnershipMismatch]);

  useEffect(() => {
    void syncDeviceState();
  }, [syncDeviceState]);

  useEffect(() => {
    if (authToken && boundDevice && keyMaterial && !ownerMismatchError) {
      onBoundReady?.({
        authToken,
        device: boundDevice,
        keyMaterial,
        executeSignedPunch: ({ eventType, latitude, longitude, accuracy, selfieBase64 }) =>
          signedMobilePunch({
            fetcher,
            deviceId: boundDevice.id,
            installationId: boundDevice.installationId || keyMaterial.installationId,
            privateKey: keyMaterial,
            eventType,
            latitude,
            longitude,
            accuracy,
            selfieBase64,
          }),
      });
    } else {
      onBoundReady?.(null);
    }
  }, [authToken, boundDevice, keyMaterial, ownerMismatchError, fetcher, onBoundReady]);

  const handleLogin = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Authentication failed');
      setInternalToken(data.token);
      onAuthenticated?.(data);
    } catch (err: any) {
      Alert.alert('Login Failed', err?.message || 'Unable to authenticate');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (reregister: boolean) => {
    if (ownerMismatchError) {
      Alert.alert('Device Owner Mismatch', ownerMismatchError);
      return;
    }
    setIsReregisterMode(reregister);
    setBusy(true);
    try {
      await inspectHardwareAndSim();
      const details = await getNativeDeviceDetails(detectedPlatform);
      // Try admin one-time OTP generation if caller is Admin/SuperAdmin; otherwise prompt for Admin-issued 6-digit OTP
      const res = await fetcher('/api/v1/device-security/otp/request', {
        method: 'POST',
        body: JSON.stringify({ installationId: details.installationId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        throw new Error(data.error || 'Device is owned by another account');
      }
      if (res.ok && data.challengeId) {
        setOtpChallengeId(data.challengeId);
        const code = data.oneTimeOtpCode || data.devOtpCode || '';
        setOtpPreview(code);
        setOtpCode(code);
        if (code) {
          void copyTextToClipboard(code, 'Admin One-Time OTP');
        }
      } else {
        setOtpChallengeId('');
        setOtpPreview('');
        setOtpCode('');
      }
      setShowRegisterModal(true);
    } catch (err: any) {
      Alert.alert('Verification Error', err?.message || 'Could not initialize verification');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteRegistration = async () => {
    setBusy(true);
    try {
      const details = await getNativeDeviceDetails(detectedPlatform);
      const alias = getKeyAliasForOrg(activeOrgId);
      const keys = await generateDeviceBoundKeyPair(
        detectedPlatform,
        boundDevice?.installationId || details.installationId,
        { keyAlias: alias, forceRotate: isReregisterMode }
      );
      const nonce = `att-${Date.now()}`;
      const attestation = await collectNativeAttestationPayload({
        platform: detectedPlatform,
        keyAlias: keys.keyAlias || alias,
        keyId: keys.installationId,
        nonce,
      });
      const simSignals = await readNativeSimSignals();

      const endpoint =
        isReregisterMode && boundDevice
          ? `/api/v1/device-security/devices/${boundDevice.id}/reregister`
          : '/api/v1/device-security/devices/register';

      const res = await fetcher(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          installationId: keys.installationId,
          platform: detectedPlatform,
          deviceModel: deviceModel.trim() || details.model,
          osVersion: details.osVersion,
          appVersion: details.appVersion,
          publicKey: keys.publicKeyJwk,
          keyStorageMechanism: keys.keyStorageMechanism,
          otpChallengeId,
          otpCode,
          attestation,
          simSignalAvailability: simSignals.simSignalAvailability,
          carrierDescriptors: simSignals.carrierDescriptors,
          reason: isReregisterMode ? 'Employee re-registered after SIM/device alert' : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Device registration failed');
      setKeyMaterial(keys);
      setBoundDevice(data.device || data);
      setShowRegisterModal(false);
      Alert.alert(
        isReregisterMode ? 'Re-registration Submitted' : 'Device Registered',
        `SIM Status: ${(data.device || data).simStatus}\nKey Storage: ${keys.keyStorageMechanism}${keys.isHardwareBacked ? ' (Hardware TEE)' : ''}`
      );
    } catch (err: any) {
      Alert.alert('Verification Error', err?.message || 'Could not complete device binding');
    } finally {
      setBusy(false);
    }
  };

  const handleManualSimCheck = async () => {
    if (!boundDevice) return;
    setBusy(true);
    try {
      await inspectHardwareAndSim();
      const res = await checkNativeSimIntegrityWithServer({
        fetcher,
        deviceId: boundDevice.id,
      });
      if (res?.device) {
        setBoundDevice(res.device);
        Alert.alert('SIM Integrity Verified', `Current SIM Status: ${res.device.simStatus}`);
      }
    } catch (err: any) {
      Alert.alert('SIM Check Error', err?.message || 'Unable to verify SIM continuity');
    } finally {
      setBusy(false);
    }
  };

  const handleReportLost = async () => {
    if (!boundDevice) return;
    setBusy(true);
    try {
      const res = await fetcher(`/api/v1/device-security/devices/${boundDevice.id}/report-lost`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Employee reported lost phone/SIM from mobile app' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to report lost');
      setBoundDevice(data.device);
      Alert.alert('Lost Device Revoked', 'Attendance credentials invalidated immediately.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to report lost device');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
          <MaterialCommunityIcons name="shield-lock" size={16} color="#4F46E5" />
          <Text style={styles.title}>DEVICE & SIM SECURITY</Text>
        </View>
        <View
          style={[
            styles.badge,
            ownerMismatchError
              ? { backgroundColor: '#FFE4E6' }
              : boundDevice?.simStatus === 'Verified'
              ? styles.badgeGreen
              : styles.badgeAmber,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              ownerMismatchError
                ? { color: '#BE123C' }
                : boundDevice?.simStatus === 'Verified'
                ? styles.badgeGreenText
                : styles.badgeAmberText,
            ]}
          >
            {ownerMismatchError
              ? 'Owner Mismatch'
              : boundDevice
              ? boundDevice.simStatus
              : 'Unregistered'}
          </Text>
        </View>
      </View>

      {!authToken ? (
        <View style={styles.formBox}>
          <Text style={styles.helperText}>
            Sign in with your hospital account to bind this {detectedPlatform.toUpperCase()} handset, verify your mobile via OTP, and enable hardware-signed attendance.
          </Text>
          <TextInput
            value={loginEmail}
            onChangeText={setLoginEmail}
            placeholder="Staff Email"
            style={styles.input}
            autoCapitalize="none"
          />
          <TextInput
            value={loginPassword}
            onChangeText={setLoginPassword}
            placeholder="Password"
            secureTextEntry
            style={styles.input}
          />
          <NativeButton
            label="Authenticate Device Session"
            icon="shield-key"
            loading={busy}
            onPress={() => void handleLogin()}
          />
        </View>
      ) : (
        <View style={styles.statusBox}>
          {ownerMismatchError ? (
            <View
              style={{
                backgroundColor: '#FFF1F2',
                borderWidth: 1,
                borderColor: '#FDA4AF',
                borderRadius: 12,
                padding: 12,
                gap: 6,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '900', color: '#9F1239' }}>
                Account Does Not Match Registered Device Owner
              </Text>
              <Text style={{ fontSize: 12, color: '#881337', lineHeight: 17 }}>
                {ownerMismatchError}
              </Text>
              <Text style={{ fontSize: 11, color: '#9F1239', fontWeight: '700' }}>
                The original owner's device verification remains active &amp; protected. Sign in with the registered owner account to mark attendance.
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.metaText}>
                Channel Policy: {channelPolicy?.effectivePolicy || 'mobile_and_web'} (
                {channelPolicy?.source === 'individual_override' ? 'Individual Override' : 'Org Default'})
              </Text>
              <Text style={styles.helperText}>
                Hardware: {deviceModel} ({osVersion}) • SIM Signals: {simSummary}
              </Text>
              {boundDevice ? (
                <Text style={styles.metaText}>
                  Bound Handset: {boundDevice.deviceModel} · Key v{boundDevice.keyVersion} ({boundDevice.keyStorageMechanism})
                </Text>
              ) : (
                <Text style={styles.metaText}>No verified mobile handset bound for this organisation.</Text>
              )}

              <View style={styles.btnRow}>
                {!boundDevice || boundDevice.registrationStatus === 'revoked' ? (
                  <NativeButton
                    label="Register & Verify Device (OTP)"
                    icon="cellphone-key"
                    loading={busy}
                    onPress={() => void handleRequestOtp(false)}
                  />
                ) : (
                  <>
                    <NativeButton
                      label="Verify SIM Now"
                      icon="sim"
                      variant="secondary"
                      compact
                      disabled={busy}
                      onPress={() => void handleManualSimCheck()}
                    />
                    {boundDevice.simStatus !== 'Verified' && (
                      <NativeButton
                        label="Re-register"
                        icon="refresh"
                        variant="primary"
                        compact
                        disabled={busy}
                        onPress={() => void handleRequestOtp(true)}
                      />
                    )}
                    <NativeButton
                      label="Report Lost"
                      icon="cellphone-off"
                      variant="danger"
                      compact
                      disabled={busy}
                      onPress={() => void handleReportLost()}
                    />
                  </>
                )}
              </View>
            </>
          )}
        </View>
      )}

      <Modal visible={showRegisterModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {isReregisterMode ? 'Device & SIM Re-registration' : 'Bind Mobile Attendance Device'}
            </Text>
            <Text style={styles.helperText}>
              Hardware Key: Android Keystore ECDSA P-256 • SIM State: {simAvailability}
            </Text>
            <Text style={styles.helperText}>Detected Carrier/SIM: {simSummary}</Text>
            {otpPreview ? (
              <View style={{ backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#6EE7B7', borderRadius: 12, padding: 10, marginBottom: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#065F46' }}>
                  Admin One-Time OTP Auto-Filled &amp; Copied: {otpPreview}
                </Text>
                <View style={{ marginTop: 6, alignSelf: 'flex-start' }}>
                  <NativeButton
                    label="Copy OTP"
                    icon="content-copy"
                    variant="secondary"
                    compact
                    onPress={() => {
                      void copyTextToClipboard(otpPreview, 'Admin One-Time OTP');
                      Alert.alert('Copied', `One-Time OTP ${otpPreview} copied to clipboard.`);
                    }}
                  />
                </View>
              </View>
            ) : (
              <Text style={styles.helperText}>
                Ask your Organisation Admin or Super Admin for a 6-digit One-Time OTP (Mobile: Side Menu → Staff Directory → Generate OTP, or Web: Settings → Users).
              </Text>
            )}
            <TextInput
              value={otpCode}
              onChangeText={setOtpCode}
              placeholder="Enter 6-digit Admin One-Time OTP"
              keyboardType="number-pad"
              style={styles.input}
            />
            <TextInput
              value={deviceModel}
              onChangeText={setDeviceModel}
              placeholder="Device Model"
              style={styles.input}
            />
            <View style={styles.btnRow}>
              <NativeButton
                label="Cancel"
                variant="secondary"
                compact
                onPress={() => setShowRegisterModal(false)}
              />
              <NativeButton
                label={busy ? 'Verifying...' : 'Verify & Bind Key'}
                icon="check-decagram"
                loading={busy}
                compact
                onPress={() => void handleCompleteRegistration()}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.6,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeGreen: { backgroundColor: '#DCFCE7' },
  badgeAmber: { backgroundColor: '#FEF3C7' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeGreenText: { color: '#15803D' },
  badgeAmberText: { color: '#B45309' },
  formBox: { gap: 8 },
  statusBox: { gap: 8 },
  helperText: { fontSize: 12, color: '#64748B', marginBottom: 4 },
  metaText: { fontSize: 12, color: '#1E293B', fontWeight: '600' },
  otpHint: { fontSize: 12, color: '#4338CA', fontWeight: '700', marginBottom: 6 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 8,
  },
  btnRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  primaryBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  secondaryBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  secondaryBtnText: { color: '#334155', fontWeight: '700', fontSize: 12 },
  dangerBtn: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  dangerBtnText: { color: '#B91C1C', fontWeight: '700', fontSize: 12 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
});
