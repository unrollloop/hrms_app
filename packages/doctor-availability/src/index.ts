import {
  DoctorAvailabilityStatusCode,
  DoctorStatusDelegation,
} from '@minihrms/types';

export interface DoctorStatusUpdateEvaluation {
  allowed: boolean;
  isDelegated: boolean;
  reason?: string;
}

/**
 * Validates whether an actor has permission to update a doctor's clinical availability status.
 * Doctors can update themselves; designated staff can update if they hold an active unexpired delegation grant.
 */
export function canUpdateDoctorStatus(
  targetDoctorMembershipId: string,
  actorMembershipId: string,
  requestedStatus: DoctorAvailabilityStatusCode,
  activeDelegations: DoctorStatusDelegation[],
  actorRoles: string[] = [],
  currentTime: string | number = Date.now()
): DoctorStatusUpdateEvaluation {
  // 1. Doctor updating their own status
  if (targetDoctorMembershipId === actorMembershipId) {
    return {
      allowed: true,
      isDelegated: false,
    };
  }

  // 2. Organisation Admin or Director administrative override
  if (actorRoles.includes('Organisation Admin') || actorRoles.includes('Director')) {
    return {
      allowed: true,
      isDelegated: false,
      reason: 'Administrative override by authorized hospital leadership',
    };
  }

  // 3. Check for valid active delegation grant
  const nowMs = typeof currentTime === 'number' ? currentTime : new Date(currentTime).getTime();

  const validGrant = activeDelegations.find(delegation => {
    if (delegation.doctorMembershipId !== targetDoctorMembershipId) return false;
    if (delegation.delegateMembershipId !== actorMembershipId) return false;
    if (delegation.isRevoked) return false;

    const startMs = new Date(delegation.startsAt).getTime();
    const expiryMs = new Date(delegation.expiresAt).getTime();

    if (!Number.isFinite(startMs) || !Number.isFinite(expiryMs) || nowMs < startMs || nowMs > expiryMs) return false;
    return delegation.allowedStatuses.includes(requestedStatus);
  });

  if (validGrant) {
    return {
      allowed: true,
      isDelegated: true,
    };
  }

  return {
    allowed: false,
    isDelegated: false,
    reason: `Access Denied: You do not hold an active delegation grant to set status '${requestedStatus}' for this doctor.`,
  };
}
