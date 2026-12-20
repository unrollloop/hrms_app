import { InMemoryMiniHrmsDb } from '@minihrms/database';
import type {
  ChatMessage,
  Conversation,
  ConversationMember,
  ConversationPermissions,
  GroupMembershipHistoryEntry,
  MessageAttachment,
  MessagingAccessGrant,
  MessagingAuditEvent,
  MessagingEntitlement,
  MessagingNotification,
  MessagingPolicy,
  UserMessagingPreferences,
} from '@minihrms/types';

export class MessagingError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code: string = 'MESSAGING_ERROR'
  ) {
    super(message);
    this.name = 'MessagingError';
  }
}

export interface RealtimeEvent {
  type:
    | 'message.created'
    | 'message.edited'
    | 'message.retracted'
    | 'message.reaction'
    | 'conversation.read'
    | 'conversation.updated'
    | 'typing.indicator'
    | 'presence.updated'
    | 'messaging.access_revoked'
    | 'notification.created';
  seq: number;
  organisationId?: string;
  conversationId?: string;
  userIds?: string[];
  payload: any;
  timestamp: string;
}

export interface RealtimeSubscriber {
  id: string;
  userId: string;
  organisationId?: string;
  send: (event: RealtimeEvent) => void;
  close: () => void;
}

const DEFAULT_ALLOWED_MIMES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
];

const DANGEROUS_EXTENSIONS = [
  '.exe',
  '.bat',
  '.cmd',
  '.msi',
  '.sh',
  '.ps1',
  '.vbs',
  '.js',
  '.scr',
  '.hta',
  '.com',
  '.pif',
  '.dll',
  '.jar',
  '.apk',
  '.html',
  '.htm',
  '.svg',
];

export class MessagingService {
  private subscribers = new Map<string, RealtimeSubscriber>();
  private rateTracker = new Map<string, number[]>();
  private eventLog: RealtimeEvent[] = [];

  constructor(private db: InMemoryMiniHrmsDb) {}

  // ---------------------------------------------------------------------------
  // Internal Lookups & Helpers
  // ---------------------------------------------------------------------------

  private nowIso(): string {
    return new Date().toISOString();
  }

  private nextSeq(): number {
    const maxMsgSeq = this.db.messages.reduce((max, m) => Math.max(max, Number(m.seq || 0)), 0);
    const maxEvtSeq = this.eventLog.reduce((max, e) => Math.max(max, Number(e.seq || 0)), 0);
    return Math.max(maxMsgSeq, maxEvtSeq) + 1;
  }

  private getUserRecord(userId: string) {
    return this.db.users.find(u => u.id === userId && u.status === 'active');
  }

  private getPersonByUserId(userId: string) {
    return this.db.persons.find(p => p.userId === userId);
  }

  private getUserDisplayName(userId: string): string {
    const person = this.getPersonByUserId(userId);
    if (person) {
      return `${person.firstName} ${person.lastName}`.trim();
    }
    const user = this.db.users.find(u => u.id === userId);
    return user?.email || userId;
  }

  private getUserPrimaryRoleLabel(userId: string, organisationId?: string): string {
    const user = this.db.users.find(u => u.id === userId);
    if (user?.isPlatformSuperadmin) return 'Platform Super Admin';
    const person = this.getPersonByUserId(userId);
    if (!person) return 'External User';
    const mem = this.db.memberships.find(
      m => m.personId === person.id && m.status === 'active' && (!organisationId || m.organisationId === organisationId)
    );
    if (!mem) return 'External Registered User';
    const roles = this.db.membershipRoles.filter(mr => mr.membershipId === mem.id).map(mr => mr.roleName);
    return roles.join(', ') || 'General Staff';
  }

  private getUserActiveOrgIds(userId: string): string[] {
    const person = this.getPersonByUserId(userId);
    if (!person) return [];
    return this.db.memberships
      .filter(m => m.personId === person.id && m.status === 'active')
      .map(m => m.organisationId);
  }

  private isExpired(expiresAt?: string | null): boolean {
    if (!expiresAt) return false;
    return new Date(expiresAt).getTime() <= Date.now();
  }

  private hydratePolicy(raw: any): MessagingPolicy {
    return {
      id: raw.id,
      organisationId: raw.organisationId,
      messagingEnabled: Boolean(raw.messagingEnabled),
      crossOrgEnabled: Boolean(raw.crossOrgEnabled),
      allowGroupCreation: Boolean(raw.allowGroupCreation),
      autoGrantNewStaff: Boolean(raw.autoGrantNewStaff),
      allowedCrossOrgIds: this.safeParseJson<string[]>(raw.allowedCrossOrgIdsJson, []),
      editWindowSeconds: Number(raw.editWindowSeconds || 900),
      retentionDays: Number(raw.retentionDays || 365),
      attachmentRetentionDays: Number(raw.attachmentRetentionDays || 180),
      maxAttachmentSizeBytes: Number(raw.maxAttachmentSizeBytes || 10485760),
      allowedMimeTypes: this.safeParseJson<string[]>(raw.allowedMimeTypesJson, DEFAULT_ALLOWED_MIMES),
      rateLimitPerMinute: Number(raw.rateLimitPerMinute || 30),
      updatedBy: raw.updatedBy || 'system',
      updatedAt: raw.updatedAt || this.nowIso(),
    };
  }

  private safeParseJson<T>(str: string | undefined | null, fallback: T): T {
    if (!str) return fallback;
    try {
      return JSON.parse(str) as T;
    } catch {
      return fallback;
    }
  }

