export type NotificationCategory =
  | 'ATTENDANCE'
  | 'ROSTER'
  | 'PAYROLL'
  | 'LEAVE'
  | 'CAMPS'
  | 'CIRCULARS'
  | 'MESSAGES';

export interface NotificationMessage {
  id: string;
  organisationId: string;
  targetType: 'all' | 'department' | 'individual' | 'doctors';
  targetId?: string;
  category?: NotificationCategory;
  deepLink?: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'urgent';
  createdAt: string;
  readCount: number;
  readByUserIds?: string[];
  isRead?: boolean;
}

export function inferNotificationCategory(n: Partial<NotificationMessage>): NotificationCategory {
  if (
    n.category &&
    ['ATTENDANCE', 'ROSTER', 'PAYROLL', 'LEAVE', 'CAMPS', 'CIRCULARS', 'MESSAGES'].includes(
      n.category
    )
  ) {
    return n.category;
  }
  const text = `${n.title || ''} ${n.body || ''}`.toLowerCase();
  if (
    text.includes('attendance') ||
    text.includes('overtime') ||
    text.includes('check-in') ||
    text.includes('check-out') ||
    text.includes('regularisation') ||
    text.includes('geofence')
  ) {
    return 'ATTENDANCE';
  }
  if (text.includes('leave') || text.includes('comp-off')) return 'LEAVE';
  if (text.includes('payroll') || text.includes('salary') || text.includes('payslip')) return 'PAYROLL';
  if (text.includes('roster') || text.includes('shift')) return 'ROSTER';
  if (text.includes('medical camp') || text.includes('camp slot')) return 'CAMPS';
  return 'CIRCULARS';
}

const ALLOWED_DEEP_LINKS = new Set([
  'dashboard',
  'attendance',
  'leave',
  'payroll',
  'rosters',
  'camps',
  'messages',
  'circulars',
  'doctors',
  'doctor-cabins',
  'staff',
  'settings',
  'audit',
]);

export function inferNotificationDeepLink(category: NotificationCategory, explicitDeepLink?: string): string {
  if (explicitDeepLink && ALLOWED_DEEP_LINKS.has(explicitDeepLink)) return explicitDeepLink;
  switch (category) {
    case 'ATTENDANCE':
      return 'attendance';
    case 'LEAVE':
      return 'leave';
    case 'PAYROLL':
      return 'payroll';
    case 'ROSTER':
      return 'rosters';
    case 'CAMPS':
      return 'camps';
    case 'MESSAGES':
      return 'messages';
    default:
      return 'circulars';
  }
}

export class NotificationService {
  private static readonly DEFAULT_NOTIFICATIONS: NotificationMessage[] = [
    {
      id: 'notif-1',
      organisationId: 'org-prasad-netralaya',
      targetType: 'all',
      title: 'NABH Accreditation Audit Next Week',
      body: 'All clinical and administrative departments must ensure patient safety checklists and emergency duty registers are up to date.',
      severity: 'warning',
      createdAt: '2026-11-16T09:00:00Z',
      readCount: 42,
    },
    {
      id: 'notif-2',
      organisationId: 'org-prasad-netralaya',
      targetType: 'doctors',
      title: 'New OT Laser Surgical Suite Operational',
      body: 'The upgraded femtosecond laser unit in OT 2 is calibrated and ready for cataract procedures starting tomorrow morning.',
      severity: 'info',
      createdAt: '2026-11-16T14:30:00Z',
      readCount: 18,
    },
    {
      id: 'notif-sun-1',
      organisationId: 'org-sunrise-hospital',
      targetType: 'all',
      title: 'Sunrise Mangalore Cardiac ICU & Trauma Audit',
      body: 'Q4 multispeciality emergency response readiness inspection scheduled for Sunrise City Centre.',
      severity: 'warning',
      createdAt: '2026-11-17T09:15:00Z',
      readCount: 12,
    },
    {
      id: 'notif-sun-2',
      organisationId: 'org-sunrise-hospital',
      targetType: 'doctors',
      title: 'Visiting Specialist OPD Slot Schedule Updated',
      body: 'Suite 202 visiting ophthalmology clinic runs every Tuesday and Thursday morning at Balmatta Road.',
      severity: 'info',
      createdAt: '2026-11-17T11:30:00Z',
      readCount: 7,
    },
  ];

  private fallbackNotifications: NotificationMessage[] = NotificationService.DEFAULT_NOTIFICATIONS.map(n => ({ ...n }));

  constructor(private db?: { notifications: any[] }) {
    if (this.db && this.db.notifications.length === 0) {
      this.db.notifications.push(...NotificationService.DEFAULT_NOTIFICATIONS.map(n => ({ ...n })));
    }
  }

  private get notifications(): NotificationMessage[] {
    return this.db ? this.db.notifications : this.fallbackNotifications;
  }

  public getNotifications(organisationId: string, userId?: string): NotificationMessage[] {
    const callerPerson = userId && this.db?.persons ? this.db.persons.find((p: any) => p.userId === userId) : undefined;
    const callerMembershipIds = new Set<string>(
      callerPerson && this.db?.memberships
        ? this.db.memberships
            .filter((m: any) => m.organisationId === organisationId && m.personId === callerPerson.id)
            .map((m: any) => m.id)
        : []
    );
    return this.notifications
      .filter((n: any) => {
        if (n.organisationId !== organisationId) return false;
        if (n.targetType === 'individual' && userId) {
          if (n.targetUserId && n.targetUserId === userId) return true;
          if (n.targetMembershipId && callerMembershipIds.has(n.targetMembershipId)) return true;
          if (n.targetUserId || n.targetMembershipId) return false;
        }
        return true;
      })
      .map(n => {
        const category = inferNotificationCategory(n);
        const deepLink = inferNotificationDeepLink(category, n.deepLink);
        const isRead = Boolean(userId && Array.isArray(n.readByUserIds) && n.readByUserIds.includes(userId));
        return {
          ...n,
          category,
          deepLink,
          isRead,
        };
      });
  }

  public createNotification(input: Omit<NotificationMessage, 'id' | 'createdAt' | 'readCount'>): NotificationMessage {
    const category = inferNotificationCategory(input);
    const deepLink = inferNotificationDeepLink(category, input.deepLink);
    const notif: NotificationMessage = {
      ...input,
      category,
      deepLink,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: new Date().toISOString(),
      readCount: 0,
      readByUserIds: [],
    };
    this.notifications.unshift(notif);
    return notif;
  }

  public markAsRead(organisationId: string, notificationId: string, userId: string): boolean {
    const notif = this.notifications.find(
      n => n.organisationId === organisationId && n.id === notificationId
    );
    if (!notif) return false;
    if (!Array.isArray(notif.readByUserIds)) notif.readByUserIds = [];
    if (userId && !notif.readByUserIds.includes(userId)) {
      notif.readByUserIds.push(userId);
      notif.readCount = (notif.readCount || 0) + 1;
    }
    return true;
  }

  public markAllAsRead(organisationId: string, userId: string): number {
    let count = 0;
    for (const notif of this.notifications) {
      if (notif.organisationId !== organisationId) continue;
      if (!Array.isArray(notif.readByUserIds)) notif.readByUserIds = [];
      if (userId && !notif.readByUserIds.includes(userId)) {
        notif.readByUserIds.push(userId);
        notif.readCount = (notif.readCount || 0) + 1;
        count += 1;
      }
    }
    return count;
  }
}
