export interface JwtPayload {
  userId: string;
  personId: string;
  email: string;
  isPlatformSuperadmin: boolean;
  activeOrganisationId?: string;
  activeMembershipId?: string;
  roles?: string[];
  exp: number; // Unix epoch seconds
  iat: number;
  iatMs?: number;
}

export function isNonProductionRuntime(envObj?: Record<string, any> | null): boolean {
  const explicitEnv = String(envObj?.ENVIRONMENT || '').trim().toLowerCase();
  if (explicitEnv === 'production') return false;
  if (explicitEnv === 'development' || explicitEnv === 'test') return true;
  if (typeof process !== 'undefined') {
    const pEnv = String(process.env?.ENVIRONMENT || '').trim().toLowerCase();
    if (pEnv === 'production') return false;
    if (
      process.env?.VITEST === 'true' ||
      process.env?.NODE_ENV === 'test' ||
      pEnv === 'development'
    ) {
      return true;
    }
  }
  return false;
}

let ephemeralDevJwtSecret: string | null = null;

function getEphemeralDevJwtSecret(): string {
  if (!ephemeralDevJwtSecret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    ephemeralDevJwtSecret = Array.from(bytes)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return ephemeralDevJwtSecret;
}

/**
 * Resolves the JWT HMAC secret, failing closed in production when unset.
 */
export function resolveJwtSecret(
  explicitSecret?: string,
  envObj?: Record<string, any> | null
): string {
  const candidate =
    explicitSecret ||
    envObj?.JWT_SECRET ||
    (typeof process !== 'undefined' ? process.env?.JWT_SECRET : undefined);

  if (candidate && String(candidate).trim().length >= 32) {
    return String(candidate).trim();
  }
  if (isNonProductionRuntime(envObj)) {
    return candidate ? String(candidate) : getEphemeralDevJwtSecret();
  }
  throw new Error('JWT_SECRET environment secret must be configured (>= 32 characters) in production');
}

export function constantTimeEqual(a: string | Uint8Array, b: string | Uint8Array): boolean {
  const enc = new TextEncoder();
  const bufA = typeof a === 'string' ? enc.encode(a) : a;
  const bufB = typeof b === 'string' ? enc.encode(b) : b;
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < bufA.length ? bufA[i] : 0;
    const byteB = i < bufB.length ? bufB[i] : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

/**
 * Generates a cryptographically random temporary password using WebCrypto CSPRNG.
 */
export function generateSecureTemporaryPassword(length: number = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%*';
  const all = upper + lower + digits + symbols;
  const effectiveLen = Math.max(12, length);
  const rand = crypto.getRandomValues(new Uint32Array(effectiveLen));
  const chars: string[] = [
    upper[rand[0] % upper.length],
    lower[rand[1] % lower.length],
    digits[rand[2] % digits.length],
    symbols[rand[3] % symbols.length],
  ];
  for (let i = 4; i < effectiveLen; i++) {
    chars.push(all[rand[i] % all.length]);
  }
  const shuffleRand = crypto.getRandomValues(new Uint32Array(chars.length));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleRand[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

function base64UrlEncode(str: string): string {
  return btoa(str)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return atob(base64);
}

/**
 * Signs a JWT token with HMAC-SHA256 using standard WebCrypto APIs
 */
export async function signJwt(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  secret?: string,
  expiresInSeconds: number = 86400 * 7 // 7 days
): Promise<string> {
  const signingSecret = resolveJwtSecret(secret);
  const nowMs = Date.now();
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + expiresInSeconds;

  const header = { alg: 'HS256', typ: 'JWT' };
  const fullPayload: JwtPayload = { ...payload, iat, iatMs: nowMs, exp };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const dataToSign = `${encodedHeader}.${encodedPayload}`;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(signingSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(dataToSign));
  const signatureBytes = new Uint8Array(signature);
  let binaryStr = '';
  for (let i = 0; i < signatureBytes.length; i++) {
    binaryStr += String.fromCharCode(signatureBytes[i]);
  }
  const encodedSignature = base64UrlEncode(binaryStr);

  return `${dataToSign}.${encodedSignature}`;
}

/**
 * Verifies a JWT token signature and expiration
 */
export async function verifyJwt(
  token: string,
  secret?: string
): Promise<JwtPayload | null> {
  try {
    const verificationSecret = resolveJwtSecret(secret);
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const dataToVerify = `${encodedHeader}.${encodedPayload}`;

    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(verificationSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const binarySignature = base64UrlDecode(encodedSignature);
    const signatureBytes = new Uint8Array(binarySignature.length);
    for (let i = 0; i < binarySignature.length; i++) {
      signatureBytes[i] = binarySignature.charCodeAt(i);
    }

    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      signatureBytes,
      enc.encode(dataToVerify)
    );

    if (!isValid) return null;

    const header = JSON.parse(base64UrlDecode(encodedHeader));
    if (header?.alg !== 'HS256' || (header?.typ && header.typ !== 'JWT')) {
      return null;
    }

    const payload: JwtPayload = JSON.parse(base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= now) {
      return null; // Missing or expired exp
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Salted SHA-256 (legacy) and PBKDF2 (modern) password hashing for Edge/D1 environments
 */
export async function hashPasswordPbkdf2(
  password: string,
  saltHex?: string,
  iterations: number = 100000
): Promise<string> {
  const enc = new TextEncoder();
  const salt = saltHex
    ? new Uint8Array(saltHex.match(/.{1,2}/g)!.map(byte => parseInt(byte, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const derivedHex = Array.from(new Uint8Array(derivedBits))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  const saltHexStr = Array.from(salt)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  return `pbkdf2:${iterations}:${saltHexStr}:${derivedHex}`;
}

export async function hashPassword(password: string, salt: string = 'minihrms-salt'): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(salt + password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPassword(
  provided: string,
  storedHash: string,
  salt: string = 'minihrms-salt'
): Promise<boolean> {
  if (storedHash && storedHash.startsWith('pbkdf2:')) {
    const parts = storedHash.split(':');
    if (parts.length === 4) {
      const iterations = parseInt(parts[1], 10);
      const saltHex = parts[2];
      const expectedDerived = parts[3];
      const recomputed = await hashPasswordPbkdf2(provided, saltHex, iterations);
      return constantTimeEqual(recomputed.split(':')[3] || '', expectedDerived);
    }
  }
  const computed = await hashPassword(provided, salt);
  return constantTimeEqual(computed, storedHash || '');
}