  private recordMessagingAudit(entry: {
    organisationId: string;
    actorUserId: string;
    targetUserId?: string;
    conversationId?: string;
    eventType: string;
    summary: string;
    metadata?: any;
  }): MessagingAuditEvent {
    const evt: MessagingAuditEvent = {
      id: `maudit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      organisationId: entry.organisationId,
      actorUserId: entry.actorUserId,
      actorName: this.getUserDisplayName(entry.actorUserId),
      targetUserId: entry.targetUserId,
      targetName: entry.targetUserId ? this.getUserDisplayName(entry.targetUserId) : undefined,
      conversationId: entry.conversationId,
      eventType: entry.eventType,
      summary: entry.summary,
      metadataJson: entry.metadata ? JSON.stringify(entry.metadata) : undefined,
      createdAt: this.nowIso(),
    };
    this.db.messagingAuditEvents.unshift(evt);

    // Mirror administrative events into canonical HRMS operational auditLogs as well
    const actorPerson = this.getPersonByUserId(entry.actorUserId);
    this.db.logAudit({
      organisationId: entry.organisationId,
      entityType: 'messaging_governance',
      entityId: entry.conversationId || entry.targetUserId || entry.eventType,
      action: entry.eventType.includes('REVOKE') || entry.eventType.includes('REMOVE') ? 'DELETE' : 'UPDATE',
      performedBy: actorPerson?.id || entry.actorUserId,
      newValues: entry.metadata || { summary: entry.summary },
      reason: entry.summary,
    });

    return evt;
  }

  // ---------------------------------------------------------------------------
  // Real-Time Transport & Immediate Revocation Hub
  // ---------------------------------------------------------------------------

  public registerSubscriber(sub: RealtimeSubscriber): void {
    this.subscribers.set(sub.id, sub);
    this.touchPresence(sub.userId, 'online');
  }

  public unregisterSubscriber(subscriberId: string): void {
    const sub = this.subscribers.get(subscriberId);
    if (sub) {
      this.subscribers.delete(subscriberId);
      const stillConnected = Array.from(this.subscribers.values()).some(s => s.userId === sub.userId);
      if (!stillConnected) {
        this.touchPresence(sub.userId, 'offline');
      }
    }
  }

  public disconnectUser(userId: string): void {
    for (const [id, sub] of Array.from(this.subscribers.entries())) {
      if (sub.userId === userId) {
        this.subscribers.delete(id);
        try {
          sub.close?.();
        } catch {
          // ignore
        }
      }
    }
    this.touchPresence(userId, 'offline');
  }

  public getActiveSubscriberCount(userId?: string): number {
    if (!userId) return this.subscribers.size;
    return Array.from(this.subscribers.values()).filter(s => s.userId === userId).length;
  }

  private publishToUsers(userIds: string[], event: RealtimeEvent): void {
    this.eventLog.push(event);
    if (this.eventLog.length > 2000) {
      this.eventLog.splice(0, this.eventLog.length - 2000);
    }

    const uniqueTargets = Array.from(new Set(userIds));
    for (const sub of Array.from(this.subscribers.values())) {
      if (!uniqueTargets.includes(sub.userId)) continue;
      // Re-validate entitlement before streaming sensitive events
      const access = this.evaluateUserEligibility(sub.userId, sub.organisationId);
      if (!access.allowed) {
        try {
          sub.send({
            type: 'messaging.access_revoked',
            seq: event.seq,
            payload: { userId: sub.userId, reason: access.reason },
            timestamp: this.nowIso(),
          });
        } catch {
          // ignore closed stream write error
        }
        sub.close();
        this.subscribers.delete(sub.id);
        continue;
      }

      try {
        sub.send(event);
      } catch {
        sub.close();
        this.subscribers.delete(sub.id);
      }
    }
  }

  public revokeActiveConnectionsForUsers(userIds: string[], reason: string): number {
    let closedCount = 0;
    const set = new Set(userIds);
    const seq = this.nextSeq();
    for (const [subId, sub] of Array.from(this.subscribers.entries())) {
      if (set.has(sub.userId)) {
        try {
          sub.send({
            type: 'messaging.access_revoked',
            seq,
            payload: { userId: sub.userId, reason },
            timestamp: this.nowIso(),
          });
        } catch {
          // stream already closing
        }
        try {
          sub.close();
        } catch {
          // ignore
        }
        this.subscribers.delete(subId);
        closedCount++;
      }
    }
    return closedCount;
  }

  public getSyncEvents(callerUserId: string, activeOrgId: string | undefined, sinceSeq: number) {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const activeConvIds = new Set(
      this.db.conversationMembers
        .filter(cm => cm.userId === callerUserId && !cm.leftAt)
        .map(cm => cm.conversationId)
    );

    const relevantEvents = this.eventLog.filter(evt => {
      if (evt.seq <= sinceSeq) return false;
      if (evt.conversationId && !activeConvIds.has(evt.conversationId)) return false;
      if (evt.userIds && !evt.userIds.includes(callerUserId)) return false;
      return true;
    });

    return {
      latestSeq: Math.max(sinceSeq, this.nextSeq() - 1),
      events: relevantEvents,
    };
  }

  // ---------------------------------------------------------------------------
  // Policies & Entitlements Evaluation Engine
  // ---------------------------------------------------------------------------

  public getGlobalPolicy(): MessagingPolicy {
    let raw = this.db.messagingPolicies.find(p => p.organisationId === 'GLOBAL');
    if (!raw) {
      raw = {
        id: 'policy-global',
        organisationId: 'GLOBAL',
        messagingEnabled: 1,
        crossOrgEnabled: 0,
        allowGroupCreation: 1,
        autoGrantNewStaff: 0,
        allowedCrossOrgIdsJson: '[]',
        editWindowSeconds: 900,
        retentionDays: 365,
        attachmentRetentionDays: 180,
        maxAttachmentSizeBytes: 10485760,
        allowedMimeTypesJson: JSON.stringify(DEFAULT_ALLOWED_MIMES),
        rateLimitPerMinute: 30,
        updatedBy: 'system',
        updatedAt: this.nowIso(),
      };
      this.db.messagingPolicies.push(raw);
    }
    return this.hydratePolicy(raw);
  }

  public getOrgPolicy(organisationId: string): MessagingPolicy {
    let raw = this.db.messagingPolicies.find(p => p.organisationId === organisationId);
    if (!raw) {
      const global = this.getGlobalPolicy();
      raw = {
        id: `policy-${organisationId}`,
        organisationId,
        messagingEnabled: 1,
        crossOrgEnabled: 0,
        allowGroupCreation: global.allowGroupCreation ? 1 : 0,
        autoGrantNewStaff: 0,
        allowedCrossOrgIdsJson: '[]',
        editWindowSeconds: global.editWindowSeconds,
        retentionDays: global.retentionDays,
        attachmentRetentionDays: global.attachmentRetentionDays,
        maxAttachmentSizeBytes: global.maxAttachmentSizeBytes,
        allowedMimeTypesJson: JSON.stringify(global.allowedMimeTypes),
        rateLimitPerMinute: global.rateLimitPerMinute,
        updatedBy: 'system',
        updatedAt: this.nowIso(),
      };
      this.db.messagingPolicies.push(raw);
    }
    return this.hydratePolicy(raw);
  }

  public evaluateUserEligibility(
    userId: string,
    activeOrgId?: string
  ): {
    allowed: boolean;
    accessMode: 'enabled' | 'enabled_by_grant' | 'revoked' | 'disabled';
    reason: string;
    canCreateGroups: boolean;
    canSendAttachments: boolean;
    canMessageCrossOrg: boolean;
    grantedOrgIds: string[];
    activePolicy: MessagingPolicy;
  } {
    const globalPolicy = this.getGlobalPolicy();
    const user = this.getUserRecord(userId);
    if (!user) {
      return {
        allowed: false,
        accessMode: 'disabled',
        reason: 'Account inactive or does not exist',
        canCreateGroups: false,
        canSendAttachments: false,
        canMessageCrossOrg: false,
        grantedOrgIds: [],
        activePolicy: globalPolicy,
      };
    }

    if (!globalPolicy.messagingEnabled) {
      return {
        allowed: false,
        accessMode: 'disabled',
        reason: 'Internal messaging is globally disabled by Platform Super Admin',
        canCreateGroups: false,
        canSendAttachments: false,
        canMessageCrossOrg: false,
        grantedOrgIds: [],
        activePolicy: globalPolicy,
      };
    }

    const userOrgIds = this.getUserActiveOrgIds(userId);
    const activeGrants = this.db.messagingAccessGrants.filter(
      g =>
        g.granteeUserId === userId &&
        g.status === 'active' &&
        !this.isExpired(g.expiresAt) &&
        this.getOrgPolicy(g.organisationId).messagingEnabled
    );

    if (user.isPlatformSuperadmin) {
      const policy = activeOrgId ? this.getOrgPolicy(activeOrgId) : globalPolicy;
      if (activeOrgId && !policy.messagingEnabled) {
        return {
          allowed: false,
          accessMode: 'disabled',
          reason: `Messaging is disabled for organisation ${activeOrgId}`,
          canCreateGroups: false,
          canSendAttachments: false,
          canMessageCrossOrg: false,
          grantedOrgIds: [],
          activePolicy: policy,
        };
      }
      return {
        allowed: true,
        accessMode: 'enabled',
        reason: 'Platform Super Admin messaging enabled',
        canCreateGroups: true,
        canSendAttachments: true,
        canMessageCrossOrg: true,
        grantedOrgIds: this.db.organisations.map(o => o.id),
        activePolicy: policy,
      };
    }

    // Check explicit individual entitlement for active org or any member org
    const targetOrgs = activeOrgId && userOrgIds.includes(activeOrgId) ? [activeOrgId] : userOrgIds;
    const enabledEntitlement = this.db.messagingEntitlements.find(
      e =>
        e.userId === userId &&
        targetOrgs.includes(e.organisationId) &&
        e.status === 'enabled' &&
        !this.isExpired(e.expiresAt) &&
        this.getOrgPolicy(e.organisationId).messagingEnabled
    );

    if (enabledEntitlement) {
      const orgPolicy = this.getOrgPolicy(enabledEntitlement.organisationId);
      return {
        allowed: true,
        accessMode: 'enabled',
        reason: 'Enabled via organisation messaging entitlement',
        canCreateGroups: Boolean(enabledEntitlement.canCreateGroups) && orgPolicy.allowGroupCreation,
        canSendAttachments: Boolean(enabledEntitlement.canSendAttachments),
        canMessageCrossOrg: Boolean(enabledEntitlement.canMessageCrossOrg) || activeGrants.some(g => g.grantType === 'cross_org'),
        grantedOrgIds: Array.from(new Set([enabledEntitlement.organisationId, ...activeGrants.map(g => g.organisationId)])),
        activePolicy: orgPolicy,
      };
    }

    // Check explicit external or cross-org grants
    if (activeGrants.length > 0) {
      const primaryGrant = activeGrants[0]!;
      const orgPolicy = this.getOrgPolicy(primaryGrant.organisationId);
      return {
        allowed: true,
        accessMode: 'enabled_by_grant',
        reason: `Enabled via explicit administrator grant for ${primaryGrant.organisationId}`,
        canCreateGroups: false,
        canSendAttachments: true,
        canMessageCrossOrg: true,
        grantedOrgIds: Array.from(new Set(activeGrants.map(g => g.organisationId))),
        activePolicy: orgPolicy,
      };
    }

    // Distinguish revoked vs never enabled
    const hasRevoked =
      this.db.messagingEntitlements.some(e => e.userId === userId && e.status === 'revoked') ||
      this.db.messagingAccessGrants.some(g => g.granteeUserId === userId && g.status === 'revoked');

    if (activeOrgId && userOrgIds.includes(activeOrgId) && !this.getOrgPolicy(activeOrgId).messagingEnabled) {
      return {
        allowed: false,
        accessMode: 'disabled',
        reason: 'Messaging is currently disabled for your hospital organisation',
        canCreateGroups: false,
        canSendAttachments: false,
        canMessageCrossOrg: false,
        grantedOrgIds: [],
        activePolicy: this.getOrgPolicy(activeOrgId),
      };
    }

    return {
      allowed: false,
      accessMode: hasRevoked ? 'revoked' : 'disabled',
      reason: hasRevoked
        ? 'Your messaging access has been revoked by an administrator'
        : 'Messaging entitlement has not been enabled for this account',
      canCreateGroups: false,
      canSendAttachments: false,
      canMessageCrossOrg: false,
      grantedOrgIds: [],
      activePolicy: activeOrgId ? this.getOrgPolicy(activeOrgId) : globalPolicy,
    };
  }

  public assertUserCanUseMessaging(userId: string, activeOrgId?: string) {
    const evalResult = this.evaluateUserEligibility(userId, activeOrgId);
    if (!evalResult.allowed) {
      throw new MessagingError(evalResult.reason, 403, 'MESSAGING_NOT_ENTITLED');
    }
    return evalResult;
  }

  public canUsersMessageEachOther(
    senderUserId: string,
    targetUserId: string,
    senderActiveOrgId?: string
  ): {
    allowed: boolean;
    isCrossOrg: boolean;
    organisationId: string;
    reason: string;
  } {
    if (senderUserId === targetUserId) {
      return { allowed: false, isCrossOrg: false, organisationId: senderActiveOrgId || '', reason: 'Cannot message self directly' };
    }

    const senderAccess = this.assertUserCanUseMessaging(senderUserId, senderActiveOrgId);
    const targetUser = this.getUserRecord(targetUserId);
    if (!targetUser) {
      return { allowed: false, isCrossOrg: false, organisationId: '', reason: 'Recipient account is inactive or missing' };
    }

    const senderOrgs = this.getUserActiveOrgIds(senderUserId);
    const targetOrgs = this.getUserActiveOrgIds(targetUserId);

    // Never grant permission by email domain or phone matching! Strictly org membership or explicit grant.
    // Check 1: Shared organisation membership where BOTH users have enabled entitlement in that org
    const candidateSharedOrgs = senderActiveOrgId
      ? senderOrgs.filter(id => id === senderActiveOrgId && targetOrgs.includes(id))
      : senderOrgs.filter(id => targetOrgs.includes(id));

    for (const orgId of candidateSharedOrgs) {
      const targetEval = this.evaluateUserEligibility(targetUserId, orgId);
      const senderEval = this.evaluateUserEligibility(senderUserId, orgId);
      if (targetEval.allowed && senderEval.allowed && targetEval.accessMode === 'enabled' && senderEval.accessMode === 'enabled') {
        return { allowed: true, isCrossOrg: false, organisationId: orgId, reason: 'Same organisation colleagues' };
      }
    }

    // Check 2: External / explicit grant linking targetUser into sender's org (or vice versa)
    const relevantOrgId = senderActiveOrgId || senderOrgs[0] || senderAccess.grantedOrgIds[0] || '';
    const activeGrants = this.db.messagingAccessGrants.filter(
      g => g.status === 'active' && !this.isExpired(g.expiresAt)
    );

    const grantForPair = activeGrants.find(g => {
      if (!this.getOrgPolicy(g.organisationId).messagingEnabled) return false;
      const targetMatches = !g.targetUserId || g.targetUserId === senderUserId || g.targetUserId === targetUserId;
      if (!targetMatches) return false;

      // Case 2a: targetUser was granted access in sender's org
      if (g.granteeUserId === targetUserId && senderOrgs.includes(g.organisationId)) {
        return !senderActiveOrgId || g.organisationId === senderActiveOrgId;
      }
      // Case 2b: sender was granted access in target's org
      if (g.granteeUserId === senderUserId && targetOrgs.includes(g.organisationId)) {
        return true;
      }
      // Case 2c: both granted in same grant org
      if (g.granteeUserId === senderUserId && activeGrants.some(og => og.granteeUserId === targetUserId && og.organisationId === g.organisationId)) {
        return true;
      }
      return false;
    });

    if (grantForPair) {
      return {
        allowed: true,
        isCrossOrg: true,
        organisationId: grantForPair.organisationId,
        reason: `Explicit messaging grant (${grantForPair.id})`,
      };
    }

    // Check 3: Cross-organisation policy between sender's org and target's org
    const senderOrgId = senderActiveOrgId || senderOrgs[0];
    const targetOrgId = targetOrgs[0];
    if (senderOrgId && targetOrgId && senderOrgId !== targetOrgId) {
      const sPolicy = this.getOrgPolicy(senderOrgId);
      const tPolicy = this.getOrgPolicy(targetOrgId);
      const targetAccess = this.evaluateUserEligibility(targetUserId, targetOrgId);
      if (
        sPolicy.messagingEnabled &&
        tPolicy.messagingEnabled &&
        sPolicy.crossOrgEnabled &&
        tPolicy.crossOrgEnabled &&
        targetAccess.allowed &&
        (sPolicy.allowedCrossOrgIds.length === 0 || sPolicy.allowedCrossOrgIds.includes(targetOrgId)) &&
        (tPolicy.allowedCrossOrgIds.length === 0 || tPolicy.allowedCrossOrgIds.includes(senderOrgId))
      ) {
        return {
          allowed: true,
          isCrossOrg: true,
          organisationId: senderOrgId,
          reason: 'Permitted by explicit cross-organisation policy',
        };
      }
    }

    // Platform Super Admin can initiate approved admin communication when recipient has access
    const senderUser = this.getUserRecord(senderUserId);
    if (senderUser?.isPlatformSuperadmin && this.evaluateUserEligibility(targetUserId, targetOrgId).allowed) {
      return {
        allowed: true,
        isCrossOrg: true,
        organisationId: senderOrgId || targetOrgId || 'org-prasad-netralaya',
        reason: 'Platform Super Admin outreach',
      };
    }

    return {
      allowed: false,
      isCrossOrg: Boolean(senderOrgId && targetOrgId && senderOrgId !== targetOrgId),
      organisationId: senderOrgId || '',
      reason: 'Cross-organisation or external messaging is not authorised between these accounts',
    };
  }

  // ---------------------------------------------------------------------------
  // Presence & Privacy Controls
  // ---------------------------------------------------------------------------

  public getUserPreferences(userId: string): UserMessagingPreferences {
    let raw = this.db.userMessagingPreferences.find(p => p.userId === userId);
    if (!raw) {
      raw = {
        userId,
        showOnlineStatus: 1,
        showLastSeen: 1,
        readReceiptsEnabled: 1,
        inAppNotifications: 1,
        webPushEnabled: 1,
        androidPushEnabled: 1,
        iosPushEnabled: 1,
        hideLockScreenPreview: 1, // Privacy default: do not expose message content on lock screen!
        muteAll: 0,
        updatedAt: this.nowIso(),
      };
      this.db.userMessagingPreferences.push(raw);
    }
    return {
      userId: raw.userId,
      showOnlineStatus: Boolean(raw.showOnlineStatus),
      showLastSeen: Boolean(raw.showLastSeen),
      readReceiptsEnabled: Boolean(raw.readReceiptsEnabled),
      inAppNotifications: Boolean(raw.inAppNotifications),
      webPushEnabled: Boolean(raw.webPushEnabled),
      androidPushEnabled: Boolean(raw.androidPushEnabled),
      iosPushEnabled: Boolean(raw.iosPushEnabled),
      hideLockScreenPreview: Boolean(raw.hideLockScreenPreview),
      muteAll: Boolean(raw.muteAll),
      updatedAt: raw.updatedAt,
    };
  }

  public updateUserPreferences(
    userId: string,
    updates: Partial<Omit<UserMessagingPreferences, 'userId' | 'updatedAt'>>
  ): UserMessagingPreferences {
    let raw = this.db.userMessagingPreferences.find(p => p.userId === userId);
    if (!raw) {
      this.getUserPreferences(userId);
      raw = this.db.userMessagingPreferences.find(p => p.userId === userId)!;
    }
    const boolFields: Array<keyof typeof updates> = [
      'showOnlineStatus',
      'showLastSeen',
      'readReceiptsEnabled',
      'inAppNotifications',
      'webPushEnabled',
      'androidPushEnabled',
      'iosPushEnabled',
      'hideLockScreenPreview',
      'muteAll',
    ];
    for (const f of boolFields) {
      if (updates[f] !== undefined) {
        raw[f] = updates[f] ? 1 : 0;
      }
    }
    raw.updatedAt = this.nowIso();
    return this.getUserPreferences(userId);
  }

  public touchPresence(userId: string, status: 'online' | 'away' | 'offline' = 'online'): void {
    this.db.messagingPresence[userId] = {
      status,
      lastSeenAt: this.nowIso(),
    };
  }

  public getPublicPresence(targetUserId: string): { status: string; lastSeenAt?: string } {
    const prefs = this.getUserPreferences(targetUserId);
    const presence = this.db.messagingPresence[targetUserId];
    if (!prefs.showOnlineStatus) {
      return {
        status: 'hidden',
        lastSeenAt: prefs.showLastSeen ? presence?.lastSeenAt : undefined,
      };
    }

    const hasActiveSubscriber = Array.from(this.subscribers.values()).some(
      s => s.userId === targetUserId
    );
    if (hasActiveSubscriber) {
      return {
        status: 'online',
        lastSeenAt: presence?.lastSeenAt || this.nowIso(),
      };
    }

    if (!presence || presence.status === 'offline' || !presence.lastSeenAt) {
      return {
        status: 'offline',
        lastSeenAt: prefs.showLastSeen ? presence?.lastSeenAt : undefined,
      };
    }

    const lastSeenMs = new Date(presence.lastSeenAt).getTime();
    const ageMs = Number.isFinite(lastSeenMs) ? Math.max(0, Date.now() - lastSeenMs) : Number.MAX_SAFE_INTEGER;
    const ONLINE_TTL_MS = 45_000;
    const AWAY_TTL_MS = 180_000;

    let liveStatus: 'online' | 'away' | 'offline' = 'offline';
    if (presence.status === 'online' && ageMs <= ONLINE_TTL_MS) {
      liveStatus = 'online';
    } else if (ageMs <= AWAY_TTL_MS) {
      liveStatus = 'away';
    }

    return {
      status: liveStatus,
      lastSeenAt: prefs.showLastSeen ? presence.lastSeenAt : undefined,
    };
  }

  public registerPushToken(userId: string, input: { platform: 'web' | 'android' | 'ios'; token: string; deviceName?: string }) {
    this.assertUserCanUseMessaging(userId);
    if (!input.token) throw new MessagingError('Push device token is required', 400);
    const existing = this.db.messagingPushTokens.find(t => t.userId === userId && t.token === input.token);
    if (existing) {
      existing.platform = input.platform;
      existing.deviceName = input.deviceName || existing.deviceName;
      existing.updatedAt = this.nowIso();
      return existing;
    }
    const record = {
      id: `ptok-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      platform: input.platform,
      token: input.token,
      deviceName: input.deviceName || `${input.platform.toUpperCase()} Device`,
      isActive: true,
      createdAt: this.nowIso(),
      updatedAt: this.nowIso(),
    };
    this.db.messagingPushTokens.push(record);
    return record;
  }

