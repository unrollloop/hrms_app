import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { modernAlert } from './ModernAlertModal';

type ApiFetchFn = <T = any>(path: string, init?: RequestInit) => Promise<T>;

export const MobileMyAttendanceSection: React.FC<{
  apiFetch: ApiFetchFn;
  myMembershipId?: string;
}> = ({ apiFetch, myMembershipId }) => {
  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [summaries, setSummaries] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sums, evts, lvs, hols] = await Promise.all([
        apiFetch<any[]>('/api/v1/attendance/summaries').catch(() => []),
        apiFetch<any[]>('/api/v1/attendance/events').catch(() => []),
        apiFetch<any[]>('/api/v1/leave/requests').catch(() => []),
        apiFetch<any[]>('/api/v1/holidays').catch(() => []),
      ]);
      const filterMine = (arr: any[]) =>
        !myMembershipId ? arr : arr.filter(r => !r.membershipId || r.membershipId === myMembershipId);
      setSummaries(filterMine(Array.isArray(sums) ? sums : []));
      setEvents(Array.isArray(evts) ? evts : []);
      setLeaves(filterMine(Array.isArray(lvs) ? lvs : []));
      setHolidays(Array.isArray(hols) ? hols : []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, myMembershipId]);

  useEffect(() => {
    void load();
  }, [load]);

  const base = new Date();
  const viewDate = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1);
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = viewDate.getDay();
  const monthLabel = viewDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const summaryByDate = new Map<string, any>();
  for (const s of summaries) {
    const d = s.workDate || s.date;
    if (d) summaryByDate.set(d, s);
  }
  const holidayByDate = new Map<string, any>();
  for (const h of holidays) {
    const d = h.date || h.holidayDate;
    if (d) holidayByDate.set(d, h);
  }
  const isLeaveDay = (iso: string) =>
    leaves.find(
      l =>
        l.status === 'approved' &&
        l.startDate &&
        l.endDate &&
        iso >= String(l.startDate).slice(0, 10) &&
        iso <= String(l.endDate).slice(0, 10)
    );

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const selectedSummary = summaryByDate.get(selectedDate);
  const selectedHoliday = holidayByDate.get(selectedDate);
  const selectedLeave = isLeaveDay(selectedDate);
  const selectedEvents = events.filter(e =>
    String(e.eventTimestamp || e.serverTimestamp || e.createdAt || '').startsWith(selectedDate)
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <TouchableOpacity style={styles.refreshBtn} onPress={() => setMonthOffset(m => m - 1)}>
            <Text style={styles.refreshText}>◀ Prev</Text>
          </TouchableOpacity>
          <Text style={styles.heading}>{monthLabel}</Text>
          <TouchableOpacity style={styles.refreshBtn} onPress={() => setMonthOffset(m => m + 1)}>
            <Text style={styles.refreshText}>Next ▶</Text>
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {[
            { label: 'Present', color: '#059669' },
            { label: 'Half/Late', color: '#D97706' },
            { label: 'Leave', color: '#2563EB' },
            { label: 'Holiday', color: '#7C3AED' },
            { label: 'Absent', color: '#DC2626' },
          ].map(lg => (
            <View key={lg.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: lg.color }} />
              <Text style={{ fontSize: 10.5, color: '#475569', fontWeight: '700' }}>{lg.label}</Text>
            </View>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginVertical: 20 }} color="#4F46E5" />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, idx) => (
              <View key={idx} style={{ width: '14.28%', alignItems: 'center', paddingBottom: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#64748B' }}>{wd}</Text>
              </View>
            ))}
            {cells.map((day, idx) => {
              if (!day) return <View key={`empty-${idx}`} style={{ width: '14.28%', height: 42 }} />;
              const iso = `${year}-${pad2(month + 1)}-${pad2(day)}`;
              const sum = summaryByDate.get(iso);
              const hol = holidayByDate.get(iso);
              const lv = isLeaveDay(iso);
              const st = String(sum?.status || '').toLowerCase();
              let dotColor: string | null = null;
              if (st === 'present' || st === 'verified') dotColor = '#059669';
              else if (st === 'half_day' || st === 'late') dotColor = '#D97706';
              else if (st === 'absent') dotColor = '#DC2626';
              else if (lv) dotColor = '#2563EB';
              else if (hol) dotColor = '#7C3AED';
              const isSelected = iso === selectedDate;
              return (
                <TouchableOpacity
                  key={iso}
                  onPress={() => setSelectedDate(iso)}
                  style={{
                    width: '14.28%',
                    height: 42,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 10,
                    backgroundColor: isSelected ? '#4F46E5' : 'transparent',
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '700', color: isSelected ? '#FFFFFF' : '#0F172A' }}>
                    {day}
                  </Text>
                  {dotColor ? (
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: isSelected ? '#FFFFFF' : dotColor,
                        marginTop: 2,
                      }}
                    />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.heading}>Details for {selectedDate}</Text>
        {selectedHoliday ? (
          <Text style={[styles.itemSub, { color: '#6D28D9', fontWeight: '700' }]}>
            Holiday: {selectedHoliday.name || selectedHoliday.title}
          </Text>
        ) : null}
        {selectedLeave ? (
          <Text style={[styles.itemSub, { color: '#1D4ED8', fontWeight: '700' }]}>
            Approved Leave: {selectedLeave.leaveTypeCode || selectedLeave.leaveType} ({selectedLeave.reason})
          </Text>
        ) : null}
        {selectedSummary ? (
          <View style={[styles.itemCard, { marginTop: 8 }]}>
            <Text style={styles.itemTitle}>
              Status: {String(selectedSummary.status || 'present').toUpperCase()}
            </Text>
            <Text style={styles.itemSub}>
              Worked: {selectedSummary.workedMinutes ?? 0} mins • OT: {selectedSummary.overtimeMinutes ?? 0} mins
            </Text>
            <Text style={styles.itemMeta}>
              In: {selectedSummary.firstInAt ? new Date(selectedSummary.firstInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'} • Out:{' '}
              {selectedSummary.lastOutAt ? new Date(selectedSummary.lastOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
            </Text>
          </View>
        ) : !selectedHoliday && !selectedLeave ? (
          <Text style={styles.muted}>No attendance summary recorded for this date.</Text>
        ) : null}

        {selectedEvents.length > 0 ? (
          <View style={{ gap: 6, marginTop: 10 }}>
            <Text style={styles.label}>Punches on {selectedDate}</Text>
            {selectedEvents.map(ev => (
              <View key={ev.id} style={styles.itemCard}>
                <Text style={styles.itemTitle}>
                  {String(ev.eventType || '').replace(/_/g, ' ').toUpperCase()} ({ev.status})
                </Text>
                <Text style={styles.itemMeta}>
                  {new Date(ev.eventTimestamp || ev.serverTimestamp || ev.createdAt).toLocaleTimeString()} • {ev.centreName || 'Campus'}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
};

export const MobileLiveStreamSection: React.FC<{
  apiFetch: ApiFetchFn;
  isSuperAdmin?: boolean;
}> = ({ apiFetch, isSuperAdmin = false }) => {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selfieModal, setSelfieModal] = useState<any | null>(null);
  const [loadingSelfie, setLoadingSelfie] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any[]>('/api/v1/attendance/events');
      setEvents(Array.isArray(res) ? res : []);
    } catch (err: any) {
      modernAlert('Load Error', err?.message || 'Unable to load attendance live stream');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MaterialCommunityIcons name="access-point" size={20} color="#0284C7" />
          <Text style={styles.heading}>Live Attendance Stream ({events.length})</Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={() => void load()}>
          <MaterialCommunityIcons name="refresh" size={16} color="#334155" />
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginVertical: 18 }} color="#4F46E5" />
      ) : events.length === 0 ? (
        <Text style={styles.muted}>No attendance punch events recorded yet.</Text>
      ) : (
        <View style={{ gap: 10, marginTop: 10 }}>
          {events.slice(0, 40).map(ev => {
            const accepted = ev.status === 'accepted';
            return (
              <View key={ev.id} style={styles.itemCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.itemTitle}>{ev.employeeName || ev.membershipId || 'Staff'}</Text>
                  <View style={[styles.badge, accepted ? styles.badgeGreen : styles.badgeRed]}>
                    <Text style={[styles.badgeText, { color: accepted ? '#065F46' : '#991B1B' }]}>
                      {String(ev.status || '').toUpperCase()}
                    </Text>
                  </View>
                </View>
                <Text style={styles.itemSub}>
                  {String(ev.eventType || '').replace(/_/g, ' ').toUpperCase()} • {ev.source || 'mobile'} •{' '}
                  {ev.recordedAt ? new Date(ev.recordedAt).toLocaleString() : '—'}
                </Text>
                {ev.calculatedDistance !== undefined ? (
                  <Text style={styles.itemMeta}>
                    Distance: {Math.round(Number(ev.calculatedDistance))}m
                    {ev.centreName ? ` • ${ev.centreName}` : ''}
                  </Text>
                ) : null}
                {isSuperAdmin && ev.selfieUrl ? (
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: '#4F46E5', alignSelf: 'flex-start', marginTop: 8 }]}
                    disabled={loadingSelfie}
                    onPress={async () => {
                      setLoadingSelfie(true);
                      try {
                        const data = await apiFetch<any>(`/api/v1/platform/attendance-selfies/${ev.id}`);
                        setSelfieModal(data);
                      } catch (err: any) {
                        modernAlert(
                          'Selfie Unavailable',
                          err?.message || 'Selfie expired after 7-day retention or not found.'
                        );
                      } finally {
                        setLoadingSelfie(false);
                      }
                    }}
                  >
                    <Text style={styles.smallBtnText}>{loadingSelfie ? 'Loading...' : 'View Selfie'}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <Modal
        visible={Boolean(selfieModal)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSelfieModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.heading}>Captured Attendance Selfie</Text>
            <Text style={[styles.muted, { marginTop: 2, marginBottom: 10 }]}>
              {selfieModal?.employeeName} •{' '}
              {selfieModal?.capturedAt ? new Date(selfieModal.capturedAt).toLocaleString() : ''}
            </Text>
            {selfieModal?.imageData ? (
              <Image
                source={{ uri: selfieModal.imageData }}
                style={{ width: '100%', height: 260, borderRadius: 16, backgroundColor: '#0F172A' }}
                resizeMode="contain"
              />
            ) : null}
            <Text style={[styles.muted, { marginTop: 8 }]}>
              Auto-deletes on {selfieModal?.expiresAt ? new Date(selfieModal.expiresAt).toLocaleDateString() : '—'} (7-day retention)
            </Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 12 }]}
              onPress={() => setSelfieModal(null)}
            >
              <Text style={styles.primaryBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

export const MobileDailyRegisterSection: React.FC<{ apiFetch: ApiFetchFn }> = ({ apiFetch }) => {
  const [summaries, setSummaries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any[]>('/api/v1/attendance/summaries');
      setSummaries(Array.isArray(res) ? res : []);
    } catch (err: any) {
      modernAlert('Load Error', err?.message || 'Unable to load daily register');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <MaterialCommunityIcons name="file-check-outline" size={20} color="#4F46E5" />
          <Text style={styles.heading}>Daily Register ({summaries.length})</Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={() => void load()}>
          <MaterialCommunityIcons name="refresh" size={16} color="#334155" />
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginVertical: 18 }} color="#4F46E5" />
      ) : summaries.length === 0 ? (
        <Text style={styles.muted}>No daily attendance summaries available.</Text>
      ) : (
        <View style={{ gap: 10, marginTop: 10 }}>
          {summaries.slice(0, 50).map(row => (
            <View key={row.id || `${row.membershipId}-${row.workDate}`} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>{row.employeeName || row.membershipId || 'Staff'}</Text>
                <View style={[styles.badge, styles.badgeIndigo]}>
                  <Text style={[styles.badgeText, { color: '#3730A3' }]}>
                    {String(row.status || 'present').toUpperCase()}
                  </Text>
                </View>
              </View>
              <Text style={styles.itemSub}>
                Date: {row.workDate || '—'} • Worked: {row.workedMinutes ?? 0} mins • OT: {row.overtimeMinutes ?? 0} mins
              </Text>
              <Text style={styles.itemMeta}>
                In: {row.firstInAt ? new Date(row.firstInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'} • Out:{' '}
                {row.lastOutAt ? new Date(row.lastOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

export const MobileOvertimeSection: React.FC<{
  apiFetch: ApiFetchFn;
  canApprove: boolean;
}> = ({ apiFetch, canApprove }) => {
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [otDate, setOtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('20:00');
  const [hours, setHours] = useState('2');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reject reason modal
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any[]>('/api/v1/overtime/requests');
      setRequests(Array.isArray(res) ? res : []);
    } catch (err: any) {
      modernAlert('Load Error', err?.message || 'Unable to load overtime requests');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async () => {
    const reqHours = Number(hours);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(otDate.trim()) || !Number.isFinite(reqHours) || reqHours <= 0 || !reason.trim()) {
      modernAlert('Required Fields', 'Enter date (YYYY-MM-DD), valid overtime hours, and reason.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/v1/overtime/requests', {
        method: 'POST',
        body: JSON.stringify({
          date: otDate.trim(),
          dayType: 'weekday',
          actualStartAt: `${otDate.trim()}T${startTime.trim() || '18:00'}:00Z`,
          actualEndAt: `${otDate.trim()}T${endTime.trim() || '20:00'}:00Z`,
          approvedBreakMinutes: 0,
          requestedHours: reqHours,
          reason: reason.trim(),
          saveAsDraft: false,
        }),
      });
      setReason('');
      modernAlert('Overtime Submitted', 'Your overtime claim has been submitted for approval.');
      await load();
    } catch (err: any) {
      modernAlert('Submit Failed', err?.message || 'Could not submit overtime request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (id: string, action: 'approve' | 'reject', note?: string) => {
    setActing(true);
    try {
      await apiFetch(`/api/v1/overtime/requests/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, ...(note ? { note } : {}) }),
      });
      setRejectTarget(null);
      setRejectNote('');
      modernAlert(
        action === 'approve' ? 'Overtime Approved' : 'Overtime Rejected',
        `Overtime claim has been ${action}d.`
      );
      await load();
    } catch (err: any) {
      modernAlert('Action Failed', err?.message || 'Unable to process overtime request');
    } finally {
      setActing(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.heading}>Submit Overtime Claim</Text>
        <View style={{ gap: 8, marginTop: 10 }}>
          <TextInput
            style={styles.input}
            value={otDate}
            onChangeText={setOtDate}
            placeholder="Work Date (YYYY-MM-DD)"
            placeholderTextColor="#94A3B8"
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={startTime}
              onChangeText={setStartTime}
              placeholder="Start (HH:MM)"
              placeholderTextColor="#94A3B8"
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={endTime}
              onChangeText={setEndTime}
              placeholder="End (HH:MM)"
              placeholderTextColor="#94A3B8"
            />
          </View>
          <TextInput
            style={styles.input}
            value={hours}
            onChangeText={setHours}
            keyboardType="numeric"
            placeholder="Overtime Hours (e.g. 2)"
            placeholderTextColor="#94A3B8"
          />
          <TextInput
            style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
            value={reason}
            onChangeText={setReason}
            multiline
            placeholder="Reason for overtime (e.g., extended OT theatre shift)"
            placeholderTextColor="#94A3B8"
          />
          <TouchableOpacity
            style={[styles.primaryBtn, submitting && { opacity: 0.6 }]}
            disabled={submitting}
            onPress={() => void handleSubmit()}
          >
            <Text style={styles.primaryBtnText}>{submitting ? 'Submitting...' : 'Submit Overtime Request'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.heading}>Overtime Requests ({requests.length})</Text>
          <TouchableOpacity style={styles.refreshBtn} onPress={() => void load()}>
            <MaterialCommunityIcons name="refresh" size={16} color="#334155" />
            <Text style={styles.refreshText}>Refresh</Text>
          </TouchableOpacity>
        </View>
        {loading ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color="#4F46E5" />
        ) : requests.length === 0 ? (
          <Text style={styles.muted}>No overtime requests found.</Text>
        ) : (
          <View style={{ gap: 10, marginTop: 10 }}>
            {requests.map(req => {
              const isPending = req.status === 'submitted' || req.status === 'pending' || req.status === 'under_review';
              const displayDate = req.date || req.workDate || '—';
              const displayHours =
                req.approvedHours ?? req.requestedHours ?? req.autoCalculatedHours ?? (req.requestedMinutes ? Math.round((req.requestedMinutes / 60) * 10) / 10 : 0);
              return (
                <View key={req.id} style={styles.itemCard}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.itemTitle}>{req.employeeName || req.membershipId || 'Staff'}</Text>
                    <View
                      style={[
                        styles.badge,
                        req.status === 'approved'
                          ? styles.badgeGreen
                          : req.status === 'rejected'
                          ? styles.badgeRed
                          : styles.badgeAmber,
                      ]}
                    >
                      <Text style={styles.badgeText}>{String(req.status || 'pending').toUpperCase()}</Text>
                    </View>
                  </View>
                  <Text style={styles.itemSub}>
                    Date: {displayDate} • {displayHours} hrs ({Math.round(Number(displayHours) * 60)} mins)
                  </Text>
                  <Text style={styles.itemMeta}>{req.reason}</Text>
                  {canApprove && isPending ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <TouchableOpacity
                        style={[styles.smallBtn, { backgroundColor: '#059669' }]}
                        disabled={acting}
                        onPress={() => void handleDecision(req.id, 'approve')}
                      >
                        <Text style={styles.smallBtnText}>Approve</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallBtn, { backgroundColor: '#DC2626' }]}
                        disabled={acting}
                        onPress={() => {
                          setRejectNote('');
                          setRejectTarget(req);
                        }}
                      >
                        <Text style={styles.smallBtnText}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Reject Reason Modal */}
      <Modal
        visible={Boolean(rejectTarget)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => !acting && setRejectTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.heading}>Reject Overtime Request</Text>
            <Text style={[styles.muted, { marginTop: 4, marginBottom: 10 }]}>
              {rejectTarget?.employeeName || 'Staff'} • {rejectTarget?.date || '—'} ({rejectTarget?.requestedHours ?? 0} hrs)
            </Text>
            <Text style={styles.label}>Rejection Reason (Mandatory)</Text>
            <TextInput
              style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
              value={rejectNote}
              onChangeText={setRejectNote}
              multiline
              placeholder="Enter reason for rejecting this overtime claim..."
              placeholderTextColor="#94A3B8"
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                style={[styles.smallBtn, { flex: 1, backgroundColor: '#E2E8F0', alignItems: 'center', paddingVertical: 11 }]}
                disabled={acting}
                onPress={() => setRejectTarget(null)}
              >
                <Text style={[styles.smallBtnText, { color: '#334155' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallBtn, { flex: 1, backgroundColor: '#DC2626', alignItems: 'center', paddingVertical: 11 }]}
                disabled={acting}
                onPress={() => {
                  if (!rejectNote.trim()) {
                    modernAlert('Reason Required', 'Please enter a rejection reason.');
                    return;
                  }
                  void handleDecision(rejectTarget.id, 'reject', rejectNote.trim());
                }}
              >
                <Text style={styles.smallBtnText}>{acting ? 'Rejecting...' : 'Confirm Reject'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

export const MobileAttendancePoliciesSection: React.FC<{
  apiFetch: ApiFetchFn;
  canEdit: boolean;
}> = ({ apiFetch, canEdit }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [regPolicy, setRegPolicy] = useState<any>({
    approvalMode: 'single',
    approvalStages: ['hr'],
    updatePayrollOnApproval: true,
  });
  const [otPolicy, setOtPolicy] = useState<any>({
    id: '',
    name: 'Standard Hospital OT Policy',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    minDurationMinutes: 30,
    roundingIntervalMinutes: 15,
    roundingMode: 'nearest',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reg, ot] = await Promise.all([
        apiFetch<any>('/api/v1/attendance/regularisation/policy').catch(() => null),
        apiFetch<any>('/api/v1/overtime/policies').catch(() => null),
      ]);
      if (reg) setRegPolicy((prev: any) => ({ ...prev, ...reg }));
      if (ot) {
        const first = Array.isArray(ot) ? ot[0] : ot;
        if (first) setOtPolicy((prev: any) => ({ ...prev, ...first }));
      }
    } catch (err: any) {
      modernAlert('Load Error', err?.message || 'Unable to load attendance policies');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/v1/attendance/regularisation/policy', {
        method: 'PUT',
        body: JSON.stringify({
          approvalMode: regPolicy.approvalMode === 'multi' ? 'multi' : 'single',
          approvalStages: Array.isArray(regPolicy.approvalStages) ? regPolicy.approvalStages : ['hr'],
          updatePayrollOnApproval: Boolean(regPolicy.updatePayrollOnApproval),
        }),
      });
      if (otPolicy.id) {
        await apiFetch(`/api/v1/overtime/policies/${otPolicy.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: otPolicy.name,
            minDurationMinutes: Number(otPolicy.minDurationMinutes) || 30,
            roundingIntervalMinutes: Number(otPolicy.roundingIntervalMinutes) || 15,
          }),
        });
      } else {
        await apiFetch('/api/v1/overtime/policies', {
          method: 'POST',
          body: JSON.stringify({
            name: otPolicy.name || 'Standard Hospital OT Policy',
            effectiveFrom: otPolicy.effectiveFrom || new Date().toISOString().slice(0, 10),
            minDurationMinutes: Number(otPolicy.minDurationMinutes) || 30,
            roundingIntervalMinutes: Number(otPolicy.roundingIntervalMinutes) || 15,
            roundingMode: otPolicy.roundingMode || 'nearest',
          }),
        });
      }
      modernAlert('Policies Saved', 'Attendance regularisation and overtime policies have been updated.');
      await load();
    } catch (err: any) {
      modernAlert('Save Failed', err?.message || 'Could not update attendance policies');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Attendance &amp; Overtime Policies</Text>
      {loading ? (
        <ActivityIndicator style={{ marginVertical: 16 }} color="#4F46E5" />
      ) : (
        <View style={{ gap: 12, marginTop: 10 }}>
          <View style={styles.rowBetween}>
            <Text style={styles.itemTitle}>Multi-Stage Regularisation Approval</Text>
            <Switch
              value={regPolicy.approvalMode === 'multi'}
              disabled={!canEdit}
              onValueChange={v =>
                setRegPolicy((p: any) => ({
                  ...p,
                  approvalMode: v ? 'multi' : 'single',
                  approvalStages: v ? ['hod', 'hr'] : ['hr'],
                }))
              }
            />
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.itemTitle}>Auto-Update Payroll on Approval</Text>
            <Switch
              value={Boolean(regPolicy.updatePayrollOnApproval)}
              disabled={!canEdit}
              onValueChange={v => setRegPolicy((p: any) => ({ ...p, updatePayrollOnApproval: v }))}
            />
          </View>
          <View>
            <Text style={styles.label}>Overtime Minimum Duration (Minutes)</Text>
            <TextInput
              style={styles.input}
              editable={canEdit}
              keyboardType="numeric"
              value={String(otPolicy.minDurationMinutes ?? 30)}
              onChangeText={v => setOtPolicy((p: any) => ({ ...p, minDurationMinutes: Number(v) || 30 }))}
            />
          </View>
          <View>
            <Text style={styles.label}>Overtime Rounding Interval (Minutes)</Text>
            <TextInput
              style={styles.input}
              editable={canEdit}
              keyboardType="numeric"
              value={String(otPolicy.roundingIntervalMinutes ?? 15)}
              onChangeText={v => setOtPolicy((p: any) => ({ ...p, roundingIntervalMinutes: Number(v) || 15 }))}
            />
          </View>
          {canEdit ? (
            <TouchableOpacity
              style={[styles.primaryBtn, saving && { opacity: 0.6 }]}
              disabled={saving}
              onPress={() => void handleSave()}
            >
              <Text style={styles.primaryBtnText}>{saving ? 'Saving...' : 'Save Policies'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heading: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  muted: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 8,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  refreshText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  itemCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  itemTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  itemSub: {
    fontSize: 12,
    color: '#475569',
    marginTop: 4,
  },
  itemMeta: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 3,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeGreen: { backgroundColor: '#DCFCE7' },
  badgeRed: { backgroundColor: '#FEE2E2' },
  badgeAmber: { backgroundColor: '#FEF3C7' },
  badgeIndigo: { backgroundColor: '#E0E7FF' },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
  },
  primaryBtn: {
    backgroundColor: '#4F46E5',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13.5,
  },
  smallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  smallBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
});
