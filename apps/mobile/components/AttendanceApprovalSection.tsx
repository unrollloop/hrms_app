import React, { useCallback, useEffect, useState } from 'react';
import { modernAlert } from './ModernAlertModal';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  ToastAndroid,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NativeButton, NativeCard, NativeChip, THEME } from './NativeUI';

interface AttendanceApprovalSectionProps {
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  orgName: string;
  myMembershipId?: string;
  canApprove: boolean;
  employees: any[];
  openRequestTrigger?: number;
  onChanged?: () => Promise<void>;
}

const showToast = (msg: string) => {
  if (Platform.OS === 'android') {
    ToastAndroid.show(msg, ToastAndroid.SHORT);
  }
};

export const AttendanceApprovalSection: React.FC<AttendanceApprovalSectionProps> = ({
  apiFetch,
  orgName,
  myMembershipId,
  canApprove,
  employees,
  openRequestTrigger = 0,
  onChanged,
}) => {
  const [requests, setRequests] = useState<any[]>([]);
  const [policy, setPolicy] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Request Modal State
  const [showModal, setShowModal] = useState(false);
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().slice(0, 10));
  const [missedEvent, setMissedEvent] = useState<'check_in' | 'check_out' | 'both'>('check_out');
  const [checkInTime, setCheckInTime] = useState('09:00');
  const [checkOutTime, setCheckOutTime] = useState('17:30');
  const [reason, setReason] = useState('');
  const [approverMessage, setApproverMessage] = useState('');
  const [initiatedByAdmin, setInitiatedByAdmin] = useState(false);
  const [autoApproveOnAdminInitiate, setAutoApproveOnAdminInitiate] = useState(false);
  const [targetMembershipId, setTargetMembershipId] = useState(myMembershipId || '');
  const [submitting, setSubmitting] = useState(false);

  // Action Note Modal (for Reject / Clarification)
  const [actionTarget, setActionTarget] = useState<{ item: any; action: 'approve' | 'reject' | 'request_clarification' } | null>(null);
  const [actionNote, setActionNote] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, pol] = await Promise.all([
        apiFetch<any[]>('/api/v1/attendance/regularisation/requests').catch(() => []),
        apiFetch<any>('/api/v1/attendance/regularisation/policy').catch(() => null),
      ]);
      setRequests(Array.isArray(reqs) ? reqs : []);
      setPolicy(pol);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (openRequestTrigger > 0) {
      setShowModal(true);
    }
  }, [openRequestTrigger]);

  const effectiveMemId = targetMembershipId || myMembershipId || employees[0]?.membershipId || '';

  const handleSubmitRequest = async (saveAsDraft: boolean) => {
    if (!reason.trim()) {
      modernAlert('Reason Required', 'Please enter a valid clinical or operational reason.');
      return;
    }
    setSubmitting(true);
    try {
      const requestedCheckInAt =
        missedEvent === 'check_in' || missedEvent === 'both'
          ? `${attendanceDate}T${checkInTime}:00Z`
          : undefined;
      const requestedCheckOutAt =
        missedEvent === 'check_out' || missedEvent === 'both'
          ? `${attendanceDate}T${checkOutTime}:00Z`
          : undefined;

      await apiFetch('/api/v1/attendance/regularisation/requests', {
        method: 'POST',
        body: JSON.stringify({
          membershipId: effectiveMemId,
          attendanceDate,
          missedEvent,
          requestedCheckInAt,
          requestedCheckOutAt,
          reason: reason.trim(),
          approverMessage: approverMessage.trim() || undefined,
          saveAsDraft,
          initiatedByAdmin: canApprove && initiatedByAdmin,
          autoApproveOnAdminInitiate: canApprove && initiatedByAdmin && autoApproveOnAdminInitiate,
        }),
      });
      setShowModal(false);
      setReason('');
      setApproverMessage('');
      showToast(saveAsDraft ? 'Saved attendance draft' : 'Attendance approval request submitted');
      await loadRequests();
      if (onChanged) await onChanged();
    } catch (err: any) {
      modernAlert('Submission Rejected', err?.message || 'Unable to submit missed attendance request.');
    } finally {
      setSubmitting(false);
    }
  };

  const executeApprovalAction = async () => {
    if (!actionTarget) return;
    const { item, action } = actionTarget;
    if ((action === 'reject' || action === 'request_clarification') && !actionNote.trim()) {
      modernAlert('Note Required', 'Please enter a brief explanation for rejection or clarification.');
      return;
    }
    try {
      await apiFetch(`/api/v1/attendance/regularisation/requests/${item.id}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          comment: actionNote.trim() || `${action} via Prasad Netralaya Android`,
          rejectionReason: action === 'reject' ? actionNote.trim() : undefined,
          clarificationNote: action === 'request_clarification' ? actionNote.trim() : undefined,
        }),
      });
      setActionTarget(null);
      setActionNote('');
      showToast(`Request ${action.replace(/_/g, ' ')}`);
      await loadRequests();
      if (onChanged) await onChanged();
    } catch (err: any) {
      modernAlert('Action Denied', err?.message || 'Unable to complete approval action.');
    }
  };

  const filteredRequests = requests.filter(r =>
    statusFilter === 'all' ? true : r.status === statusFilter
  );

  const getStatusColors = (status: string) => {
    if (status === 'approved') return { bg: THEME.emeraldSoft, fg: THEME.emeraldDark };
    if (status === 'rejected') return { bg: THEME.roseSoft, fg: '#BE123C' };
    if (status === 'clarification_required') return { bg: THEME.amberSoft, fg: THEME.amberDark };
    return { bg: THEME.primarySoft, fg: THEME.primary };
  };

  return (
    <View style={{ gap: 12 }}>
      <NativeCard>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <MaterialCommunityIcons name="clock-check-outline" size={18} color={THEME.primary} />
              <Text style={styles.heading}>Attendance Regularisation & Approval</Text>
            </View>
            <Text style={styles.subText}>
              Workflow: {policy?.approvalMode === 'multi' ? 'Multi-stage' : 'One-stage'} (
              {(policy?.approvalStages || ['hr']).map((s: string) => s.replace(/_/g, ' ')).join(' -> ')})
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <NativeButton
              label="Request Attendance Approval"
              icon="clock-edit-outline"
              variant="primary"
              onPress={() => setShowModal(true)}
            />
          </View>
          <NativeButton
            label="Refresh"
            icon="refresh"
            variant="outline"
            compact
            loading={loading}
            onPress={() => void loadRequests()}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {[
            { key: 'all', label: `All (${requests.length})` },
            { key: 'submitted', label: 'Submitted' },
            { key: 'under_review', label: 'Under Review' },
            { key: 'approved', label: 'Approved' },
            { key: 'rejected', label: 'Rejected' },
          ].map(f => (
            <NativeChip
              key={f.key}
              label={f.label}
              active={statusFilter === f.key}
              onPress={() => setStatusFilter(f.key)}
            />
          ))}
        </ScrollView>

        {loading && requests.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 16 }} color={THEME.primary} />
        ) : filteredRequests.length === 0 ? (
          <Text style={[styles.subText, { marginTop: 10 }]}>
            No attendance regularisation requests found for this filter.
          </Text>
        ) : (
          <View style={{ gap: 10, marginTop: 8 }}>
            {filteredRequests.map(req => {
              const sc = getStatusColors(req.status);
              const isSelf = req.membershipId === myMembershipId;
              const isPendingState = ['submitted', 'under_review', 'clarification_required'].includes(
                req.status
              );
              return (
                <View key={req.id} style={styles.reqItem}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reqTitle}>
                        {req.employeeName || 'Staff'} • {req.attendanceDate}
                      </Text>
                      <Text style={styles.subText}>
                        Missed: {String(req.missedEvent || 'check_out').replace(/_/g, ' ').toUpperCase()}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: sc.fg }]}>
                        {String(req.status || 'submitted').replace(/_/g, ' ').toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.reasonText}>{req.reason}</Text>

                  {canApprove && isPendingState && !isSelf && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                      <NativeButton
                        label="Approve"
                        icon="check"
                        variant="emerald"
                        compact
                        onPress={() => {
                          setActionNote('');
                          setActionTarget({ item: req, action: 'approve' });
                        }}
                      />
                      <NativeButton
                        label="Clarify"
                        icon="message-question-outline"
                        variant="outline"
                        compact
                        onPress={() => {
                          setActionNote('');
                          setActionTarget({ item: req, action: 'request_clarification' });
                        }}
                      />
                      <NativeButton
                        label="Reject"
                        icon="close"
                        variant="danger"
                        compact
                        onPress={() => {
                          setActionNote('');
                          setActionTarget({ item: req, action: 'reject' });
                        }}
                      />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </NativeCard>

      {/* REQUEST ATTENDANCE APPROVAL MODAL */}
      <Modal visible={showModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Request Attendance Approval</Text>
                <Text style={styles.subText}>Missed punch regularisation for {orgName}</Text>
              </View>
              <NativeButton label="Close" variant="secondary" compact onPress={() => setShowModal(false)} />
            </View>

            <ScrollView style={{ maxHeight: 440, marginTop: 10 }}>
              {canApprove && (
                <View style={styles.adminOverrideBox}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.boldLabel}>Initiate for another employee (HR/Admin)</Text>
                    <Switch
                      value={initiatedByAdmin}
                      onValueChange={setInitiatedByAdmin}
                      trackColor={{ false: '#CBD5E1', true: '#A5B4FC' }}
                      thumbColor={initiatedByAdmin ? THEME.primary : '#94A3B8'}
                    />
                  </View>
                  {initiatedByAdmin && (
                    <>
                      <Text style={[styles.subText, { marginTop: 6, marginBottom: 4 }]}>Select Employee:</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {employees.slice(0, 20).map(emp => (
                          <NativeChip
                            key={emp.membershipId}
                            label={emp.fullName || emp.staffCode}
                            active={effectiveMemId === emp.membershipId}
                            onPress={() => setTargetMembershipId(emp.membershipId)}
                          />
                        ))}
                      </ScrollView>
                      <View style={[styles.rowBetween, { marginTop: 8 }]}>
                        <Text style={styles.boldLabel}>Authorise correction immediately</Text>
                        <Switch
                          value={autoApproveOnAdminInitiate}
                          onValueChange={setAutoApproveOnAdminInitiate}
                          trackColor={{ false: '#CBD5E1', true: '#A5B4FC' }}
                          thumbColor={autoApproveOnAdminInitiate ? THEME.emeraldDark : '#94A3B8'}
                        />
                      </View>
                    </>
                  )}
                </View>
              )}

              <Text style={styles.fieldLabel}>Attendance Date (YYYY-MM-DD)</Text>
              <TextInput
                value={attendanceDate}
                onChangeText={setAttendanceDate}
                placeholder="2026-12-16"
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Missed Event</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                {[
                  { key: 'check_in' as const, label: 'Missed Check-In' },
                  { key: 'check_out' as const, label: 'Missed Check-Out' },
                  { key: 'both' as const, label: 'Both' },
                ].map(ev => (
                  <NativeChip
                    key={ev.key}
                    label={ev.label}
                    active={missedEvent === ev.key}
                    onPress={() => setMissedEvent(ev.key)}
                  />
                ))}
              </View>

              {(missedEvent === 'check_in' || missedEvent === 'both') && (
                <>
                  <Text style={styles.fieldLabel}>Requested Check-In Time (HH:MM)</Text>
                  <TextInput
                    value={checkInTime}
                    onChangeText={setCheckInTime}
                    placeholder="09:00"
                    style={styles.input}
                  />
                </>
              )}

              {(missedEvent === 'check_out' || missedEvent === 'both') && (
                <>
                  <Text style={styles.fieldLabel}>Requested Check-Out Time (HH:MM)</Text>
                  <TextInput
                    value={checkOutTime}
                    onChangeText={setCheckOutTime}
                    placeholder="17:30"
                    style={styles.input}
                  />
                </>
              )}

              <Text style={styles.fieldLabel}>Reason for Missed Attendance *</Text>
              <TextInput
                value={reason}
                onChangeText={setReason}
                placeholder="e.g., Emergency surgical OT handover; biometric offline..."
                multiline
                style={[styles.input, { minHeight: 68 }]}
              />

              <Text style={styles.fieldLabel}>Message to Approver (Optional)</Text>
              <TextInput
                value={approverMessage}
                onChangeText={setApproverMessage}
                placeholder="Reference logbook or duty colleague..."
                style={styles.input}
              />
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Save Draft"
                  variant="secondary"
                  compact
                  disabled={submitting}
                  onPress={() => void handleSubmitRequest(true)}
                />
              </View>
              <View style={{ flex: 2 }}>
                <NativeButton
                  label="Submit Approval Request"
                  icon="check-circle-outline"
                  loading={submitting}
                  onPress={() => void handleSubmitRequest(false)}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* APPROVE / REJECT / CLARIFY NOTE MODAL */}
      <Modal visible={Boolean(actionTarget)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {actionTarget?.action === 'approve'
                ? 'Approve Attendance Request'
                : actionTarget?.action === 'reject'
                ? 'Reject Attendance Request'
                : 'Request Clarification'}
            </Text>
            <Text style={styles.subText}>
              {actionTarget?.item?.employeeName} • {actionTarget?.item?.attendanceDate}
            </Text>
            <TextInput
              value={actionNote}
              onChangeText={setActionNote}
              placeholder="Enter approval note or reason..."
              multiline
              style={[styles.input, { marginTop: 10, minHeight: 72 }]}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Cancel"
                  variant="secondary"
                  onPress={() => setActionTarget(null)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <NativeButton
                  label="Confirm"
                  icon="check"
                  variant={actionTarget?.action === 'reject' ? 'danger' : 'emerald'}
                  onPress={() => void executeApprovalAction()}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heading: { fontSize: 15, fontWeight: '900', color: THEME.text },
  subText: { fontSize: 12, color: THEME.textMuted },
  filterRow: { gap: 8, paddingVertical: 10 },
  reqItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  reqTitle: { fontSize: 13, fontWeight: '800', color: THEME.text },
  reasonText: { fontSize: 12, color: '#334155', marginTop: 6 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    elevation: 8,
  },
  modalTitle: { fontSize: 16, fontWeight: '900', color: THEME.text },
  adminOverrideBox: {
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  boldLabel: { fontSize: 12, fontWeight: '700', color: THEME.text, flex: 1 },
  fieldLabel: { fontSize: 11, fontWeight: '800', color: '#475569', marginBottom: 4, marginTop: 4 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: THEME.text,
    marginBottom: 8,
  },
});
