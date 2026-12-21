import React, { useState, useCallback, useEffect } from 'react';
import { modernAlert } from './ModernAlertModal';
import {
  ActivityIndicator,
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
  generateDeviceBoundKeyPair,
  getKeyAliasForOrg,
  getNativeDeviceDetails,
  MobileDeviceKeyMaterial,
  MobilePlatform,
  readNativeSimSignals,
  safeParseJson,
  setNativeSecurityBridge,
  signedMobilePunch,
} from './deviceSecurityClient';

// Register native Android Keystore + SIM SubscriptionManager module cleanly
setNativeSecurityBridge(NativeModules?.MiniHrmsDeviceSecurity, PermissionsAndroid);

interface DeviceSecurityPanelProps {
  activeOrgId: string;
  apiBaseUrl: string;
  externalAuthToken?: string | null;
  refreshTrigger?: number;
  alwaysShow?: boolean;
  onAuthenticated?: (loginData: any) => void;
  onOwnershipMismatch?: (reason: string | null) => void;
  onSecurityStatusChange?: (info: {
    boundDevice: any;
    simVerified: boolean;
    ownerMismatchError: string | null;
  }) => void;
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
      centreId?: string;
    }) => Promise<any>;
  } | null) => void;
}

export const DeviceSecurityPanel: React.FC<DeviceSecurityPanelProps> = ({
  activeOrgId,
  apiBaseUrl,
  externalAuthToken,
  refreshTrigger = 0,
  alwaysShow = false,
  onAuthenticated,
  onOwnershipMismatch,
  onSecurityStatusChange,
  onBoundReady,
}) => {
  const detectedPlatform: MobilePlatform = Platform.OS === 'ios' ? 'ios' : 'android';

  const [internalToken, setInternalToken] = useState<string | null>(null);
  const authToken = externalAuthToken !== undefined ? externalAuthToken : internalToken;

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [channelPolicy, setChannelPolicy] = useState<any>(null);
  const [boundDevice, setBoundDevice] = useState<any>(null);
  const [otherActiveDevices, setOtherActiveDevices] = useState<any[]>([]);
  const [keyMaterial, setKeyMaterial] = useState<MobileDeviceKeyMaterial | null>(null);
  const [localKeyMismatch, setLocalKeyMismatch] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [ownerMismatchError, setOwnerMismatchError] = useState<string | null>(null);

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [isReregisterMode, setIsReregisterMode] = useState(false);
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
    setSyncing(true);
    try {
      const details = await getNativeDeviceDetails(detectedPlatform);
      const [ownershipRes, polRes, devsRes] = await Promise.all([
        fetcher(
          `/api/v1/device-security/ownership?installationId=${encodeURIComponent(details.installationId)}`
        ),
        fetcher('/api/v1/device-security/policy'),
        fetcher('/api/v1/device-security/devices?mineOnly=true'),
      ]);

      if (polRes.ok) setChannelPolicy(await safeParseJson(polRes));

      if (ownershipRes.ok) {
        const ownJson = await safeParseJson<any>(ownershipRes);
        if (ownJson?.ownedByOtherAccount) {
          const msg =
            ownJson.error ||
            'Account does not match with the registered device owner. Attendance module is disabled on this phone.';
          setOwnerMismatchError(msg);
          setBoundDevice(null);
          setKeyMaterial(null);
          onOwnershipMismatch?.(msg);
          // Still populate employee's other active handsets so they can report an older lost phone if needed
          if (devsRes.ok) {
            const list = await safeParseJson<any[]>(devsRes);
            setOtherActiveDevices(
              (Array.isArray(list) ? list : []).filter(
                (d: any) => d.installationId !== details.installationId && d.registrationStatus !== 'revoked'
              )
            );
          }
          return;
        }
      }

      setOwnerMismatchError(null);
      onOwnershipMismatch?.(null);

      if (devsRes.ok) {
        const list = await safeParseJson<any[]>(devsRes);
        const safeList = Array.isArray(list) ? list : [];
        const forThisHandset = safeList.filter(
          (d: any) => d.installationId === details.installationId
        );
        setOtherActiveDevices(
          safeList.filter(
            (d: any) => d.installationId !== details.installationId && d.registrationStatus !== 'revoked'
          )
        );
        const activeOrPending =
          forThisHandset.find((d: any) => d.registrationStatus !== 'revoked') ||
          forThisHandset[0] ||
          null;
        setBoundDevice(activeOrPending);

        if (!activeOrPending || activeOrPending.registrationStatus === 'revoked') {
          setKeyMaterial(null);
          setLocalKeyMismatch(false);
        } else if (NativeModules?.MiniHrmsDeviceSecurity) {
          try {
            const alias = getKeyAliasForOrg(activeOrgId);
            const existingKey = await generateDeviceBoundKeyPair(
              detectedPlatform,
              details.installationId,
              { keyAlias: alias, forceRotate: false }
            );
            const serverKey = activeOrPending.publicKeyPemOrJwk;
            if (serverKey && existingKey?.publicKeyJwk && serverKey !== existingKey.publicKeyJwk) {
              setLocalKeyMismatch(true);
              setKeyMaterial(null);
            } else {
              setLocalKeyMismatch(false);
              setKeyMaterial(existingKey);
            }
          } catch {
            // Key not yet generated locally; employee can register/re-register
          }
        }

        // Run live SIM continuity verification if device is active on this handset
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
    } finally {
      setSyncing(false);
    }
  }, [authToken, activeOrgId, fetcher, detectedPlatform, onOwnershipMismatch]);

  useEffect(() => {
    void syncDeviceState();
  }, [syncDeviceState, refreshTrigger]);

  const isDeviceVerified = Boolean(
    boundDevice &&
      boundDevice.registrationStatus === 'active' &&
      boundDevice.simStatus === 'Verified' &&
      !localKeyMismatch
  );

  useEffect(() => {
    onSecurityStatusChange?.({
      boundDevice,
      simVerified: isDeviceVerified,
      ownerMismatchError,
    });
  }, [boundDevice, isDeviceVerified, ownerMismatchError, onSecurityStatusChange]);

  useEffect(() => {
    if (authToken && isDeviceVerified && keyMaterial && !ownerMismatchError) {
      onBoundReady?.({
        authToken,
        device: boundDevice,
        keyMaterial,
        executeSignedPunch: ({ eventType, latitude, longitude, accuracy, selfieBase64, centreId }) =>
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
            centreId,
          }),
      });
    } else {
      onBoundReady?.(null);
    }
  }, [authToken, isDeviceVerified, boundDevice, keyMaterial, ownerMismatchError, fetcher, onBoundReady]);

  const handleLogin = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      const data = await safeParseJson<any>(res);
      if (!res.ok) throw new Error(data.error || `Authentication failed (${res.status})`);
      setInternalToken(data.token);
      onAuthenticated?.(data);
    } catch (err: any) {
      modernAlert('Login Failed', err?.message || 'Unable to authenticate');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (reregister: boolean) => {
    if (ownerMismatchError) {
      modernAlert('Device Owner Mismatch', ownerMismatchError);
      return;
    }
    setIsReregisterMode(reregister);
    setBusy(true);
    try {
      await inspectHardwareAndSim();
      setShowRegisterModal(true);
    } catch (err: any) {
      modernAlert('Verification Error', err?.message || 'Could not inspect device hardware');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteRegistration = async () => {
    setBusy(true);
    try {
      const details = await getNativeDeviceDetails(detectedPlatform);
      const alias = getKeyAliasForOrg(activeOrgId);
      const shouldRotateKey =
        isReregisterMode || !boundDevice || boundDevice.registrationStatus === 'revoked';
      const keys = await generateDeviceBoundKeyPair(
        detectedPlatform,
        details.installationId,
        { keyAlias: alias, forceRotate: shouldRotateKey }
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
          attestation,
          simSignalAvailability: simSignals.simSignalAvailability,
          carrierDescriptors: simSignals.carrierDescriptors,
          reason: isReregisterMode ? 'Employee re-registered after SIM/device alert' : undefined,
        }),
      });
      const data = await safeParseJson<any>(res);
      if (!res.ok) throw new Error(data.error || `Device registration failed (${res.status})`);
      setKeyMaterial(keys);
      setLocalKeyMismatch(false);
      setBoundDevice(data.device || data);
      setShowRegisterModal(false);
      modernAlert(
        isReregisterMode ? 'Re-registration Submitted' : 'Device Registered',
        `SIM Status: ${(data.device || data).simStatus}\nKey Storage: ${keys.keyStorageMechanism}${keys.isHardwareBacked ? ' (Hardware TEE)' : ''}`
      );
    } catch (err: any) {
      modernAlert('Verification Error', err?.message || 'Could not complete device binding');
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
        modernAlert('SIM Integrity Verified', `Current SIM Status: ${res.device.simStatus}`);
      }
    } catch (err: any) {
      modernAlert('SIM Check Error', err?.message || 'Unable to verify SIM continuity');
    } finally {
      setBusy(false);
    }
  };

  const handleReportOtherLost = (targetDev: any) => {
    if (!targetDev?.id) return;
    modernAlert(
      'Report Lost Device & Revoke',
      `Permanently revoke ${targetDev.deviceModel || 'this handset'} (${targetDev.platform?.toUpperCase() || 'MOBILE'})? Attendance credentials on that lost device will stop working immediately.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Report Lost & Revoke',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const res = await fetcher(`/api/v1/device-security/devices/${targetDev.id}/report-lost`, {
                method: 'POST',
                body: JSON.stringify({
                  reason: `Employee reported lost ${targetDev.deviceModel || 'phone'}/SIM from another handset`,
                }),
              });
              const data = await safeParseJson<any>(res);
              if (!res.ok) throw new Error(data.error || `Failed to report lost (${res.status})`);
              setOtherActiveDevices(prev => prev.filter(d => d.id !== targetDev.id));
              modernAlert('Lost Device Revoked', `${targetDev.deviceModel || 'Handset'} has been revoked.`);
            } catch (err: any) {
              modernAlert('Error', err?.message || 'Failed to report lost device');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  // Once the current handset is registered and verified, hide on Check-In & GPS (but always show on Device & Security tab)
  if (!alwaysShow && authToken && isDeviceVerified && !ownerMismatchError) {
    return null;
  }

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
              : syncing && !boundDevice
              ? 'Checking...'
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
          {syncing && !boundDevice && !ownerMismatchError ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
              <ActivityIndicator size="small" color="#4F46E5" />
              <Text style={styles.helperText}>Checking device &amp; SIM security status...</Text>
            </View>
          ) : ownerMismatchError ? (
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
              {boundDevice?.registrationStatus === 'revoked' ? (
                <Text style={[styles.metaText, { color: '#B45309' }]}>
                  Registration {boundDevice.simStatus}: {boundDevice.revocationReason || 'Revoked or reset by administrator. Tap Register & Verify Device to bind this handset again.'}
                </Text>
              ) : localKeyMismatch && boundDevice ? (
                <Text style={[styles.metaText, { color: '#B45309' }]}>
                  Device Key Mismatch: Local Android Keystore key does not match server registration (e.g. app reinstalled). Tap Re-register &amp; Verify Device to sync this handset.
                </Text>
              ) : boundDevice && !isDeviceVerified ? (
                <Text style={[styles.metaText, { color: '#B45309' }]}>
                  Verification Required ({boundDevice.simStatus}): SIM or device integrity changed. Register &amp; Verify Device again before marking attendance.
                </Text>
              ) : boundDevice ? (
                <Text style={styles.metaText}>
                  Bound Handset: {boundDevice.deviceModel} · Key v{boundDevice.keyVersion} ({boundDevice.keyStorageMechanism})
                </Text>
              ) : (
                <Text style={styles.metaText}>No verified mobile handset bound for this organisation.</Text>
              )}

              <View style={styles.btnRow}>
                {!boundDevice || boundDevice.registrationStatus === 'revoked' ? (
                  <NativeButton
                    label="Register & Verify Device"
                    icon="cellphone-key"
                    loading={busy}
                    onPress={() => void handleRequestOtp(false)}
                  />
                ) : (
                  <>
                    {boundDevice.simStatus !== 'Re-registration Pending' && boundDevice.registrationStatus !== 'suspended' && (
                      <NativeButton
                        label="Register & Verify Device"
                        icon="cellphone-key"
                        variant="primary"
                        compact
                        disabled={busy}
                        onPress={() => void handleRequestOtp(true)}
                      />
                    )}
                    <NativeButton
                      label="Verify SIM Now"
                      icon="sim"
                      variant="secondary"
                      compact
                      disabled={busy}
                      onPress={() => void handleManualSimCheck()}
                    />
                  </>
                )}
              </View>
            </>
          )}

          {otherActiveDevices.length > 0 && (
            <View
              style={{
                marginTop: 10,
                paddingTop: 10,
                borderTopWidth: 1,
                borderTopColor: '#E2E8F0',
                gap: 6,
              }}
            >
              <Text style={[styles.metaText, { color: '#475569' }]}>
                Other Registered Handsets on Your Account
              </Text>
              {otherActiveDevices.map(other => (
                <View
                  key={other.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    backgroundColor: '#F8FAFC',
                    borderRadius: 12,
                    padding: 10,
                    borderWidth: 1,
                    borderColor: '#E2E8F0',
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                      {other.deviceModel} ({String(other.platform || 'mobile').toUpperCase()})
                    </Text>
                    <Text style={{ fontSize: 11, color: '#64748B' }}>
                      Status: {other.simStatus} • Key v{other.keyVersion || 1}
                    </Text>
                  </View>
                  <NativeButton
                    label="Report Lost"
                    icon="cellphone-off"
                    variant="danger"
                    compact
                    disabled={busy}
                    onPress={() => handleReportOtherLost(other)}
                  />
                </View>
              ))}
            </View>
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
