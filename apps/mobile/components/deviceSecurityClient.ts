export type MobilePlatform = 'android' | 'ios';

export interface MobileDeviceKeyMaterial {
  installationId: string;
  platform: MobilePlatform;
  keyStorageMechanism: 'android_keystore' | 'apple_secure_enclave' | 'apple_keychain';
  publicKeyJwk: string;
  privateKey?: CryptoKey;
  keyAlias?: string;
  isHardwareBacked?: boolean;
}

export interface MobileSimSlotInput {
  slotIndex?: number;
  carrierName?: string;
  mccMnc?: string;
  subscriptionToken?: string;
  isEsim?: boolean;
  isDataActive?: boolean;
}

export interface NativeDeviceMetadata {
  manufacturer?: string;
  model: string;
  osVersion: string;
  appVersion: string;
  packageName?: string;
  isEmulator?: boolean;
}

export interface NativeSecurityBridge {
  getOrCreateInstallationId(): Promise<string>;
  getDeviceMetadata(): Promise<NativeDeviceMetadata>;
  generateHardwareKeyPair(
    alias: string,
    forceRotate: boolean
  ): Promise<{
    alias: string;
    publicKeyJwk: string;
    keyStorageMechanism: 'android_keystore';
    isHardwareBacked: boolean;
  }>;
  signWithHardwareKey(alias: string, message: string): Promise<string>;
  getSimSubscriptionSignals(): Promise<{
    simSignalAvailability: 'supported' | 'unavailable_os_restricted' | 'no_sim';
    carrierDescriptors: MobileSimSlotInput[];
  }>;
  getAttestationPayload(keyAlias: string, nonce: string): Promise<any>;
  getRandomBytesHex?(byteCount: number): Promise<string>;
  saveStoredSession?(sessionJson: string): Promise<boolean>;
  getStoredSession?(): Promise<string | null>;
  clearStoredSession?(): Promise<boolean>;
  copyToClipboard?(text: string, label?: string): Promise<boolean>;
}

let nativeBridgeRef: NativeSecurityBridge | null = null;
let androidPermsRef: any = null;

export function setNativeSecurityBridge(
  bridge: NativeSecurityBridge | null | undefined,
  permissionsAndroid?: any
) {
  nativeBridgeRef = bridge || null;
  androidPermsRef = permissionsAndroid || null;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    if (hasB1) out += BASE64_CHARS[(triplet >> 6) & 0x3f];
    if (hasB2) out += BASE64_CHARS[triplet & 0x3f];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

function encodeUtf8Bytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const encoded = unescape(encodeURIComponent(input));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

let nonceSeqCounter = 0;

export async function generateRandomHex(byteCount: number = 8): Promise<string> {
  const webCrypto = (globalThis as any)?.crypto;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteCount);
    webCrypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  if (nativeBridgeRef?.getRandomBytesHex) {
    const hex = await nativeBridgeRef.getRandomBytesHex(byteCount).catch(() => null);
    if (hex && hex.length >= byteCount * 2) {
      return hex;
    }
  }
  throw new Error('Cryptographically secure random generator is unavailable on this device.');
}

export async function safeParseJson<T = any>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    return {} as T;
  }
}

export function createInstallationUuid(): string {
  const webCrypto = (globalThis as any)?.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    return `inst-${hex}`;
  }
  throw new Error('Cryptographic random generator is required for device installation ID');
}