  // ---------------------------------------------------------------------------
  // Contacts, Conversations & Groups
  // ---------------------------------------------------------------------------

  public listEligibleContacts(callerUserId: string, activeOrgId?: string, query: string = '') {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const q = query.toLowerCase().trim();

    const results: any[] = [];
    for (const user of this.db.users) {
      if (user.id === callerUserId || user.status !== 'active') continue;
      const check = this.canUsersMessageEachOther(callerUserId, user.id, activeOrgId);
      if (!check.allowed) continue;

      const fullName = this.getUserDisplayName(user.id);
      if (q && !fullName.toLowerCase().includes(q) && !user.email.toLowerCase().includes(q)) continue;

      const org = this.db.organisations.find(o => o.id === check.organisationId);
      const person = this.getPersonByUserId(user.id);
      const presence = this.getPublicPresence(user.id);
      const targetOrgs = this.getUserActiveOrgIds(user.id);
      const isExternal = targetOrgs.length === 0 || (activeOrgId ? !targetOrgs.includes(activeOrgId) : false);

      results.push({
        userId: user.id,
        fullName,
        email: user.email,
        avatarUrl: person?.avatarUrl,
        roleLabel: this.getUserPrimaryRoleLabel(user.id, check.organisationId),
        organisationId: check.organisationId,
        organisationName: org?.name || 'External Grant',
        isCrossOrg: check.isCrossOrg,
        isExternal,
        presence,
      });
    }
    return results;
  }

  private assertConversationMembership(userId: string, conversationId: string, activeOrgId?: string) {
    this.assertUserCanUseMessaging(userId, activeOrgId);
    const conv = this.db.conversations.find(c => c.id === conversationId);
    if (!conv) {
      throw new MessagingError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }
    const member = this.db.conversationMembers.find(
      cm => cm.conversationId === conversationId && cm.userId === userId && !cm.leftAt
    );
    if (!member) {
      throw new MessagingError('Forbidden: You are not an active member of this conversation', 403, 'NOT_CONVERSATION_MEMBER');
    }
    return { conv, member };
  }

  private hydrateConversation(conv: any, viewerUserId: string) {
    const activeMembers = this.db.conversationMembers
      .filter(cm => cm.conversationId === conv.id && !cm.leftAt)
      .map(cm => {
        const person = this.getPersonByUserId(cm.userId);
        return {
          ...cm,
          isMuted: Boolean(cm.isMuted),
          fullName: this.getUserDisplayName(cm.userId),
          roleLabel: this.getUserPrimaryRoleLabel(cm.userId, conv.organisationId),
          avatarUrl: person?.avatarUrl,
          presence: this.getPublicPresence(cm.userId),
        };
      });

    const viewerMember = activeMembers.find(m => m.userId === viewerUserId);
    const unreadCount = viewerMember
      ? this.db.messages.filter(
          m =>
            m.conversationId === conv.id &&
            Number(m.seq || 0) > Number(viewerMember.lastReadSeq || 0) &&
            m.senderUserId !== viewerUserId &&
            !m.isRetracted
        ).length
      : 0;

    const peer = conv.type === 'direct' ? activeMembers.find(m => m.userId !== viewerUserId) : null;
    const displayName =
      conv.type === 'group'
        ? conv.name
        : peer?.fullName || this.getUserDisplayName(viewerUserId);

    const latestMsg = this.db.messages
      .filter(m => m.conversationId === conv.id)
      .sort((a, b) => Number(b.seq) - Number(a.seq))[0];

    const previewText = latestMsg
      ? latestMsg.isRetracted
        ? '[Message retracted]'
        : latestMsg.body || '📎 Attachment'
      : conv.lastMessagePreview || 'No messages yet';

    return {
      id: conv.id,
      organisationId: conv.organisationId,
      type: conv.type,
      scopeType: conv.scopeType,
      scopeId: conv.scopeId,
      name: conv.name,
      displayName,
      description: conv.description,
      permissions: this.safeParseJson<ConversationPermissions>(conv.permissionsJson, {
        onlyAdminsCanPost: false,
        onlyAdminsCanAddMembers: true,
        allowAttachments: true,
        isPrivate: true,
      }),
      isCrossOrg: Boolean(conv.isCrossOrg),
      isArchived: Boolean(conv.isArchived),
      createdBy: conv.createdBy,
      lastMessageAt: latestMsg?.createdAt || conv.lastMessageAt || conv.createdAt,
      lastMessagePreview: previewText,
      unreadCount,
      isMuted: Boolean(viewerMember?.isMuted),
      myRole: viewerMember?.role || 'member',
      peer: peer || null,
      members: activeMembers,
      memberCount: activeMembers.length,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
    };
  }

  public listConversations(callerUserId: string, activeOrgId?: string) {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const memberConvIds = new Set(
      this.db.conversationMembers
        .filter(cm => cm.userId === callerUserId && !cm.leftAt)
        .map(cm => cm.conversationId)
    );

    const hydrated = this.db.conversations
      .filter(c => memberConvIds.has(c.id) && !c.isArchived)
      .filter(c => {
        if (!activeOrgId) return true;
        // Show conversations belonging to activeOrg OR cross-org conversations OR active granted external ones
        if (c.organisationId === activeOrgId || c.isCrossOrg) return true;
        return this.db.messagingAccessGrants.some(
          g =>
            g.status === 'active' &&
            !this.isExpired(g.expiresAt) &&
            g.granteeUserId === callerUserId &&
            g.organisationId === c.organisationId
        );
      })
      .map(c => this.hydrateConversation(c, callerUserId))
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());

