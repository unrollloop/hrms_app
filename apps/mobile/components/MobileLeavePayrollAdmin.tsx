import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { modernAlert } from './ModernAlertModal';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { NativeButton, NativeCard, NativeChip } from './NativeUI';

interface ApiProps {
  apiFetch: <T = any>(path: string, init?: RequestInit) => Promise<T>;
  canManage: boolean;
  onRefreshParent?: () => void;
}

type CategoryKey = 'ALL' | 'DOCTOR' | 'NURSE' | 'ALLIED_SUPPORT' | 'RECEPTIONIST';

const CATEGORIES: Array<{ key: CategoryKey; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'DOCTOR', label: 'Doctors' },
  { key: 'NURSE', label: 'Nurses' },
  { key: 'ALLIED_SUPPORT', label: 'Allied' },
  { key: 'RECEPTIONIST', label: 'Reception' },
];

function matchesCat(item: any, cat: CategoryKey): boolean {
  if (cat === 'ALL') return true;
  const hay = [
    item?.staffCategory,
    item?.staffCategoryCode,
    item?.designation,
    item?.departmentName,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (cat === 'DOCTOR') {
    return hay.includes('doctor') || hay.includes('surgeon') || hay.includes('consultant') || hay.includes('ophthalm');
  }
  if (cat === 'NURSE') return hay.includes('nurse') || hay.includes('nursing');
  if (cat === 'RECEPTIONIST') return hay.includes('reception') || hay.includes('front desk');
  return (
    !hay.includes('doctor') &&
    !hay.includes('surgeon') &&
    !hay.includes('nurse') &&
    !hay.includes('nursing') &&
    !hay.includes('reception') &&
    !hay.includes('front desk')
  );
}

const fmtInr = (paise: number) =>
  `₹${Math.round((paise || 0) / 100).toLocaleString('en-IN')}`;

export const MobileLeaveQuotasCard: React.FC<ApiProps> = ({
  apiFetch,
  canManage,
  onRefreshParent,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [section, setSection] = useState<'employee' | 'bulk' | 'types'>('employee');
  const [employees, setEmployees] = useState<any[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<any[]>([]);
  const [selectedMemId, setSelectedMemId] = useState<string>('');
  const [empBalances, setEmpBalances] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { q: string; u: string }>>({});
  const [bulkCat, setBulkCat] = useState<CategoryKey>('ALL');
  const [bulkMode, setBulkMode] = useState<'set' | 'add' | 'deduct'>('set');
  const [bulkTypeCode, setBulkTypeCode] = useState<string>('');
  const [bulkValue, setBulkValue] = useState<string>('12');
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeQuota, setNewTypeQuota] = useState('12');
  const [newTypePaid, setNewTypePaid] = useState(true);
  const [loading, setLoading] = useState(false);

  const loadMeta = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    try {
      const [emps, types] = await Promise.all([
        apiFetch<any[]>('/api/v1/employees').catch(() => []),
        apiFetch<any[]>('/api/v1/leave/types').catch(() => []),
      ]);
      const eList = Array.isArray(emps) ? emps : [];
      const tList = Array.isArray(types) ? types : [];
      setEmployees(eList);
      setLeaveTypes(tList);
      if (!selectedMemId && eList[0]) {
        setSelectedMemId(String(eList[0].membershipId || eList[0].id));
      }
      if (!bulkTypeCode && tList[0]) {
        setBulkTypeCode(String(tList[0].code));
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, canManage, selectedMemId, bulkTypeCode]);

  const loadEmpBalances = useCallback(async (memId: string) => {
    if (!memId || !canManage) return;
    try {
      const rows = await apiFetch<any[]>(`/api/v1/leave/balances?membershipId=${encodeURIComponent(memId)}`);
      const list = Array.isArray(rows) ? rows : [];
      setEmpBalances(list);
      const next: Record<string, { q: string; u: string }> = {};
      for (const b of list) {
        next[b.code] = { q: String(b.annualQuotaDays ?? 0), u: String(b.usedDays ?? 0) };
      }
      setDrafts(next);
    } catch {
      setEmpBalances([]);
    }
  }, [apiFetch, canManage]);

  useEffect(() => {
    if (expanded && canManage) {
      void loadMeta();
    }
  }, [expanded, canManage, loadMeta]);

  useEffect(() => {
    if (expanded && selectedMemId) {
      void loadEmpBalances(selectedMemId);
    }
  }, [expanded, selectedMemId, loadEmpBalances]);

  const bulkTargetEmps = useMemo(
    () => employees.filter(e => matchesCat(e, bulkCat)),
    [employees, bulkCat]
  );

  const selectedLt = leaveTypes.find(lt => lt.code === bulkTypeCode);
  const baseDays = Number(selectedLt?.annualQuota ?? 15);
  const deltaDays = Number.isFinite(Number(bulkValue)) ? Math.max(0, Number(bulkValue)) : 0;
  const bulkExample =
    bulkMode === 'set'
      ? `Replaces yearly quota (${baseDays}d → ${deltaDays}d)`
      : bulkMode === 'add'
      ? `Adds extra days (${baseDays}d → ${baseDays + deltaDays}d)`
      : `Subtracts days (${baseDays}d → ${Math.max(0, baseDays - deltaDays)}d)`;

  const handleSaveCard = async (b: any) => {
    const d = drafts[b.code];
    if (!d) return;
    const totalQuota = Number(d.q);
    const usedDays = Number(d.u);
    if (!Number.isFinite(totalQuota) || totalQuota < 0 || !Number.isFinite(usedDays) || usedDays < 0) {
      modernAlert('Invalid Values', 'Quota and Used days must be non-negative numbers.');
      return;
    }
    try {
      await apiFetch('/api/v1/leave/balances', {
        method: 'PUT',
        body: JSON.stringify({
          membershipId: selectedMemId,
          leaveTypeCode: b.code,
          totalQuota,
          usedDays,
        }),
      });
      modernAlert('Saved', `${b.name} updated (${Math.max(0, totalQuota - usedDays)}d left).`);
      await loadEmpBalances(selectedMemId);
      onRefreshParent?.();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Could not update leave balance');
    }
  };

  const handleBulkApply = async () => {
    const ids = bulkTargetEmps.map(e => String(e.membershipId || e.id));
    if (ids.length === 0 || !bulkTypeCode) {
      modernAlert('Required', 'Select a category with staff and a leave type.');
      return;
    }
    try {
      const res = await apiFetch<any>('/api/v1/leave/balances/bulk', {
        method: 'POST',
        body: JSON.stringify({
          membershipIds: ids,
          leaveTypeCode: bulkTypeCode,
          mode: bulkMode,
          value: deltaDays,
        }),
      });
      modernAlert('Updated', `Updated ${res?.updatedCount || ids.length} staff quota(s).`);
      await loadEmpBalances(selectedMemId);
      onRefreshParent?.();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Bulk update failed');
    }
  };

  const handleAddType = async () => {
    const q = Number(newTypeQuota);
    if (!newTypeName.trim() || !Number.isFinite(q) || q < 0) {
      modernAlert('Invalid', 'Enter a category name and non-negative quota.');
      return;
    }
    try {
      await apiFetch('/api/v1/leave/types', {
        method: 'POST',
        body: JSON.stringify({
          name: newTypeName.trim(),
          annualQuota: q,
          isPaid: newTypePaid,
        }),
      });
      setNewTypeName('');
      setNewTypeQuota('12');
      await loadMeta();
      await loadEmpBalances(selectedMemId);
      onRefreshParent?.();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Could not add leave category');
    }
  };

  if (!canManage) return null;

  return (
    <NativeCard>
      <View style={s.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={s.cardLabel}>ADMIN / HR</Text>
          <Text style={s.cardTitle}>Manage Leave Quotas &amp; Categories</Text>
        </View>
        <NativeButton
          label={expanded ? 'Hide' : 'Manage'}
          icon={expanded ? 'chevron-up' : 'tune'}
          variant={expanded ? 'outline' : 'primary'}
          compact
          onPress={() => setExpanded(p => !p)}
        />
      </View>

      {expanded && (
        <View style={{ marginTop: 12, gap: 10 }}>
          <View style={s.chipRow}>
            <NativeChip label="Employee" active={section === 'employee'} onPress={() => setSection('employee')} />
            <NativeChip label="Bulk Category" active={section === 'bulk'} onPress={() => setSection('bulk')} />
            <NativeChip label="Categories" active={section === 'types'} onPress={() => setSection('types')} />
          </View>

          {loading && <ActivityIndicator color="#4F46E5" />}

          {section === 'employee' && (
            <View style={{ gap: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {employees.map(emp => {
                  const id = String(emp.membershipId || emp.id);
                  return (
                    <NativeChip
                      key={id}
                      label={emp.fullName || emp.name || emp.staffCode}
                      active={selectedMemId === id}
                      onPress={() => setSelectedMemId(id)}
                    />
                  );
                })}
              </ScrollView>

              {empBalances.map(b => {
                const d = drafts[b.code] || { q: String(b.annualQuotaDays ?? 0), u: String(b.usedDays ?? 0) };
                return (
                  <View key={b.code} style={s.box}>
                    <View style={s.rowBetween}>
                      <Text style={s.bold}>{b.name}</Text>
                      <Text style={s.muted}>{Math.max(0, Number(d.q || 0) - Number(d.u || 0))}d left</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'center' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.miniLabel}>Quota</Text>
                        <TextInput
                          keyboardType="numeric"
                          value={d.q}
                          onChangeText={val => setDrafts(p => ({ ...p, [b.code]: { ...d, q: val } }))}
                          style={s.input}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.miniLabel}>Used</Text>
                        <TextInput
                          keyboardType="numeric"
                          value={d.u}
                          onChangeText={val => setDrafts(p => ({ ...p, [b.code]: { ...d, u: val } }))}
                          style={s.input}
                        />
                      </View>
                      <NativeButton
                        label="Save"
                        icon="content-save-outline"
                        compact
                        onPress={() => void handleSaveCard(b)}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {section === 'bulk' && (
            <View style={{ gap: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {leaveTypes.map(lt => (
                  <NativeChip
                    key={lt.code}
                    label={`${lt.name} (${lt.annualQuota}d)`}
                    active={bulkTypeCode === lt.code}
                    onPress={() => setBulkTypeCode(lt.code)}
                  />
                ))}
              </ScrollView>
              <View style={s.chipRow}>
                <NativeChip label="Set Exact" active={bulkMode === 'set'} onPress={() => setBulkMode('set')} />
                <NativeChip label="Add (+)" active={bulkMode === 'add'} onPress={() => setBulkMode('add')} />
                <NativeChip label="Deduct (-)" active={bulkMode === 'deduct'} onPress={() => setBulkMode('deduct')} />
              </View>
              <Text style={s.hint}>{bulkExample}</Text>
              <TextInput
                keyboardType="numeric"
                placeholder="Days (e.g. 12)"
                value={bulkValue}
                onChangeText={setBulkValue}
                style={s.input}
              />
              <View style={s.chipRow}>
                {CATEGORIES.map(c => (
                  <NativeChip
                    key={c.key}
                    label={c.label}
                    active={bulkCat === c.key}
                    onPress={() => setBulkCat(c.key)}
                  />
                ))}
              </View>
              <NativeButton
                label={`Apply to ${bulkTargetEmps.length} Staff`}
                icon="check"
                variant="emerald"
                onPress={() => void handleBulkApply()}
              />
            </View>
          )}

          {section === 'types' && (
            <View style={{ gap: 8 }}>
              <View style={s.box}>
                <Text style={s.bold}>Add Leave Category</Text>
                <TextInput
                  placeholder="Name (e.g. Maternity Leave)"
                  value={newTypeName}
                  onChangeText={setNewTypeName}
                  style={[s.input, { marginTop: 6 }]}
                />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'center' }}>
                  <TextInput
                    keyboardType="numeric"
                    placeholder="Quota (d/yr)"
                    value={newTypeQuota}
                    onChangeText={setNewTypeQuota}
                    style={[s.input, { flex: 1 }]}
                  />
                  <NativeChip label={newTypePaid ? 'Paid' : 'Unpaid / LOP'} active onPress={() => setNewTypePaid(p => !p)} />
                  <NativeButton label="Add" icon="plus" compact onPress={() => void handleAddType()} />
                </View>
              </View>
              {leaveTypes.map(lt => (
                <View key={lt.code} style={[s.box, s.rowBetween]}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.bold}>{lt.name}</Text>
                    <Text style={s.muted}>{lt.code} · {lt.annualQuota}d/yr · {lt.isPaid !== false ? 'Paid' : 'LOP'}</Text>
                  </View>
                  <NativeButton
                    label="Remove"
                    icon="trash-can-outline"
                    variant="danger"
                    compact
                    onPress={() =>
                      modernAlert('Deactivate Category', `Remove "${lt.name}"?`, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Remove',
                          style: 'destructive',
                          onPress: async () => {
                            await apiFetch(`/api/v1/leave/types/${encodeURIComponent(lt.code)}`, { method: 'DELETE' });
                            await loadMeta();
                            onRefreshParent?.();
                          },
                        },
                      ])
                    }
                  />
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </NativeCard>
  );
};

export const MobilePayrollBatchesCard: React.FC<ApiProps> = ({
  apiFetch,
  canManage,
  onRefreshParent,
}) => {
  const [runs, setRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewingRun, setViewingRun] = useState<any | null>(null);
  const [rejectingRun, setRejectingRun] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadRuns = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    try {
      const data = await apiFetch<any[]>('/api/v1/payroll/runs').catch(() => []);
      setRuns(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, canManage]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  const runAction = async (run: any, action: 'update' | 'approve' | 'release') => {
    try {
      if (action === 'update') {
        await apiFetch(`/api/v1/payroll/runs/${encodeURIComponent(run.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ recalculate: true }),
        });
        modernAlert('Updated', `Recalculated batch ${run.payrollMonth}.`);
      } else if (action === 'approve') {
        await apiFetch(`/api/v1/payroll/runs/${encodeURIComponent(run.id)}/approve`, { method: 'POST' });
        modernAlert('Approved', `Batch ${run.payrollMonth} approved.`);
      } else {
        await apiFetch(`/api/v1/payroll/runs/${encodeURIComponent(run.id)}/release`, { method: 'POST' });
        modernAlert('Released', `Batch ${run.payrollMonth} permanently locked.`);
      }
      await loadRuns();
      onRefreshParent?.();
    } catch (err: any) {
      modernAlert('Action Failed', err?.message || 'Unable to complete batch action');
    }
  };

  const handleReject = async () => {
    if (!rejectingRun) return;
    try {
      await apiFetch(`/api/v1/payroll/runs/${encodeURIComponent(rejectingRun.id)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() || 'Returned for corrections' }),
      });
      setRejectingRun(null);
      setRejectReason('');
      await loadRuns();
      onRefreshParent?.();
    } catch (err: any) {
      modernAlert('Reject Failed', err?.message || 'Unable to reject batch');
    }
  };

  if (!canManage) return null;

  return (
    <NativeCard>
      <View style={s.rowBetween}>
        <Text style={s.cardTitle}>Payroll Batches ({runs.length})</Text>
        <NativeButton label="Refresh" icon="refresh" variant="outline" compact onPress={() => void loadRuns()} />
      </View>

      {loading ? (
        <ActivityIndicator color="#4F46E5" style={{ marginTop: 10 }} />
      ) : runs.length === 0 ? (
        <Text style={[s.muted, { marginTop: 8 }]}>No payroll runs created yet.</Text>
      ) : (
        <View style={{ marginTop: 10, gap: 8 }}>
          {runs.map(r => (
            <View key={r.id} style={s.box}>
              <View style={s.rowBetween}>
                <Text style={s.bold}>{r.payrollMonth}</Text>
                <Text style={s.badge}>{String(r.status || 'draft').toUpperCase()}</Text>
              </View>
              <Text style={[s.muted, { marginTop: 2 }]}>
                {r.totalEmployees} staff · Gross {fmtInr(r.totalGrossPaise)} · Net {fmtInr(r.totalNetPaise)}
              </Text>
              {r.status === 'rejected' && r.rejectionReason ? (
                <Text style={{ fontSize: 11, color: '#BE123C', marginTop: 4 }}>{r.rejectionReason}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                <NativeButton
                  label="View"
                  icon="eye-outline"
                  variant="outline"
                  compact
                  onPress={() => setViewingRun(r)}
                />
                {r.status !== 'released' && r.status !== 'closed' && (
                  <NativeButton
                    label="Update"
                    icon="refresh"
                    variant="outline"
                    compact
                    onPress={() => void runAction(r, 'update')}
                  />
                )}
                {(r.status === 'draft' || r.status === 'calculated' || r.status === 'reviewed' || r.status === 'rejected') && (
                  <NativeButton
                    label="Approve"
                    icon="check"
                    variant="primary"
                    compact
                    onPress={() => void runAction(r, 'approve')}
                  />
                )}
                {r.status !== 'released' && r.status !== 'closed' && r.status !== 'rejected' && (
                  <NativeButton
                    label="Reject"
                    icon="close"
                    variant="danger"
                    compact
                    onPress={() => {
                      setRejectingRun(r);
                      setRejectReason(r.rejectionReason || '');
                    }}
                  />
                )}
                {r.status === 'approved' && (
                  <NativeButton
                    label="Release"
                    icon="lock-outline"
                    variant="emerald"
                    compact
                    onPress={() =>
                      modernAlert('Release Batch', `Permanently lock ${r.payrollMonth}?`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Release', onPress: () => void runAction(r, 'release') },
                      ])
                    }
                  />
                )}
              </View>
            </View>
          ))}
        </View>
      )}

      {/* View Batch Breakdown Modal */}
      <Modal visible={Boolean(viewingRun)} transparent animationType="slide" onRequestClose={() => setViewingRun(null)}>
        <Pressable style={s.modalBg} onPress={() => setViewingRun(null)}>
          <Pressable style={s.modalCard} onPress={() => {}}>
            <Text style={s.cardTitle}>Batch Breakdown — {viewingRun?.payrollMonth}</Text>
            <ScrollView style={{ maxHeight: 360, marginVertical: 10 }}>
              {(viewingRun?.records || []).map((rec: any, idx: number) => (
                <View key={`${rec.membershipId || rec.id}-${idx}`} style={[s.box, { marginBottom: 6 }]}>
                  <View style={s.rowBetween}>
                    <Text style={s.bold}>{rec.employeeName || rec.staffCode}</Text>
                    <Text style={{ fontWeight: '800', color: '#047857' }}>
                      {fmtInr(rec.calculation?.netPayablePaise || 0)}
                    </Text>
                  </View>
                  <Text style={s.muted}>
                    Gross {fmtInr(rec.calculation?.earnings?.totalGrossPaise || 0)} · Ded -{fmtInr(rec.calculation?.deductions?.totalDeductionsPaise || 0)}
                  </Text>
                </View>
              ))}
            </ScrollView>
            <NativeButton label="Close" variant="outline" onPress={() => setViewingRun(null)} />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Reject Reason Modal */}
      <Modal visible={Boolean(rejectingRun)} transparent animationType="fade" onRequestClose={() => setRejectingRun(null)}>
        <Pressable style={s.modalBg} onPress={() => setRejectingRun(null)}>
          <Pressable style={s.modalCard} onPress={() => {}}>
            <Text style={s.cardTitle}>Reject Batch ({rejectingRun?.payrollMonth})</Text>
            <TextInput
              multiline
              placeholder="Enter reason for rejection..."
              value={rejectReason}
              onChangeText={setRejectReason}
              style={[s.input, { minHeight: 72, textAlignVertical: 'top', marginVertical: 10 }]}
            />
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
              <NativeButton label="Cancel" variant="outline" compact onPress={() => setRejectingRun(null)} />
              <NativeButton label="Reject Batch" variant="danger" compact onPress={() => void handleReject()} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </NativeCard>
  );
};

const s = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cardLabel: { fontSize: 10, fontWeight: '800', color: '#4F46E5', letterSpacing: 0.6 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  bold: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  muted: { fontSize: 11, color: '#64748B' },
  miniLabel: { fontSize: 10, fontWeight: '700', color: '#64748B', marginBottom: 2 },
  hint: { fontSize: 11, color: '#92400E', backgroundColor: '#FFFBEB', padding: 8, borderRadius: 10 },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#3730A3',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  box: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 10,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: '#0F172A',
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
  },
});
