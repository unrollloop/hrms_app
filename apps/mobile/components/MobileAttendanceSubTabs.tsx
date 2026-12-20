import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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

export const MobileLiveStreamSection: React.FC<{ apiFetch: ApiFetchFn }> = ({ apiFetch }) => {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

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
              </View>
            );
          })}
        </View>
      )}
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
  const [workDate, setWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [hours, setHours] = useState('2');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
    const mins = Math.round(Number(hours) * 60);
    if (!workDate.trim() || !Number.isFinite(mins) || mins <= 0 || !reason.trim()) {
      modernAlert('Required Fields', 'Enter work date (YYYY-MM-DD), valid overtime hours, and reason.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/v1/overtime/requests', {
        method: 'POST',
        body: JSON.stringify({
          workDate: workDate.trim(),
          requestedMinutes: mins,
          reason: reason.trim(),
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

  const handleDecision = async (id: string, action: 'approve' | 'reject') => {
    try {
      await apiFetch(`/api/v1/overtime/requests/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      modernAlert(
        action === 'approve' ? 'Overtime Approved' : 'Overtime Rejected',
        `Overtime claim has been ${action}d.`
      );
      await load();
    } catch (err: any) {
      modernAlert('Action Failed', err?.message || 'Unable to process overtime request');
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.heading}>Submit Overtime Claim</Text>
        <View style={{ gap: 8, marginTop: 10 }}>
          <TextInput
            style={styles.input}
            value={workDate}
            onChangeText={setWorkDate}
            placeholder="Work Date (YYYY-MM-DD)"
            placeholderTextColor="#94A3B8"
          />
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
                    Date: {req.workDate} • {Math.round((req.requestedMinutes || 0) / 60 * 10) / 10} hrs ({req.requestedMinutes || 0} mins)
                  </Text>
                  <Text style={styles.itemMeta}>{req.reason}</Text>
                  {canApprove && isPending ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <TouchableOpacity
                        style={[styles.smallBtn, { backgroundColor: '#059669' }]}
                        onPress={() => void handleDecision(req.id, 'approve')}
                      >
                        <Text style={styles.smallBtnText}>Approve</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.smallBtn, { backgroundColor: '#DC2626' }]}
                        onPress={() => void handleDecision(req.id, 'reject')}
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
    allowSelfService: true,
    monthlyLimit: 4,
    windowDays: 7,
  });
  const [otPolicy, setOtPolicy] = useState<any>({
    dailyThresholdMinutes: 480,
    multiplier: 1.5,
    requirePreApproval: true,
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
      await Promise.all([
        apiFetch('/api/v1/attendance/regularisation/policy', {
          method: 'PUT',
          body: JSON.stringify(regPolicy),
        }),
        apiFetch('/api/v1/overtime/policies', {
          method: 'PUT',
          body: JSON.stringify(otPolicy),
        }),
      ]);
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
            <Text style={styles.itemTitle}>Allow Self-Service Missed Attendance</Text>
            <Switch
              value={Boolean(regPolicy.allowSelfService)}
              disabled={!canEdit}
              onValueChange={v => setRegPolicy((p: any) => ({ ...p, allowSelfService: v }))}
            />
          </View>
          <View>
            <Text style={styles.label}>Monthly Regularisation Limit</Text>
            <TextInput
              style={styles.input}
              editable={canEdit}
              keyboardType="numeric"
              value={String(regPolicy.monthlyLimit ?? 4)}
              onChangeText={v => setRegPolicy((p: any) => ({ ...p, monthlyLimit: Number(v) || 0 }))}
            />
          </View>
          <View>
            <Text style={styles.label}>Overtime Daily Threshold (Minutes)</Text>
            <TextInput
              style={styles.input}
              editable={canEdit}
              keyboardType="numeric"
              value={String(otPolicy.dailyThresholdMinutes ?? 480)}
              onChangeText={v => setOtPolicy((p: any) => ({ ...p, dailyThresholdMinutes: Number(v) || 480 }))}
            />
          </View>
          <View>
            <Text style={styles.label}>Overtime Pay Multiplier (e.g. 1.5x or 2.0x)</Text>
            <TextInput
              style={styles.input}
              editable={canEdit}
              keyboardType="numeric"
              value={String(otPolicy.multiplier ?? 1.5)}
              onChangeText={v => setOtPolicy((p: any) => ({ ...p, multiplier: Number(v) || 1.5 }))}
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
});