    return hydrated;
  }

  public getOrCreateDirectConversation(callerUserId: string, targetUserId: string, activeOrgId?: string) {
    const check = this.canUsersMessageEachOther(callerUserId, targetUserId, activeOrgId);
    if (!check.allowed) {
      throw new MessagingError(check.reason, 403, 'DIRECT_MESSAGE_FORBIDDEN');
    }

    const sortedPair = [callerUserId, targetUserId].sort().join('::');
    const directKey = `${check.organisationId}::${sortedPair}`;

    let existing = this.db.conversations.find(
      c =>
        c.type === 'direct' &&
        (c.directKey === directKey ||
          (this.db.conversationMembers.some(m => m.conversationId === c.id && m.userId === callerUserId && !m.leftAt) &&
            this.db.conversationMembers.some(m => m.conversationId === c.id && m.userId === targetUserId && !m.leftAt)))
    );

    if (existing) {
      return this.hydrateConversation(existing, callerUserId);
    }

    const now = this.nowIso();
    const convId = `conv-dm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newConv = {
      id: convId,
      organisationId: check.organisationId,
      type: 'direct',
      scopeType: check.isCrossOrg ? 'cross_org' : 'organisation',
      scopeId: null,
      name: null,
      description: null,
      directKey,
      permissionsJson: JSON.stringify({
        onlyAdminsCanPost: false,
        onlyAdminsCanAddMembers: true,
        allowAttachments: true,
        isPrivate: true,
      }),
      isCrossOrg: check.isCrossOrg ? 1 : 0,
      isArchived: 0,
      createdBy: callerUserId,
      lastMessageAt: now,
      lastMessagePreview: 'Conversation started',
      createdAt: now,
      updatedAt: now,
    };

    this.db.conversations.unshift(newConv);
    this.db.conversationMembers.push(
      {
        id: `cm-${Date.now()}-a`,
        conversationId: convId,
        userId: callerUserId,
        organisationId: check.organisationId,
        role: 'member',
        isMuted: 0,
        lastReadSeq: 0,
        joinedAt: now,
        addedBy: callerUserId,
        leftAt: null,
        removedBy: null,
      },
      {
        id: `cm-${Date.now()}-b`,
        conversationId: convId,
        userId: targetUserId,
        organisationId: check.organisationId,
        role: 'member',
        isMuted: 0,
        lastReadSeq: 0,
        joinedAt: now,
        addedBy: callerUserId,
        leftAt: null,
        removedBy: null,
      }
    );

    return this.hydrateConversation(newConv, callerUserId);
  }

  public createGroupConversation(
    callerUserId: string,
    activeOrgId: string | undefined,
    input: {
      name: string;
      description?: string;
      scopeType?: 'organisation' | 'centre' | 'department' | 'custom' | 'cross_org';
      scopeId?: string;
      memberUserIds?: string[];
      permissions?: Partial<ConversationPermissions>;
    }
  ) {
    const access = this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    if (!access.canCreateGroups) {
      throw new MessagingError('Your account does not have permission to create groups', 403, 'GROUP_CREATE_FORBIDDEN');
    }
    if (!input.name?.trim()) {
      throw new MessagingError('Group name is required', 400);
    }

    const orgId = activeOrgId || access.grantedOrgIds[0] || 'org-prasad-netralaya';
    const memberIds = Array.from(new Set(input.memberUserIds || [])).filter(id => id !== callerUserId);

    let hasCrossOrg = input.scopeType === 'cross_org';
    for (const targetId of memberIds) {
      const check = this.canUsersMessageEachOther(callerUserId, targetId, orgId);
      if (!check.allowed) {
        throw new MessagingError(
          `Cannot add user ${this.getUserDisplayName(targetId)} to group: ${check.reason}`,
          403,
          'MEMBER_NOT_ELIGIBLE'
        );
      }
      if (check.isCrossOrg) hasCrossOrg = true;
    }

    const now = this.nowIso();
    const convId = `conv-grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const permissions: ConversationPermissions = {
      onlyAdminsCanPost: Boolean(input.permissions?.onlyAdminsCanPost),
      onlyAdminsCanAddMembers: input.permissions?.onlyAdminsCanAddMembers ?? true,
      allowAttachments: input.permissions?.allowAttachments ?? true,
      isPrivate: input.permissions?.isPrivate ?? true,
    };

    const newGroup = {
      id: convId,
      organisationId: orgId,
      type: 'group',
      scopeType: input.scopeType || 'organisation',
      scopeId: input.scopeId || null,
      name: input.name.trim(),
      description: input.description?.trim() || '',
      directKey: null,
      permissionsJson: JSON.stringify(permissions),
      isCrossOrg: hasCrossOrg ? 1 : 0,
      isArchived: 0,
      createdBy: callerUserId,
      lastMessageAt: now,
      lastMessagePreview: `Group "${input.name.trim()}" created`,
      createdAt: now,
      updatedAt: now,
    };

    this.db.conversations.unshift(newGroup);
    this.db.conversationMembers.push({
      id: `cm-${Date.now()}-creator`,
      conversationId: convId,
      userId: callerUserId,
      organisationId: orgId,
      role: 'admin',
      isMuted: 0,
      lastReadSeq: 0,
      joinedAt: now,
      addedBy: callerUserId,
      leftAt: null,
      removedBy: null,
    });

    this.db.groupMembershipHistory.unshift({
      id: `gh-${Date.now()}-c`,
      conversationId: convId,
      targetUserId: callerUserId,
      action: 'created',
      actorUserId: callerUserId,
      details: `Created group "${newGroup.name}"`,
      createdAt: now,
    });

    for (const targetId of memberIds) {
      this.db.conversationMembers.push({
        id: `cm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        conversationId: convId,
        userId: targetId,
        organisationId: orgId,
        role: 'member',
        isMuted: 0,
        lastReadSeq: 0,
        joinedAt: now,
        addedBy: callerUserId,
        leftAt: null,
        removedBy: null,
      });
      this.db.groupMembershipHistory.unshift({
        id: `gh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        conversationId: convId,
        targetUserId: targetId,
        action: 'member_added',
        actorUserId: callerUserId,
        details: `Added ${this.getUserDisplayName(targetId)} to group`,
        createdAt: now,
      });
    }

    this.recordMessagingAudit({
      organisationId: orgId,
      actorUserId: callerUserId,
      conversationId: convId,
      eventType: 'GROUP_CREATED',
      summary: `Created group "${newGroup.name}" with ${memberIds.length + 1} members`,
      metadata: { scopeType: newGroup.scopeType, memberCount: memberIds.length + 1 },
    });

    const hydrated = this.hydrateConversation(newGroup, callerUserId);
    this.publishToUsers([callerUserId, ...memberIds], {
      type: 'conversation.updated',
      seq: this.nextSeq(),
      organisationId: orgId,
      conversationId: convId,
      payload: hydrated,
      timestamp: now,
    });

    return hydrated;
  }

  public getConversationDetail(callerUserId: string, conversationId: string, activeOrgId?: string) {
    const { conv } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    const hydrated = this.hydrateConversation(conv, callerUserId);
    const history: GroupMembershipHistoryEntry[] = this.db.groupMembershipHistory
      .filter(h => h.conversationId === conversationId)
      .map(h => ({
        ...h,
        targetUserName: this.getUserDisplayName(h.targetUserId),
        actorUserName: this.getUserDisplayName(h.actorUserId),
      }));

    return {
      ...hydrated,
      membershipHistory: history,
    };
  }

  public updateGroup(
    callerUserId: string,
    conversationId: string,
    activeOrgId: string | undefined,
    updates: { name?: string; description?: string; permissions?: Partial<ConversationPermissions> }
  ) {
    const { conv, member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    if (conv.type !== 'group') {
      throw new MessagingError('Cannot edit group settings on a direct conversation', 400);
    }
    if (member.role !== 'admin') {
      throw new MessagingError('Only group administrators can edit group details or permissions', 403);
    }

    if (updates.name?.trim()) conv.name = updates.name.trim();
    if (updates.description !== undefined) conv.description = updates.description.trim();
    if (updates.permissions) {
      const currentPerms = this.safeParseJson<ConversationPermissions>(conv.permissionsJson, {
        onlyAdminsCanPost: false,
        onlyAdminsCanAddMembers: true,
        allowAttachments: true,
        isPrivate: true,
      });
      conv.permissionsJson = JSON.stringify({ ...currentPerms, ...updates.permissions });
    }
    conv.updatedAt = this.nowIso();

    this.db.groupMembershipHistory.unshift({
      id: `gh-${Date.now()}`,
      conversationId,
      targetUserId: callerUserId,
      action: updates.permissions ? 'permissions_updated' : 'group_updated',
      actorUserId: callerUserId,
      details: `Updated group ${updates.permissions ? 'permissions' : 'details'}`,
      createdAt: conv.updatedAt,
    });

    const memberIds = this.db.conversationMembers
      .filter(cm => cm.conversationId === conversationId && !cm.leftAt)
      .map(cm => cm.userId);
    const hydrated = this.hydrateConversation(conv, callerUserId);
    this.publishToUsers(memberIds, {
      type: 'conversation.updated',
      seq: this.nextSeq(),
      organisationId: conv.organisationId,
      conversationId,
      payload: hydrated,
      timestamp: conv.updatedAt,
    });

    return hydrated;
  }

  public addGroupMember(
    callerUserId: string,
    conversationId: string,
    activeOrgId: string | undefined,
    targetUserId: string,
    role: 'admin' | 'member' = 'member'
  ) {
    // Prevent self-adding to private groups before even checking membership
    if (targetUserId === callerUserId) {
      const isAlreadyMember = this.db.conversationMembers.some(
        cm => cm.conversationId === conversationId && cm.userId === callerUserId && !cm.leftAt
      );
      if (!isAlreadyMember) {
        throw new MessagingError('Forbidden: Users cannot add themselves to private groups', 403, 'SELF_JOIN_FORBIDDEN');
      }
    }

    const { conv, member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    if (conv.type !== 'group') {
      throw new MessagingError('Cannot add members to a 1-to-1 conversation', 400);
    }

    const perms = this.safeParseJson<ConversationPermissions>(conv.permissionsJson, {
      onlyAdminsCanPost: false,
      onlyAdminsCanAddMembers: true,
      allowAttachments: true,
      isPrivate: true,
    });

    if (perms.onlyAdminsCanAddMembers && member.role !== 'admin') {
      throw new MessagingError('Forbidden: Only group administrators may add members', 403);
    }

    const eligibilityCheck = this.canUsersMessageEachOther(callerUserId, targetUserId, conv.organisationId);
    if (!eligibilityCheck.allowed) {
      throw new MessagingError(eligibilityCheck.reason, 403);
    }

    const existingActive = this.db.conversationMembers.find(
      cm => cm.conversationId === conversationId && cm.userId === targetUserId && !cm.leftAt
    );
    if (existingActive) {
      throw new MessagingError('User is already an active member of this group', 409);
    }

    const now = this.nowIso();
    this.db.conversationMembers.push({
      id: `cm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      conversationId,
      userId: targetUserId,
      organisationId: conv.organisationId,
      role,
      isMuted: 0,
      lastReadSeq: 0,
      joinedAt: now,
      addedBy: callerUserId,
      leftAt: null,
      removedBy: null,
    });

    if (eligibilityCheck.isCrossOrg) conv.isCrossOrg = 1;
    conv.updatedAt = now;

    this.db.groupMembershipHistory.unshift({
      id: `gh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      conversationId,
      targetUserId,
      action: 'member_added',
      actorUserId: callerUserId,
      details: `Added ${this.getUserDisplayName(targetUserId)} (${role})`,
      createdAt: now,
    });

    this.recordMessagingAudit({
      organisationId: conv.organisationId,
      actorUserId: callerUserId,
      targetUserId,
      conversationId,
      eventType: 'GROUP_MEMBER_ADDED',
      summary: `Added ${this.getUserDisplayName(targetUserId)} to "${conv.name}"`,
    });

    return this.getConversationDetail(callerUserId, conversationId, activeOrgId);
  }

  public removeGroupMember(
    callerUserId: string,
    conversationId: string,
    activeOrgId: string | undefined,
    targetUserId: string
  ) {
    const { conv, member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    if (conv.type !== 'group') throw new MessagingError('Invalid operation for direct conversation', 400);
    if (targetUserId !== callerUserId && member.role !== 'admin') {
      throw new MessagingError('Only group administrators can remove members', 403);
    }

    const target = this.db.conversationMembers.find(
      cm => cm.conversationId === conversationId && cm.userId === targetUserId && !cm.leftAt
    );
    if (!target) throw new MessagingError('Member not found in group', 404);

    const now = this.nowIso();
    target.leftAt = now;
    target.removedBy = callerUserId;
    conv.updatedAt = now;

    const action = targetUserId === callerUserId ? 'member_left' : 'member_removed';
    this.db.groupMembershipHistory.unshift({
      id: `gh-${Date.now()}`,
      conversationId,
      targetUserId,
      action,
      actorUserId: callerUserId,
      details:
        action === 'member_left'
          ? `${this.getUserDisplayName(targetUserId)} left the group`
          : `Removed ${this.getUserDisplayName(targetUserId)}`,
      createdAt: now,
    });

    this.recordMessagingAudit({
      organisationId: conv.organisationId,
      actorUserId: callerUserId,
      targetUserId,
      conversationId,
      eventType: action === 'member_left' ? 'GROUP_MEMBER_LEFT' : 'GROUP_MEMBER_REMOVED',
      summary: `${action === 'member_left' ? 'Left' : 'Removed from'} group "${conv.name}"`,
    });

    return { success: true };
  }

  public updateGroupMemberRole(
    callerUserId: string,
    conversationId: string,
    activeOrgId: string | undefined,
    targetUserId: string,
    role: 'admin' | 'member'
  ) {
    const { conv, member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    if (member.role !== 'admin') throw new MessagingError('Only group administrators can change member roles', 403);
    const target = this.db.conversationMembers.find(
      cm => cm.conversationId === conversationId && cm.userId === targetUserId && !cm.leftAt
    );
    if (!target) throw new MessagingError('Member not found', 404);
    target.role = role;

    this.db.groupMembershipHistory.unshift({
      id: `gh-${Date.now()}`,
      conversationId,
      targetUserId,
      action: 'role_changed',
      actorUserId: callerUserId,
      details: `Updated role to ${role}`,
      createdAt: this.nowIso(),
    });

    return this.getConversationDetail(callerUserId, conversationId, activeOrgId);
  }

  public setConversationMute(callerUserId: string, conversationId: string, activeOrgId: string | undefined, isMuted: boolean) {
    const { member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    member.isMuted = isMuted ? 1 : 0;
    return { conversationId, isMuted };
  }

  // ---------------------------------------------------------------------------
  // Messages, Attachments, Malware Scanning, Receipts, Reactions & Search
  // ---------------------------------------------------------------------------

  private hydrateMessage(m: any, viewerUserId: string): ChatMessage {
    const convMessages = this.db.messages;
    const replyMsg = m.replyToMessageId ? convMessages.find(x => x.id === m.replyToMessageId) : null;
    const attachments: MessageAttachment[] = this.db.messageAttachments
      .filter(a => a.messageId === m.id)
      .map(a => ({
        id: a.id,
        messageId: a.messageId,
        conversationId: a.conversationId,
        organisationId: a.organisationId,
        uploadedBy: a.uploadedBy,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        scanStatus: a.scanStatus,
        scanDetails: a.scanDetails,
        retentionExpiresAt: a.retentionExpiresAt,
        downloadPath: `/api/v1/messaging/attachments/${a.id}/download`,
        createdAt: a.createdAt,
      }));

    const rawReactions = this.db.messageReactions.filter(r => r.messageId === m.id);
    const reactionMap = new Map<string, string[]>();
    for (const r of rawReactions) {
      const arr = reactionMap.get(r.emoji) || [];
      arr.push(r.userId);
      reactionMap.set(r.emoji, arr);
    }

    const reactions = Array.from(reactionMap.entries()).map(([emoji, userIds]) => ({
      emoji,
      count: userIds.length,
      userIds,
      reactedByMe: userIds.includes(viewerUserId),
    }));

    const receipts = this.db.messageReceipts.filter(r => r.messageId === m.id);
    const deliveredToUserIds = receipts.filter(r => Boolean(r.deliveredAt)).map(r => r.userId);
    const readByUserIds = receipts
      .filter(r => Boolean(r.readAt) && this.getUserPreferences(r.userId).readReceiptsEnabled)
      .map(r => r.userId);

    let receiptStatus: 'sent' | 'delivered' | 'read' = 'sent';
    if (readByUserIds.length > 0) receiptStatus = 'read';
    else if (deliveredToUserIds.length > 0) receiptStatus = 'delivered';

    return {
      id: m.id,
      seq: m.seq,
      conversationId: m.conversationId,
      organisationId: m.organisationId,
      senderUserId: m.senderUserId,
      senderName: this.getUserDisplayName(m.senderUserId),
      senderRole: this.getUserPrimaryRoleLabel(m.senderUserId, m.organisationId),
      body: m.isRetracted ? '[Message retracted by sender]' : m.body,
      replyToMessageId: m.replyToMessageId || undefined,
      replyToSnippet: replyMsg
        ? {
            id: replyMsg.id,
            senderName: this.getUserDisplayName(replyMsg.senderUserId),
            body: replyMsg.isRetracted ? '[Message retracted]' : replyMsg.body.slice(0, 120),
          }
        : undefined,
      idempotencyKey: m.idempotencyKey || undefined,
      editedAt: m.editedAt || undefined,
      isRetracted: Boolean(m.isRetracted),
      retractedAt: m.retractedAt || undefined,
      retractedBy: m.retractedBy || undefined,
      createdAt: m.createdAt,
      attachments,
      reactions,
      receiptStatus,
      readByUserIds,
      deliveredToUserIds,
    };
  }

  public getMessages(
    callerUserId: string,
    conversationId: string,
    activeOrgId?: string,
    options: { afterSeq?: number; limit?: number } = {}
  ): ChatMessage[] {
    const { member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    const now = this.nowIso();

    // Mark delivered for viewer on fetch
    const targetMsgs = this.db.messages
      .filter(m => m.conversationId === conversationId && (!options.afterSeq || m.seq > options.afterSeq))
      .sort((a, b) => Number(a.seq) - Number(b.seq));

    for (const msg of targetMsgs) {
      if (msg.senderUserId !== callerUserId) {
        const rec = this.db.messageReceipts.find(r => r.messageId === msg.id && r.userId === callerUserId);
        if (!rec) {
          this.db.messageReceipts.push({
            id: `mrec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            messageId: msg.id,
            conversationId,
            userId: callerUserId,
            deliveredAt: now,
            readAt: null,
          });
        } else if (!rec.deliveredAt) {
          rec.deliveredAt = now;
        }
      }
    }

    const limit = options.limit || 200;
    const sliced = targetMsgs.slice(-limit);
    return sliced.map(m => this.hydrateMessage(m, callerUserId));
  }

  private validateAndScanAttachment(
    file: { fileName: string; mimeType: string; contentBase64: string; sizeBytes?: number },
    policy: MessagingPolicy
  ): { cleanSizeBytes: number; scanStatus: 'clean'; scanDetails: string } {
    const lowerName = (file.fileName || '').toLowerCase().trim();
    if (!lowerName) {
      throw new MessagingError('Attachment filename is required', 400);
    }

    // Reject dangerous or double extensions (e.g., report.pdf.exe)
    if (DANGEROUS_EXTENSIONS.some(ext => lowerName.endsWith(ext) || lowerName.includes(`${ext}.`))) {
      throw new MessagingError(`Attachment blocked: Prohibited or unsafe file type (${file.fileName})`, 422, 'UNSAFE_ATTACHMENT');
    }

    if (!policy.allowedMimeTypes.includes(file.mimeType)) {
      throw new MessagingError(`Attachment MIME type ${file.mimeType} is not allowed by organisation policy`, 422, 'MIME_NOT_ALLOWED');
    }

    const base64Clean = (file.contentBase64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    if (!base64Clean) {
      throw new MessagingError('Attachment content is empty', 400);
    }
    const approxSize = Math.floor((base64Clean.length * 3) / 4);
    if (approxSize > policy.maxAttachmentSizeBytes + 4) {
      throw new MessagingError(
        `Attachment exceeds maximum allowed size of ${Math.round(policy.maxAttachmentSizeBytes / 1048576)} MB`,
        413,
        'ATTACHMENT_TOO_LARGE'
      );
    }

    const decoded = Buffer.from(base64Clean, 'base64');
    const actualSize = decoded.byteLength;
    if (actualSize > policy.maxAttachmentSizeBytes) {
      throw new MessagingError(
        `Attachment exceeds maximum allowed size of ${Math.round(policy.maxAttachmentSizeBytes / 1048576)} MB`,
        413,
        'ATTACHMENT_TOO_LARGE'
      );
    }

    // Malware / active payload heuristics across full payload
    const fullText = decoded.toString('utf8');
    if (fullText.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE')) {
      throw new MessagingError('Attachment quarantined: Malware signature detected (EICAR)', 422, 'MALWARE_DETECTED');
    }
    if (decoded.length >= 2 && decoded[0] === 0x4d && decoded[1] === 0x5a) {
      throw new MessagingError('Attachment quarantined: Executable binary header (PE/MZ) blocked', 422, 'MALWARE_DETECTED');
    }
    if (decoded.length >= 4 && decoded[0] === 0x7f && decoded[1] === 0x45 && decoded[2] === 0x4c && decoded[3] === 0x46) {
      throw new MessagingError('Attachment quarantined: Executable binary header (ELF) blocked', 422, 'MALWARE_DETECTED');
    }
    if (/<script[\s>]/i.test(fullText)) {
      throw new MessagingError('Attachment blocked: Embedded script tags prohibited', 422, 'UNSAFE_ATTACHMENT');
    }

    return {
      cleanSizeBytes: actualSize,
      scanStatus: 'clean',
      scanDetails: 'Passed heuristic & signature policy check',
    };
  }

  private enforceRateLimit(userId: string, limitPerMinute: number): void {
    const nowMs = Date.now();
    const recent = (this.rateTracker.get(userId) || []).filter(ts => nowMs - ts < 60000);
    if (recent.length >= limitPerMinute) {
      throw new MessagingError(
        `Rate limit exceeded: Maximum ${limitPerMinute} messages per minute permitted`,
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }
    recent.push(nowMs);
    this.rateTracker.set(userId, recent);
  }

  public sendMessage(
    callerUserId: string,
    activeOrgId: string | undefined,
    conversationId: string,
    input: {
      body?: string;
      replyToMessageId?: string;
      idempotencyKey?: string;
      attachments?: Array<{ fileName: string; mimeType: string; contentBase64: string; sizeBytes?: number }>;
    }
  ): ChatMessage {
    const access = this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const { conv, member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    const policy = this.getOrgPolicy(conv.organisationId);
    const perms = this.safeParseJson<ConversationPermissions>(conv.permissionsJson, {
      onlyAdminsCanPost: false,
      onlyAdminsCanAddMembers: true,
      allowAttachments: true,
      isPrivate: true,
    });

    if (conv.type === 'group' && perms.onlyAdminsCanPost && member.role !== 'admin') {
      throw new MessagingError('Forbidden: Only group administrators can post in this group', 403);
    }

    // Idempotency protection on network retries
    if (input.idempotencyKey) {
      const existing = this.db.messages.find(
        m => m.conversationId === conversationId && m.senderUserId === callerUserId && m.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        return this.hydrateMessage(existing, callerUserId);
      }
    }

    const bodyText = (input.body || '').trim();
    const hasAttachments = Array.isArray(input.attachments) && input.attachments.length > 0;
    if (!bodyText && !hasAttachments) {
      throw new MessagingError('Message body or at least one attachment is required', 400);
    }

    // Spam & rate limit protection
    this.enforceRateLimit(callerUserId, policy.rateLimitPerMinute);

    // Reply-to IDOR guard
    if (input.replyToMessageId) {
      const parentMsg = this.db.messages.find(
        m => m.id === input.replyToMessageId && m.conversationId === conversationId
      );
      if (!parentMsg) {
        throw new MessagingError('Referenced reply message does not belong to this conversation', 400);
      }
    }

    if (hasAttachments) {
      if (!access.canSendAttachments || !perms.allowAttachments) {
        throw new MessagingError('Attachments are disabled by policy for this user or group', 403);
      }
    }

    const now = this.nowIso();
    const seq = this.nextSeq();
    const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    // Scan and persist attachments atomically before inserting message
    const preparedAttachments: any[] = [];
    if (hasAttachments) {
      const retentionExpiresAt = new Date(Date.now() + policy.attachmentRetentionDays * 86400000).toISOString();
      for (const att of input.attachments!) {
        const scan = this.validateAndScanAttachment(att, policy);
        const attId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        preparedAttachments.push({
          id: attId,
          messageId: msgId,
          conversationId,
          organisationId: conv.organisationId,
          uploadedBy: callerUserId,
          fileName: att.fileName.trim(),
          mimeType: att.mimeType,
          sizeBytes: scan.cleanSizeBytes,
          contentBase64: att.contentBase64.replace(/^data:[^;]+;base64,/, ''),
          scanStatus: scan.scanStatus,
          scanDetails: scan.scanDetails,
          retentionExpiresAt,
          createdAt: now,
        });
      }
    }

    const newMsg = {
      id: msgId,
      seq,
      conversationId,
      organisationId: conv.organisationId,
      senderUserId: callerUserId,
      body: bodyText,
      replyToMessageId: input.replyToMessageId || null,
      idempotencyKey: input.idempotencyKey || null,
      editedAt: null,
      isRetracted: 0,
      retractedAt: null,
      retractedBy: null,
      createdAt: now,
    };

    this.db.messages.push(newMsg);
    for (const a of preparedAttachments) {
      this.db.messageAttachments.push(a);
    }

    conv.lastMessageAt = now;
    conv.lastMessagePreview = bodyText || `📎 ${preparedAttachments[0]?.fileName || 'Attachment'}`;
    conv.updatedAt = now;
    member.lastReadSeq = Math.max(Number(member.lastReadSeq || 0), seq);

    // Create delivery receipts & notifications respecting lock-screen privacy
    const recipientMembers = this.db.conversationMembers.filter(
      cm => cm.conversationId === conversationId && !cm.leftAt && cm.userId !== callerUserId
    );
    const recipientIds = recipientMembers.map(rm => rm.userId);
    const senderName = this.getUserDisplayName(callerUserId);

    for (const rm of recipientMembers) {
      const isOnline = this.subscribers && Array.from(this.subscribers.values()).some(s => s.userId === rm.userId);
      this.db.messageReceipts.push({
        id: `mrec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        messageId: msgId,
        conversationId,
        userId: rm.userId,
        deliveredAt: isOnline ? now : null,
        readAt: null,
      });

      const prefs = this.getUserPreferences(rm.userId);
      if (!rm.isMuted && !prefs.muteAll) {
        const masked = prefs.hideLockScreenPreview;
        this.db.messagingNotifications.unshift({
          id: `mnot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: rm.userId,
          organisationId: conv.organisationId,
          conversationId,
          messageId: msgId,
          title: conv.type === 'group' ? `New message in ${conv.name}` : `New message from ${senderName}`,
          previewMasked: masked ? 1 : 0,
          bodyPreview: masked ? 'New secure MiniHRMS message' : bodyText.slice(0, 80) || 'Attachment shared',
          channel: 'in_app',
          isRead: 0,
          createdAt: now,
        });
      }
    }

    const hydrated = this.hydrateMessage(newMsg, callerUserId);
    this.touchPresence(callerUserId, 'online');

    this.publishToUsers([callerUserId, ...recipientIds], {
      type: 'message.created',
      seq,
      organisationId: conv.organisationId,
      conversationId,
      payload: hydrated,
      timestamp: now,
    });

    return hydrated;
  }

  public editMessage(callerUserId: string, activeOrgId: string | undefined, messageId: string, newBody: string): ChatMessage {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const msg = this.db.messages.find(m => m.id === messageId);
    if (!msg) throw new MessagingError('Message not found', 404);
    this.assertConversationMembership(callerUserId, msg.conversationId, activeOrgId);

    if (msg.senderUserId !== callerUserId) {
      throw new MessagingError('Forbidden: Users or administrators cannot edit another user’s private message', 403);
    }
    if (msg.isRetracted) {
      throw new MessagingError('Cannot edit a retracted message', 400);
    }

    const policy = this.getOrgPolicy(msg.organisationId);
    const elapsedSeconds = (Date.now() - new Date(msg.createdAt).getTime()) / 1000;
    if (elapsedSeconds > policy.editWindowSeconds) {
      throw new MessagingError(`Edit window of ${policy.editWindowSeconds} seconds has expired`, 403);
    }

    const cleaned = (newBody || '').trim();
    if (!cleaned) throw new MessagingError('Message body cannot be empty', 400);

    msg.body = cleaned;
    msg.editedAt = this.nowIso();

    const memberIds = this.db.conversationMembers
      .filter(cm => cm.conversationId === msg.conversationId && !cm.leftAt)
      .map(cm => cm.userId);
    const hydrated = this.hydrateMessage(msg, callerUserId);

    this.publishToUsers(memberIds, {
      type: 'message.edited',
      seq: this.nextSeq(),
      organisationId: msg.organisationId,
      conversationId: msg.conversationId,
      payload: hydrated,
      timestamp: msg.editedAt,
    });

    return hydrated;
  }

  public retractMessage(callerUserId: string, activeOrgId: string | undefined, messageId: string): ChatMessage {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const msg = this.db.messages.find(m => m.id === messageId);
    if (!msg) throw new MessagingError('Message not found', 404);
    this.assertConversationMembership(callerUserId, msg.conversationId, activeOrgId);

    if (msg.senderUserId !== callerUserId) {
      throw new MessagingError('Forbidden: Only the sender may retract their own message', 403);
    }

    const now = this.nowIso();
    msg.isRetracted = 1;
    msg.retractedAt = now;
    msg.retractedBy = callerUserId;
    msg.body = '[Message retracted by sender]';

    const conv = this.db.conversations.find(c => c.id === msg.conversationId);
    if (conv && conv.lastMessageAt === msg.createdAt) {
      conv.lastMessagePreview = '[Message retracted]';
    }

    const memberIds = this.db.conversationMembers
      .filter(cm => cm.conversationId === msg.conversationId && !cm.leftAt)
      .map(cm => cm.userId);
    const hydrated = this.hydrateMessage(msg, callerUserId);

    this.publishToUsers(memberIds, {
      type: 'message.retracted',
      seq: this.nextSeq(),
      organisationId: msg.organisationId,
      conversationId: msg.conversationId,
      payload: hydrated,
      timestamp: now,
    });

    return hydrated;
  }

  public toggleReaction(callerUserId: string, activeOrgId: string | undefined, messageId: string, emoji: string) {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const msg = this.db.messages.find(m => m.id === messageId);
    if (!msg) throw new MessagingError('Message not found', 404);
    this.assertConversationMembership(callerUserId, msg.conversationId, activeOrgId);

    const existingIdx = this.db.messageReactions.findIndex(
      r => r.messageId === messageId && r.userId === callerUserId && r.emoji === emoji
    );
    if (existingIdx >= 0) {
      this.db.messageReactions.splice(existingIdx, 1);
    } else {
      this.db.messageReactions.push({
        id: `mreact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        messageId,
        conversationId: msg.conversationId,
        userId: callerUserId,
        emoji,
        createdAt: this.nowIso(),
      });
    }

    const hydrated = this.hydrateMessage(msg, callerUserId);
    const memberIds = this.db.conversationMembers
      .filter(cm => cm.conversationId === msg.conversationId && !cm.leftAt)
      .map(cm => cm.userId);

    this.publishToUsers(memberIds, {
      type: 'message.reaction',
      seq: this.nextSeq(),
      organisationId: msg.organisationId,
      conversationId: msg.conversationId,
      payload: { messageId, conversationId: msg.conversationId, reactions: hydrated.reactions },
      timestamp: this.nowIso(),
    });

    return hydrated.reactions;
  }

  public markConversationRead(callerUserId: string, activeOrgId: string | undefined, conversationId: string, upToSeq?: number) {
    const { conv, member } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    const now = this.nowIso();

    const maxSeqInConv = this.db.messages
      .filter(m => m.conversationId === conversationId)
      .reduce((max, m) => Math.max(max, Number(m.seq || 0)), 0);

    const targetSeq = Math.min(upToSeq || maxSeqInConv, maxSeqInConv);
    member.lastReadSeq = Math.max(Number(member.lastReadSeq || 0), targetSeq);

    const viewerPrefs = this.getUserPreferences(callerUserId);

    for (const msg of this.db.messages.filter(m => m.conversationId === conversationId && Number(m.seq) <= member.lastReadSeq && m.senderUserId !== callerUserId)) {
      let rec = this.db.messageReceipts.find(r => r.messageId === msg.id && r.userId === callerUserId);
      if (!rec) {
        rec = {
          id: `mrec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          messageId: msg.id,
          conversationId,
          userId: callerUserId,
          deliveredAt: now,
          readAt: viewerPrefs.readReceiptsEnabled ? now : null,
        };
        this.db.messageReceipts.push(rec);
      } else {
        if (!rec.deliveredAt) rec.deliveredAt = now;
        if (!rec.readAt && viewerPrefs.readReceiptsEnabled) rec.readAt = now;
      }
    }

    // Clear unread in-app notifications for this conversation
    for (const notif of this.db.messagingNotifications) {
      if (notif.userId === callerUserId && notif.conversationId === conversationId) {
        notif.isRead = 1;
      }
    }

    const memberIds = this.db.conversationMembers
      .filter(cm => cm.conversationId === conversationId && !cm.leftAt)
      .map(cm => cm.userId);

    this.publishToUsers(memberIds, {
      type: 'conversation.read',
      seq: this.nextSeq(),
      organisationId: conv.organisationId,
      conversationId,
      payload: {
        conversationId,
        userId: callerUserId,
        lastReadSeq: member.lastReadSeq,
        readAt: viewerPrefs.readReceiptsEnabled ? now : undefined,
      },
      timestamp: now,
    });

    return { conversationId, lastReadSeq: member.lastReadSeq, unreadCount: 0 };
  }

  public sendTypingIndicator(callerUserId: string, activeOrgId: string | undefined, conversationId: string, isTyping: boolean) {
    const { conv } = this.assertConversationMembership(callerUserId, conversationId, activeOrgId);
    const memberIds = this.db.conversationMembers
      .filter(cm => cm.conversationId === conversationId && !cm.leftAt && cm.userId !== callerUserId)
      .map(cm => cm.userId);

    this.publishToUsers(memberIds, {
      type: 'typing.indicator',
      seq: this.nextSeq(),
      organisationId: conv.organisationId,
      conversationId,
      payload: {
        conversationId,
        userId: callerUserId,
        userName: this.getUserDisplayName(callerUserId),
        isTyping,
      },
      timestamp: this.nowIso(),
    });
    return { ok: true };
  }

  public searchMessages(callerUserId: string, activeOrgId: string | undefined, query: string) {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const q = (query || '').toLowerCase().trim();
    if (!q) return [];

    const allowedConvIds = new Set(
      this.db.conversationMembers
        .filter(cm => cm.userId === callerUserId && !cm.leftAt)
        .map(cm => cm.conversationId)
    );

    return this.db.messages
      .filter(
        m =>
          allowedConvIds.has(m.conversationId) &&
          !m.isRetracted &&
          m.body.toLowerCase().includes(q)
      )
      .slice(-50)
      .reverse()
      .map(m => {
        const conv = this.db.conversations.find(c => c.id === m.conversationId);
        return {
          ...this.hydrateMessage(m, callerUserId),
          conversationName: conv?.name || 'Direct Message',
        };
      });
  }

  public downloadAttachment(callerUserId: string, activeOrgId: string | undefined, attachmentId: string) {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    const att = this.db.messageAttachments.find(a => a.id === attachmentId);
    if (!att) {
      throw new MessagingError('Attachment not found', 404);
    }
    // Strict private membership check (admins cannot download private attachments if not in the conversation)
    this.assertConversationMembership(callerUserId, att.conversationId, activeOrgId);

    if (this.isExpired(att.retentionExpiresAt)) {
      throw new MessagingError('Attachment expired according to retention policy', 410);
    }
    if (att.scanStatus === 'quarantined') {
      throw new MessagingError('Attachment was quarantined for security compliance', 403);
    }

    return {
      id: att.id,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      contentBase64: att.contentBase64,
    };
  }

  public listMyNotifications(callerUserId: string, activeOrgId?: string): MessagingNotification[] {
    this.assertUserCanUseMessaging(callerUserId, activeOrgId);
    return this.db.messagingNotifications
      .filter(n => n.userId === callerUserId)
      .slice(0, 50)
      .map(n => ({
        ...n,
        previewMasked: Boolean(n.previewMasked),
        isRead: Boolean(n.isRead),
      }));
  }

  // ---------------------------------------------------------------------------
  // Administration & Governance (`Administration -> Messaging Management`)
  // ---------------------------------------------------------------------------

  public adminSearchRegisteredUsers(callerUserId: string, activeOrgId: string | undefined, isSuperadmin: boolean, query: string = '') {
    const q = query.toLowerCase().trim();
    const targetOrg = activeOrgId || this.getUserActiveOrgIds(callerUserId)[0] || 'org-prasad-netralaya';

    return this.db.users
      .filter(u => u.status === 'active')
      .map(u => {
        const fullName = this.getUserDisplayName(u.id);
        const orgIds = this.getUserActiveOrgIds(u.id);
        const primaryOrgId = orgIds[0] || null;
        const primaryOrg = primaryOrgId ? this.db.organisations.find(o => o.id === primaryOrgId) : null;
        const isMemberOfTargetOrg = orgIds.includes(targetOrg);
        const evalRes = this.evaluateUserEligibility(u.id, isMemberOfTargetOrg ? targetOrg : undefined);
        const activeGrantForTarget = this.db.messagingAccessGrants.find(
          g => g.granteeUserId === u.id && g.organisationId === targetOrg && g.status === 'active' && !this.isExpired(g.expiresAt)
        );
        const orgEnt = this.db.messagingEntitlements.find(
          e => e.userId === u.id && e.organisationId === targetOrg
        );

        let accessStatus = 'Not Enabled';
        if (evalRes.allowed) {
          accessStatus = isMemberOfTargetOrg ? 'Enabled' : activeGrantForTarget ? 'Enabled by grant' : evalRes.accessMode === 'enabled_by_grant' ? 'Enabled by grant' : 'Enabled';
        } else if (evalRes.accessMode === 'revoked' || orgEnt?.status === 'revoked') {
          accessStatus = 'Revoked';
        }

        if (!isSuperadmin) {
          const isExternalAccount = orgIds.length === 0 && !u.isPlatformSuperadmin;
          const isOrgScoped =
            isMemberOfTargetOrg || isExternalAccount || Boolean(activeGrantForTarget) || Boolean(orgEnt);
          const isExactEmailLookup = Boolean(q && q.includes('@') && u.email.toLowerCase() === q);
          if (!isOrgScoped && !isExactEmailLookup) {
            return null;
          }
        }
        return {
          userId: u.id,
          email: u.email,
          fullName,
          roleLabel: this.getUserPrimaryRoleLabel(u.id, primaryOrgId || undefined),
          organisationId: primaryOrgId || 'EXTERNAL',
          organisationName: primaryOrg?.name || 'Other (External Registered User)',
          isExternalToTargetOrg: !isMemberOfTargetOrg,
          isPlatformSuperadmin: Boolean(u.isPlatformSuperadmin),
          messagingEligible: evalRes.allowed,
          accessStatus,
          grantedByLabel:
            activeGrantForTarget?.grantedByLabel ||
            orgEnt?.grantedByLabel ||
            (u.isPlatformSuperadmin ? 'Platform Super Admin' : null),
          expiresAt: activeGrantForTarget?.expiresAt || orgEnt?.expiresAt || null,
        };
      })
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .filter(u => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.organisationName.toLowerCase().includes(q) ||
          u.roleLabel.toLowerCase().includes(q)
        );
      });
  }

  public adminGetAccessTable(activeOrgId: string | undefined, isSuperadmin: boolean) {
    const rows: any[] = [];
    const targetOrgId = activeOrgId || 'org-prasad-netralaya';

    // Org entitlements
    for (const ent of this.db.messagingEntitlements) {
      if (!isSuperadmin && ent.organisationId !== targetOrgId) continue;
      const org = this.db.organisations.find(o => o.id === ent.organisationId);
      const user = this.db.users.find(u => u.id === ent.userId);
      if (!user) continue;
      rows.push({
        id: ent.id,
        entitlementId: ent.id,
        grantId: null,
        userId: ent.userId,
        userName: this.getUserDisplayName(ent.userId),
        userEmail: user.email,
        organisationId: ent.organisationId,
        organisationName: org?.name || ent.organisationId,
        isExternal: false,
        messagingAccess: ent.status === 'enabled' ? 'Enabled' : ent.status === 'revoked' ? 'Revoked' : 'Disabled',
        status: ent.status,
        grantedBy: ent.grantedBy,
        grantedByLabel: ent.grantedByLabel || this.getUserDisplayName(ent.grantedBy),
        expiresAt: ent.expiresAt || null,
        updatedAt: ent.updatedAt,
      });
    }

    // Explicit external & cross-org grants
    for (const grant of this.db.messagingAccessGrants) {
      if (!isSuperadmin && grant.organisationId !== targetOrgId) continue;
      const org = this.db.organisations.find(o => o.id === grant.organisationId);
      const user = this.db.users.find(u => u.id === grant.granteeUserId);
      if (!user) continue;
      const targetOrgs = this.getUserActiveOrgIds(grant.granteeUserId);
      const userPrimaryOrg = targetOrgs[0] ? this.db.organisations.find(o => o.id === targetOrgs[0])?.name : 'Other';
      rows.push({
        id: grant.id,
        entitlementId: null,
        grantId: grant.id,
        userId: grant.granteeUserId,
        userName: this.getUserDisplayName(grant.granteeUserId),
        userEmail: user.email,
        organisationId: grant.organisationId,
        organisationName: targetOrgs.includes(grant.organisationId) ? org?.name || grant.organisationId : `${userPrimaryOrg} → ${org?.code || grant.organisationId}`,
        isExternal: !targetOrgs.includes(grant.organisationId),
        messagingAccess: grant.status === 'active' ? 'Enabled by grant' : 'Revoked',
        status: grant.status === 'active' ? 'enabled' : grant.status,
        grantedBy: grant.grantedBy,
        grantedByLabel: grant.grantedByLabel || this.getUserDisplayName(grant.grantedBy),
        expiresAt: grant.expiresAt || null,
        scope: grant.scope,
        reason: grant.reason,
        updatedAt: grant.createdAt,
      });
    }

    return rows;
  }

  public adminEnableUserMessaging(
    actorUserId: string,
    isSuperadmin: boolean,
    targetUserId: string,
    targetOrgId: string,
    options: {
      canCreateGroups?: boolean;
      canSendAttachments?: boolean;
      canMessageCrossOrg?: boolean;
      expiresAt?: string;
      reason?: string;
    } = {}
  ) {
    const user = this.getUserRecord(targetUserId);
    if (!user) throw new MessagingError('Registered user account not found or inactive', 404);

    const org = this.db.organisations.find(o => o.id === targetOrgId);
    if (!org) throw new MessagingError('Target hospital organisation not found', 404);

    const now = this.nowIso();
    const actorLabel = isSuperadmin ? 'Platform Admin' : 'Organisation Admin';
    const userOrgIds = this.getUserActiveOrgIds(targetUserId);

    // If user belongs to targetOrg, enable entitlement directly; otherwise record an explicit grant!
    if (userOrgIds.includes(targetOrgId)) {
      let ent = this.db.messagingEntitlements.find(e => e.userId === targetUserId && e.organisationId === targetOrgId);
      if (ent) {
        ent.status = 'enabled';
        ent.canCreateGroups = options.canCreateGroups !== false ? 1 : 0;
        ent.canSendAttachments = options.canSendAttachments !== false ? 1 : 0;
        ent.canMessageCrossOrg = options.canMessageCrossOrg ? 1 : 0;
        ent.grantedBy = actorUserId;
        ent.grantedByLabel = actorLabel;
        ent.revokedBy = null;
        ent.revokedAt = null;
        ent.expiresAt = options.expiresAt || null;
        ent.updatedAt = now;
      } else {
        ent = {
          id: `ent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: targetUserId,
          organisationId: targetOrgId,
          status: 'enabled',
          canCreateGroups: options.canCreateGroups !== false ? 1 : 0,
          canSendAttachments: options.canSendAttachments !== false ? 1 : 0,
          canMessageCrossOrg: options.canMessageCrossOrg ? 1 : 0,
          grantedBy: actorUserId,
          grantedByLabel: actorLabel,
          revokedBy: null,
          revokedAt: null,
          expiresAt: options.expiresAt || null,
          createdAt: now,
          updatedAt: now,
        };
        this.db.messagingEntitlements.unshift(ent);
      }

      this.recordMessagingAudit({
        organisationId: targetOrgId,
        actorUserId,
        targetUserId,
        eventType: 'ENTITLEMENT_ENABLED',
        summary: `Enabled internal messaging for ${this.getUserDisplayName(targetUserId)} in ${org.name}`,
        metadata: { actorLabel, expiresAt: options.expiresAt || null },
      });
      return { type: 'entitlement', record: ent };
    }

    // User is external to targetOrg -> explicitly record grant, granting admin, org scope & expiry
    const grant = {
      id: `mgrant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      organisationId: targetOrgId,
      granteeUserId: targetUserId,
      targetUserId: null,
      grantType: userOrgIds.length > 0 ? 'cross_org' : 'external_user',
      scope: userOrgIds.length > 0 ? 'cross_org' : 'organisation',
      centreId: null,
      departmentId: null,
      status: 'active',
      grantedBy: actorUserId,
      grantedByLabel: actorLabel,
      revokedBy: null,
      revokedAt: null,
      reason: options.reason || 'External registered specialist granted organisation messaging access',
      expiresAt: options.expiresAt || null,
      createdAt: now,
    };
    this.db.messagingAccessGrants.unshift(grant);

    this.recordMessagingAudit({
      organisationId: targetOrgId,
      actorUserId,
      targetUserId,
      eventType: 'EXTERNAL_GRANT_CREATED',
      summary: `Granted messaging access to external registered user ${this.getUserDisplayName(targetUserId)} for ${org.name}`,
      metadata: { grantId: grant.id, scope: grant.scope, grantedBy: actorLabel, expiresAt: grant.expiresAt },
    });

    return { type: 'grant', record: grant };
  }

  public adminRevokeUserMessaging(
    actorUserId: string,
    isSuperadmin: boolean,
    targetUserId: string,
    targetOrgId?: string,
    reason: string = 'Revoked by administrator'
  ) {
    const now = this.nowIso();
    let changed = 0;
    let resolvedOrg = targetOrgId || 'org-prasad-netralaya';

    for (const ent of this.db.messagingEntitlements) {
      if (ent.userId === targetUserId && (!targetOrgId || isSuperadmin || ent.organisationId === targetOrgId)) {
        ent.status = 'revoked';
        ent.revokedBy = actorUserId;
        ent.revokedAt = now;
        ent.updatedAt = now;
        resolvedOrg = ent.organisationId;
        changed++;
      }
    }

    for (const grant of this.db.messagingAccessGrants) {
      if (grant.granteeUserId === targetUserId && grant.status === 'active' && (!targetOrgId || isSuperadmin || grant.organisationId === targetOrgId)) {
        grant.status = 'revoked';
        grant.revokedBy = actorUserId;
        grant.revokedAt = now;
        resolvedOrg = grant.organisationId;
        changed++;
      }
    }

    // Immediate disconnection of active SSE / WebSocket streams!
    const terminatedConnections = this.revokeActiveConnectionsForUsers([targetUserId], reason);

    this.recordMessagingAudit({
      organisationId: resolvedOrg,
      actorUserId,
      targetUserId,
      eventType: 'MESSAGING_ACCESS_REVOKED',
      summary: `Revoked messaging access for ${this.getUserDisplayName(targetUserId)} (${terminatedConnections} active streams closed)`,
      metadata: { reason, recordsUpdated: changed, terminatedConnections },
    });

    return { success: true, recordsUpdated: changed, terminatedConnections };
  }

  public adminUpdatePolicy(
    actorUserId: string,
    isSuperadmin: boolean,
    targetScopeOrgId: string, // 'GLOBAL' or orgId
    updates: Partial<MessagingPolicy>
  ): MessagingPolicy {
    if (targetScopeOrgId === 'GLOBAL' && !isSuperadmin) {
      throw new MessagingError('Only Platform Super Admin may modify global messaging policy', 403);
    }

    if (targetScopeOrgId === 'GLOBAL') {
      this.getGlobalPolicy();
    } else {
      this.getOrgPolicy(targetScopeOrgId);
    }

    const raw = this.db.messagingPolicies.find(p => p.organisationId === targetScopeOrgId)!;
    const wasEnabled = Boolean(raw.messagingEnabled);

    if (updates.messagingEnabled !== undefined) raw.messagingEnabled = updates.messagingEnabled ? 1 : 0;
    if (updates.crossOrgEnabled !== undefined) raw.crossOrgEnabled = updates.crossOrgEnabled ? 1 : 0;
    if (updates.allowGroupCreation !== undefined) raw.allowGroupCreation = updates.allowGroupCreation ? 1 : 0;
    if (updates.autoGrantNewStaff !== undefined) raw.autoGrantNewStaff = updates.autoGrantNewStaff ? 1 : 0;
    if (updates.allowedCrossOrgIds !== undefined) raw.allowedCrossOrgIdsJson = JSON.stringify(updates.allowedCrossOrgIds);
    if (updates.editWindowSeconds !== undefined) raw.editWindowSeconds = Number(updates.editWindowSeconds);
    if (updates.retentionDays !== undefined) raw.retentionDays = Number(updates.retentionDays);
    if (updates.attachmentRetentionDays !== undefined) raw.attachmentRetentionDays = Number(updates.attachmentRetentionDays);
    if (updates.maxAttachmentSizeBytes !== undefined) raw.maxAttachmentSizeBytes = Number(updates.maxAttachmentSizeBytes);
    if (updates.allowedMimeTypes !== undefined) raw.allowedMimeTypesJson = JSON.stringify(updates.allowedMimeTypes);
    if (updates.rateLimitPerMinute !== undefined) raw.rateLimitPerMinute = Number(updates.rateLimitPerMinute);
    raw.updatedBy = actorUserId;
    raw.updatedAt = this.nowIso();

    // If messaging was disabled for org or globally, terminate active real-time streams immediately!
    if (wasEnabled && !Boolean(raw.messagingEnabled)) {
      const targetUserIds =
        targetScopeOrgId === 'GLOBAL'
          ? this.db.users.map(u => u.id)
          : Array.from(this.subscribers.values())
              .filter(s => s.organisationId === targetScopeOrgId || this.getUserActiveOrgIds(s.userId).includes(targetScopeOrgId))
              .map(s => s.userId);
      this.revokeActiveConnectionsForUsers(targetUserIds, `Messaging disabled for ${targetScopeOrgId}`);
    }

    this.recordMessagingAudit({
      organisationId: targetScopeOrgId,
      actorUserId,
      eventType: 'POLICY_UPDATED',
      summary: `Updated messaging policy for ${targetScopeOrgId}`,
      metadata: updates,
    });

    return this.hydratePolicy(raw);
  }

  public adminGetGovernanceOverview(activeOrgId: string | undefined, isSuperadmin: boolean) {
    const orgId = activeOrgId || 'org-prasad-netralaya';
    const globalPolicy = this.getGlobalPolicy();
    const orgPolicy = this.getOrgPolicy(orgId);

    const orgMessages = this.db.messages.filter(m => isSuperadmin || m.organisationId === orgId);
    const orgConvs = this.db.conversations.filter(c => isSuperadmin || c.organisationId === orgId);
    const orgAttachments = this.db.messageAttachments.filter(a => isSuperadmin || a.organisationId === orgId);
    const groupsSummary = orgConvs
      .filter(c => c.type === 'group')
      .map(c => ({
        id: c.id,
        name: c.name,
        description: c.description,
        scopeType: c.scopeType,
        isCrossOrg: Boolean(c.isCrossOrg),
        isArchived: Boolean(c.isArchived),
        memberCount: this.db.conversationMembers.filter(cm => cm.conversationId === c.id && !cm.leftAt).length,
        createdAt: c.createdAt,
        lastMessageAt: c.lastMessageAt,
      }));

    return {
      globalPolicy,
      orgPolicy,
      stats: {
        activeStreams: this.subscribers.size,
        totalConversations: orgConvs.length,
        totalGroups: groupsSummary.length,
        totalMessages: orgMessages.length,
        totalAttachments: orgAttachments.length,
        activeEntitlements: this.db.messagingEntitlements.filter(e => e.status === 'enabled' && (isSuperadmin || e.organisationId === orgId)).length,
        activeExternalGrants: this.db.messagingAccessGrants.filter(g => g.status === 'active' && (isSuperadmin || g.organisationId === orgId)).length,
        abuseReportsCount: this.db.messagingAbuseReports.filter(r => r.status === 'open').length,
      },
      groups: groupsSummary,
      auditEvents: this.db.messagingAuditEvents.filter(a => isSuperadmin || a.organisationId === orgId).slice(0, 100),
      abuseReports: this.db.messagingAbuseReports.filter(r => isSuperadmin || r.organisationId === orgId),
    };
  }

  public reportAbuse(callerUserId: string, activeOrgId: string | undefined, input: { conversationId: string; messageId?: string; reason: string }) {
    const { conv } = this.assertConversationMembership(callerUserId, input.conversationId, activeOrgId);
    const report = {
      id: `abuse-${Date.now()}`,
      organisationId: conv.organisationId,
      reportedBy: callerUserId,
      reportedByName: this.getUserDisplayName(callerUserId),
      conversationId: input.conversationId,
      messageId: input.messageId || null,
      reason: input.reason,
      status: 'open',
      createdAt: this.nowIso(),
    };
    this.db.messagingAbuseReports.unshift(report);
    this.recordMessagingAudit({
      organisationId: conv.organisationId,
      actorUserId: callerUserId,
      conversationId: input.conversationId,
      eventType: 'ABUSE_REPORTED',
      summary: `Staff member submitted abuse/safety report (${input.reason})`,
    });
    return report;
  }

  public purgeExpiredData(actorUserId: string, organisationId: string): { purgedAttachments: number } {
    const now = Date.now();
    let purgedAttachments = 0;
    this.db.messageAttachments = this.db.messageAttachments.filter(a => {
      if (a.organisationId === organisationId && new Date(a.retentionExpiresAt).getTime() <= now) {
        purgedAttachments++;
        return false;
      }
      return true;
    });
    this.recordMessagingAudit({
      organisationId,
      actorUserId,
      eventType: 'RETENTION_PURGE',
      summary: `Executed retention policy purge (${purgedAttachments} expired attachments removed)`,
    });
    return { purgedAttachments };
  }
}
