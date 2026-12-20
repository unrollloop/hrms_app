import { Geofence } from '@minihrms/types';

export interface LocationPoint {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: string | number; // ISO string or epoch ms
}

export interface GeofenceVerificationResult {
  isVerified: boolean;
  calculatedDistanceMeters: number;
  allowedDistanceMeters: number;
  isWithinRadius: boolean;
  isWithinTolerance: boolean;
  isAccuracyAcceptable: boolean;
  isFresh: boolean;
  status: 'verified' | 'rejected_outside' | 'rejected_accuracy' | 'rejected_stale';
  message: string;
  riskFlags: string[];
}

/**
 * Calculates Great-Circle distance between two coordinates in METRES
 * using the spherical Haversine formula (Earth Radius = 6,371,000 m).
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  // Validate coordinates
  if (
    lat1 < -90 || lat1 > 90 ||
    lat2 < -90 || lat2 > 90 ||
    lon1 < -180 || lon1 > 180 ||
    lon2 < -180 || lon2 > 180
  ) {
    throw new Error('Coordinates out of range: lat must be [-90, 90], lon must be [-180, 180]');
  }

  const R = 6371000; // Earth mean radius in meters
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance * 10) / 10; // Round to 1 decimal place (10 cm precision)
}

/**
 * Validates a client GPS coordinate against an operational hospital geofence.
 * Rejects stale readings, coarse accuracy, and outside perimeter locations.
 */
export function verifyGeofenceLocation(
  userLocation: LocationPoint,
  geofence: Geofence,
  options: {
    serverTimestamp?: string | number;
    maxAgeSeconds?: number;
  } = {}
): GeofenceVerificationResult {
  const maxAgeSeconds = options.maxAgeSeconds ?? 60;
  const serverTimeMs = options.serverTimestamp
    ? new Date(options.serverTimestamp).getTime()
    : Date.now();

  const clientTimeMs = new Date(userLocation.timestamp).getTime();
  const ageMs = Math.abs(serverTimeMs - clientTimeMs);
  const isFresh = ageMs <= maxAgeSeconds * 1000;

  const riskFlags: string[] = [];

  const toleranceMeters = Number.isFinite(Number(geofence.toleranceMeters)) ? Number(geofence.toleranceMeters) : 25;
  const maxAccuracyThreshold = Number.isFinite(Number(geofence.maxAccuracyThreshold)) ? Number(geofence.maxAccuracyThreshold) : 100;

  if (!isFresh) {
    riskFlags.push('STALE_TIMESTAMP');
    return {
      isVerified: false,
      calculatedDistanceMeters: -1,
      allowedDistanceMeters: geofence.radiusMeters + toleranceMeters,
      isWithinRadius: false,
      isWithinTolerance: false,
      isAccuracyAcceptable: false,
      isFresh: false,
      status: 'rejected_stale',
      message: `Location timestamp is stale (${Math.round(ageMs / 1000)}s old). Maximum allowed age is ${maxAgeSeconds}s.`,
      riskFlags,
    };
  }

  // Check GPS accuracy
  const isAccuracyAcceptable = userLocation.accuracy <= maxAccuracyThreshold;
  if (!isAccuracyAcceptable) {
    riskFlags.push('POOR_GPS_ACCURACY');
    return {
      isVerified: false,
      calculatedDistanceMeters: -1,
      allowedDistanceMeters: geofence.radiusMeters + toleranceMeters,
      isWithinRadius: false,
      isWithinTolerance: false,
      isAccuracyAcceptable: false,
      isFresh: true,
      status: 'rejected_accuracy',
      message: `GPS accuracy too poor (${Math.round(userLocation.accuracy)}m). Hospital policy requires accuracy <= ${maxAccuracyThreshold}m. Please step near a window.`,
      riskFlags,
    };
  }

  // Calculate distance
  const distance = calculateHaversineDistance(
    userLocation.latitude,
    userLocation.longitude,
    geofence.latitude,
    geofence.longitude
  );

  const isWithinRadius = distance <= geofence.radiusMeters;
  const isWithinTolerance = distance <= geofence.radiusMeters + toleranceMeters;
  const allowedTotal = geofence.radiusMeters + toleranceMeters;

  if (distance > geofence.radiusMeters && isWithinTolerance) {
    riskFlags.push('BOUNDARY_TOLERANCE_ACCEPTED');
  }

  if (isWithinTolerance) {
    return {
      isVerified: true,
      calculatedDistanceMeters: distance,
      allowedDistanceMeters: allowedTotal,
      isWithinRadius,
      isWithinTolerance: true,
      isAccuracyAcceptable: true,
      isFresh: true,
      status: 'verified',
      message: `Verified inside ${geofence.name} (Distance: ${distance}m, Perimeter: ${geofence.radiusMeters}m).`,
      riskFlags,
    };
  }

  riskFlags.push('OUTSIDE_GEOFENCE');
  return {
    isVerified: false,
    calculatedDistanceMeters: distance,
    allowedDistanceMeters: allowedTotal,
    isWithinRadius: false,
    isWithinTolerance: false,
    isAccuracyAcceptable: true,
    isFresh: true,
    status: 'rejected_outside',
    message: `Location is outside ${geofence.name}. Distance from centre is ${distance}m (Allowed: ${allowedTotal}m).`,
    riskFlags,
  };
}