export function getKeyAliasForOrg(orgId?: string): string {
  const safe = (orgId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `minihrms_att_key_${safe}`;
}

const OTA_APP_VERSION = '1.0.1-v17';

export async function getNativeDeviceDetails(platform: MobilePlatform): Promise<NativeDeviceMetadata & { installationId: string }> {
  if (nativeBridgeRef) {
    const [installationId, meta] = await Promise.all([
      nativeBridgeRef.getOrCreateInstallationId(),
      nativeBridgeRef.getDeviceMetadata(),
    ]);
    const rawVer = meta.appVersion && meta.appVersion !== '1.0.0' ? meta.appVersion : OTA_APP_VERSION;
    const normalizedVer = rawVer.includes('-v') ? rawVer : `${rawVer}-v17`;
    return {
      installationId,
      model: meta.model || (platform === 'android' ? 'Android Device' : 'iPhone'),
      osVersion: meta.osVersion || (platform === 'android' ? 'Android 14' : 'iOS 17'),
      appVersion: normalizedVer,
      manufacturer: meta.manufacturer,
      packageName: meta.packageName,
      isEmulator: meta.isEmulator,
    };
  }
  return {
    installationId: createInstallationUuid(),
    model: platform === 'ios' ? 'iPhone 15' : 'Android Device',
    osVersion: platform === 'ios' ? 'iOS 17.5' : 'Android 14',
    appVersion: OTA_APP_VERSION,
  };
}

export async function readNativeSimSignals(): Promise<{
  simSignalAvailability: 'supported' | 'unavailable_os_restricted' | 'no_sim';
  carrierDescriptors: MobileSimSlotInput[];
}> {
  if (!nativeBridgeRef) {
    return {
      simSignalAvailability: 'unavailable_os_restricted',
      carrierDescriptors: [],
    };
  }
  try {
    if (androidPermsRef?.PERMISSIONS?.READ_PHONE_STATE && androidPermsRef?.request) {
      await androidPermsRef
        .request(androidPermsRef.PERMISSIONS.READ_PHONE_STATE, {
          title: 'SIM Continuity Verification',
          message:
            'MiniHRMS checks non-restricted carrier/subscription state to detect SIM replacement on your attendance device.',
          buttonPositive: 'Allow',
          buttonNegative: 'Skip',
        })
        .catch(() => 'denied');
    }
    return await nativeBridgeRef.getSimSubscriptionSignals();
  } catch {
    return {
      simSignalAvailability: 'unavailable_os_restricted',
      carrierDescriptors: [],
    };
  }
}

/**
 * Generates or loads an ECDSA P-256 device-bound key pair (hardware AndroidKeyStore
 * when running in the native Android app, or WebCrypto subtle in Vitest/Web).
 */
export async function generateDeviceBoundKeyPair(
  platform: MobilePlatform,
  existingInstallationId?: string,
  options?: { keyAlias?: string; forceRotate?: boolean }
): Promise<MobileDeviceKeyMaterial> {
  if (nativeBridgeRef && platform === 'android') {
    const alias = options?.keyAlias || getKeyAliasForOrg();
    const [installationId, generated] = await Promise.all([
      existingInstallationId ? Promise.resolve(existingInstallationId) : nativeBridgeRef.getOrCreateInstallationId(),
      nativeBridgeRef.generateHardwareKeyPair(alias, Boolean(options?.forceRotate)),
    ]);
    return {
      installationId,
      platform,
      keyStorageMechanism: generated.keyStorageMechanism || 'android_keystore',
      publicKeyJwk: generated.publicKeyJwk,
      keyAlias: generated.alias,
      isHardwareBacked: generated.isHardwareBacked,
    };
  }

  if (platform === 'android' && typeof navigator !== 'undefined' && (navigator as any).product === 'ReactNative' && !nativeBridgeRef) {
    throw new Error('Hardware AndroidKeyStore security bridge is unavailable in this build.');
  }

  const webCrypto = (globalThis as any)?.crypto;
  if (typeof webCrypto === 'undefined' || !webCrypto.subtle) {
    throw new Error('Hardware Keystore bridge unavailable on this device runtime.');
  }

  const keyPair = await webCrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const publicJwk = await webCrypto.subtle.exportKey('jwk', keyPair.publicKey);
  return {
    installationId: existingInstallationId || createInstallationUuid(),
    platform,
    keyStorageMechanism: platform === 'android' ? 'android_keystore' : 'apple_secure_enclave',
    publicKeyJwk: JSON.stringify(publicJwk),
    privateKey: keyPair.privateKey,
  };
}

export async function signAttendancePayload(
  keyOrMaterial: CryptoKey | MobileDeviceKeyMaterial,
  message: string
): Promise<string> {
  if (
    keyOrMaterial &&
    typeof keyOrMaterial === 'object' &&
    'keyAlias' in keyOrMaterial &&
    keyOrMaterial.keyAlias &&
    nativeBridgeRef
  ) {
    return await nativeBridgeRef.signWithHardwareKey(keyOrMaterial.keyAlias, message);
  }
  const cryptoKey: CryptoKey | undefined =
    keyOrMaterial && typeof keyOrMaterial === 'object' && 'privateKey' in keyOrMaterial
      ? keyOrMaterial.privateKey
      : (keyOrMaterial as CryptoKey);
  const webCrypto = (globalThis as any)?.crypto;
  if (!cryptoKey || typeof webCrypto === 'undefined' || !webCrypto.subtle) {
    throw new Error('No signing key available for mobile attendance punch.');
  }
  const sig = await webCrypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    cryptoKey,
    encodeUtf8Bytes(message)
  );
  return bytesToBase64Url(new Uint8Array(sig));
}

export function collectPlatformSimSignals(params: {
  signalAvailability: 'supported' | 'unavailable_os_restricted' | 'no_sim';
  descriptors?: MobileSimSlotInput[];
}) {
  // Never attempt to read restricted IMEI/ICCID/IMSI; report OS signal restriction explicitly.
  if (params.signalAvailability !== 'supported') {
    return {
      simSignalAvailability: params.signalAvailability,
      carrierDescriptors: [],
    };
  }
  return {
    simSignalAvailability: 'supported' as const,
    carrierDescriptors: (params.descriptors || []).map((d, idx) => ({
      slotIndex: d.slotIndex ?? idx,
      carrierName: d.carrierName,
      mccMnc: d.mccMnc,
      subscriptionToken: d.subscriptionToken,
      isEsim: Boolean(d.isEsim),
      isDataActive: Boolean(d.isDataActive),
    })),
  };
}

export async function collectNativeAttestationPayload(params: {
  platform: MobilePlatform;
  keyAlias?: string;
  keyId: string;
  nonce: string;
}) {
  if (nativeBridgeRef && params.platform === 'android') {
    return await nativeBridgeRef.getAttestationPayload(
      params.keyAlias || getKeyAliasForOrg(),
      params.nonce
    );
  }
  throw new Error(
    `Native hardware integrity attestation bridge is unavailable on ${params.platform}. Install a signed native build to register this device.`
  );
}

export function buildPlatformAttestationPayload(params: {
  platform: MobilePlatform;
  keyId: string;
  nonce: string;
  useDeviceCheckFallback?: boolean;
}) {
  if (params.platform === 'android') {
    return {
      provider: 'google_play_integrity' as const,
      integrityToken: `play-int-${params.nonce}-${Date.now()}`,
      nonce: params.nonce,
      packageName: 'com.unrollloop.minihrms.staff',
      appRecognitionVerdict: 'PLAY_RECOGNIZED',
      deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'],
    };
  }
  if (params.useDeviceCheckFallback) {
    return {
      provider: 'apple_device_check' as const,
      deviceCheckToken: `dc-tok-${params.nonce}-${Date.now()}`,
      bundleId: 'com.unrollloop.minihrms.staff',
      nonce: params.nonce,
    };
  }
  return {
    provider: 'apple_app_attest' as const,
    attestationObject: `app-attest-obj-${params.nonce}-${Date.now()}`,
    keyId: params.keyId,
    bundleId: 'com.unrollloop.minihrms.staff',
    nonce: params.nonce,
  };
}

export async function checkNativeSimIntegrityWithServer(params: {
  fetcher: (path: string, init: RequestInit) => Promise<Response>;
  deviceId: string;
  attestation?: any;
}) {
  const simSignals = await readNativeSimSignals();
  const res = await params.fetcher(`/api/v1/device-security/devices/${params.deviceId}/sim-check`, {
    method: 'POST',
    body: JSON.stringify({
      simSignalAvailability: simSignals.simSignalAvailability,
      carrierDescriptors: simSignals.carrierDescriptors,
      attestation: params.attestation,
    }),
  });
  return res.json().catch(() => ({}));
}

export async function signedMobilePunch(params: {
  fetcher: (path: string, init: RequestInit) => Promise<Response>;
  deviceId: string;
  installationId?: string;
  privateKey: CryptoKey | MobileDeviceKeyMaterial;
  eventType: 'check_in' | 'check_out' | 'break_start' | 'break_end';
  latitude: number;
  longitude: number;
  accuracy: number;
  selfieBase64?: string;
  centreId?: string;
}) {
  const credRes = await params.fetcher('/api/v1/device-security/credentials/issue', {
    method: 'POST',
    body: JSON.stringify({ deviceId: params.deviceId }),
  });
  const credJson = await safeParseJson<any>(credRes);
  if (!credRes.ok) {
    throw new Error(credJson.error || `Could not obtain mobile attendance credential (${credRes.status})`);
  }

  const randHex = await generateRandomHex(8);
  const nonce = `nonce-${Date.now()}-${randHex}`;
  const timestamp = new Date().toISOString();
  const idempotencyKey = `idem-${params.deviceId}-${nonce}`;
  const signedMessage = `${nonce}:${timestamp}:${params.eventType}:${params.latitude}:${params.longitude}`;
  const deviceSignature = await signAttendancePayload(params.privateKey, signedMessage);

  const punchRes = await params.fetcher('/api/v1/attendance/punch', {
    method: 'POST',
    body: JSON.stringify({
      eventType: params.eventType,
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy: params.accuracy,
      clientTimestamp: timestamp,
      clientChannel: 'mobile_app',
      deviceId: params.deviceId,
      ...(params.centreId ? { centreId: params.centreId } : {}),
      ...(params.installationId ? { installationId: params.installationId } : {}),
      attendanceCredential: credJson.token,
      nonce,
      timestamp,
      idempotencyKey,
      deviceSignature,
      ...(params.selfieBase64 ? { selfieBase64: params.selfieBase64 } : {}),
    }),
  });
  const punchJson = await safeParseJson<any>(punchRes);
  if (!punchRes.ok) {
    throw new Error(punchJson.error || `Attendance punch rejected by server (${punchRes.status})`);
  }
  return punchJson;
}

const SESSION_FALLBACK_KEY = 'prasad_netralaya_mobile_session';

export async function saveMobileSession(session: any): Promise<void> {
  const raw = JSON.stringify(session);
  if (nativeBridgeRef?.saveStoredSession) {
    await nativeBridgeRef.saveStoredSession(raw);
    return;
  }
  // Never store bearer tokens in plaintext web localStorage
}

export async function loadMobileSession(): Promise<any | null> {
  if (nativeBridgeRef?.getStoredSession) {
    try {
      const raw = await nativeBridgeRef.getStoredSession();
      if (raw) return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
}

export async function clearMobileSession(): Promise<void> {
  if (nativeBridgeRef?.clearStoredSession) {
    await nativeBridgeRef.clearStoredSession().catch(() => {});
  }
  try {
    const ls = (globalThis as any)?.localStorage;
    if (ls) ls.removeItem(SESSION_FALLBACK_KEY);
  } catch {
    // Non-web native runtime
  }
}

export async function copyTextToClipboard(text: string, label: string = 'Prasad Netralaya OTP'): Promise<boolean> {
  if (!text) return false;
  if (nativeBridgeRef?.copyToClipboard) {
    try {
      const ok = await nativeBridgeRef.copyToClipboard(text, label);
      if (ok) return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const navClip = (globalThis as any)?.navigator?.clipboard;
    if (navClip?.writeText) {
      await navClip.writeText(text);
      return true;
    }
  } catch {
    // Clipboard unavailable
  }
  return false;
}

let cachedInstallationId: string | null = null;
let cachedAppPlatform: string = 'unknown';
let cachedAppVersion: string = OTA_APP_VERSION;

export function setDeviceContextMetadata(params: {
  installationId?: string | null;
  platform?: string;
  appVersion?: string;
}) {
  if (params.installationId) cachedInstallationId = String(params.installationId);
  if (params.platform) cachedAppPlatform = String(params.platform);
  if (params.appVersion) cachedAppVersion = String(params.appVersion);
}

export function buildDeviceContextHeaders(override?: {
  installationId?: string | null;
  platform?: string;
  appVersion?: string;
}): Record<string, string> {
  const headers: Record<string, string> = {};
  const installId = override?.installationId || cachedInstallationId;
  const platform = override?.platform || cachedAppPlatform;
  const appVersion = override?.appVersion || cachedAppVersion;
  if (installId) headers['X-Device-Install-Id'] = String(installId).slice(0, 128);
  if (platform && platform !== 'unknown') headers['X-App-Platform'] = String(platform).slice(0, 32);
  if (appVersion) headers['X-App-Version'] = String(appVersion).slice(0, 32);
  return headers;
}
