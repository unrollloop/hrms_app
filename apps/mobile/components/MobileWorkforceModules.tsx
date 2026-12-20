import React, { useCallback, useEffect, useState } from 'react';
import { modernAlert } from './ModernAlertModal';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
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

const feedback = (title: string, msg: string) => {
  if (Platform.OS === 'android') {
    ToastAndroid.show(msg, ToastAndroid.SHORT);
  } else {
    modernAlert(title, msg);
  }
};

const APPLIES_TO_GROUPS = [
  { code: 'DOCTOR', label: 'Doctors' },
  { code: 'NURSE', label: 'Nurses' },
  { code: 'ALLIED_SUPPORT', label: 'Allied & Support' },
  { code: 'RECEPTIONIST', label: 'Receptionists' },
];

// ============================================================================
// 1. OVERVIEW HOLIDAYS & 2026-2028 OVERRIDE MODAL
// ============================================================================
interface MobileHolidaysCardProps {
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  canManage: boolean;
  refreshKey?: number;
}

export const MobileOverviewHolidaysCard: React.FC<MobileHolidaysCardProps> = ({
  apiFetch,
  canManage,
  refreshKey = 0,
}) => {
  const monthKey = new Date().toISOString().slice(0, 7);
  const [events, setEvents] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [year, setYear] = useState<number>(
    [2026, 2027, 2028].includes(new Date().getFullYear()) ? new Date().getFullYear() : 2026
  );
  const [holidays, setHolidays] = useState<any[]>([]);
  const [loadingModal, setLoadingModal] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(`${year}-01-01`);
  const [newNotes, setNewNotes] = useState('');

  const loadMonth = useCallback(async () => {
    const res = await apiFetch<any>(`/api/v1/overview/calendar?month=${monthKey}`).catch(() => null);
    if (res) {
      setEvents(Array.isArray(res.events) ? res.events : []);
      setLeaves(Array.isArray(res.leaves) ? res.leaves : []);
    }
  }, [apiFetch, monthKey]);

  const loadYear = useCallback(async (yr: number) => {
    setLoadingModal(true);
    try {
      const res = await apiFetch<any>(`/api/v1/holidays?year=${yr}&includeDisabled=true`).catch(() => null);
      setHolidays(Array.isArray(res?.holidays) ? res.holidays : []);
    } finally {
      setLoadingModal(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth, refreshKey]);

  useEffect(() => {
    if (modalOpen) void loadYear(year);
  }, [modalOpen, year, loadYear]);

  const handleToggleWorkingDay = async (row: any) => {
    try {
      await apiFetch(`/api/v1/holidays/${encodeURIComponent(row.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          isWorkingDay: !row.isWorkingDay,
          notes: !row.isWorkingDay ? 'Marked working day from mobile admin' : 'Restored holiday',
        }),
      });
      feedback('Updated', `${row.title} updated.`);
      await loadYear(year);
      await loadMonth();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Could not update holiday');
    }
  };

  const handleRevertOrDelete = async (row: any) => {
    try {
      await apiFetch(`/api/v1/holidays/${encodeURIComponent(row.overrideId || row.id)}`, {
        method: 'DELETE',
      });
      feedback('Done', row.isCustom ? 'Custom holiday deleted.' : 'Reverted to Indian default.');
      await loadYear(year);
      await loadMonth();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Action failed');
    }
  };

  const handleAddHoliday = async () => {
    if (!newTitle.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(newDate.trim())) {
      modernAlert('Validation', 'Enter a valid title and date (YYYY-MM-DD).');
      return;
    }
    try {
      await apiFetch('/api/v1/holidays', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          date: newDate.trim(),
          type: 'hospital_custom',
          notes: newNotes.trim(),
        }),
      });
      setNewTitle('');
      setNewNotes('');
      setShowAdd(false);
      feedback('Holiday Added', 'Custom holiday saved.');
      await loadYear(year);
      await loadMonth();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Could not add holiday');
    }
  };

  return (
    <NativeCard>
      <View style={styles.rowBetween}>
        <Text style={styles.cardHeading}>HOLIDAYS &amp; EVENTS ({monthKey})</Text>
        <NativeButton
          label={canManage ? 'Holidays / Override' : 'Holidays'}
          icon="calendar-star"
          variant="outline"
          compact
          onPress={() => setModalOpen(true)}
        />
      </View>

      {events.length === 0 && leaves.length === 0 ? (
        <Text style={styles.muted}>No holidays, events, or approved leaves this month.</Text>
      ) : (
        <View style={{ gap: 8, marginTop: 8 }}>
          {events.map((ev: any) => {
            const isHol = ev.type === 'holiday';
            return (
              <View
                key={`${ev.id}-${ev.date}`}
                style={[styles.eventRow, isHol ? styles.eventRowHoliday : styles.eventRowCamp]}
              >
                <Text style={[styles.eventDate, { color: isHol ? THEME.rose : THEME.primary }]}>
                  {String(ev.date || '').slice(5)}
                </Text>
                <Text style={styles.eventTitle} numberOfLines={1}>
                  {ev.title}
                </Text>
                <View style={[styles.badge, { backgroundColor: isHol ? '#FFE4E6' : '#EEF2FF' }]}>
                  <Text style={[styles.badgeText, { color: isHol ? THEME.rose : THEME.primary }]}>
                    {isHol ? 'HOLIDAY' : ev.type === 'medical_camp' ? 'CAMP' : 'EVENT'}
                  </Text>
                </View>
              </View>
            );
          })}
          {leaves.slice(0, 5).map((lv: any) => (
            <View key={lv.id} style={[styles.eventRow, styles.eventRowLeave]}>
              <Text style={[styles.eventDate, { color: THEME.amberDark }]}>
                {String(lv.startDate || '').slice(5)}
              </Text>
              <Text style={styles.eventTitle} numberOfLines={1}>
                {lv.employeeName}
              </Text>
              <View style={[styles.badge, { backgroundColor: '#FEF3C7' }]}>
                <Text style={[styles.badgeText, { color: THEME.amberDark }]}>
                  {lv.isLop ? 'LOP' : 'LEAVE'}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Holiday Calendar 2026-2028 Modal */}
      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { maxHeight: '88%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Indian Holiday Calendar</Text>
              <Pressable onPress={() => setModalOpen(false)}>
                <MaterialCommunityIcons name="close" size={22} color={THEME.textMuted} />
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {[2026, 2027, 2028].map(y => (
                <NativeChip
                  key={y}
                  label={String(y)}
                  active={year === y}
                  onPress={() => {
                    setYear(y);
                    setNewDate(`${y}-01-01`);
                  }}
                />
              ))}
              {canManage && (
                <NativeButton
                  label={showAdd ? 'Cancel' : 'Add Holiday'}
                  icon="plus"
                  variant="emerald"
                  compact
                  onPress={() => setShowAdd(v => !v)}
                />
              )}
            </View>

            {showAdd && (
              <View style={styles.inlineForm}>
                <TextInput
                  style={styles.input}
                  placeholder="Holiday title (e.g. Foundation Day)"
                  value={newTitle}
                  onChangeText={setNewTitle}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Date (YYYY-MM-DD)"
                  value={newDate}
                  onChangeText={setNewDate}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Notes (optional)"
                  value={newNotes}
                  onChangeText={setNewNotes}
                />
                <NativeButton label="Save Custom Holiday" icon="check" compact onPress={() => void handleAddHoliday()} />
              </View>
            )}

            <ScrollView style={{ marginTop: 10 }}>
              {loadingModal ? (
                <ActivityIndicator color={THEME.primary} style={{ marginVertical: 20 }} />
              ) : (
                holidays.map(row => (
                  <View key={row.id} style={styles.holidayItem}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>
                        {row.title}
                        {row.isWorkingDay ? ' (Working Day)' : ''}
                      </Text>
                      <Text style={styles.muted}>
                        {row.date} • {String(row.type || '').toUpperCase()}
                        {row.isOverridden ? ' • OVERRIDDEN' : ''}
                      </Text>
                    </View>
                    {canManage && (
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <NativeButton
                          label={row.isWorkingDay ? 'Holiday' : 'Work Day'}
                          variant="outline"
                          compact
                          onPress={() => void handleToggleWorkingDay(row)}
                        />
                        {(row.isOverridden || row.isCustom) && (
                          <NativeButton
                            label={row.isCustom ? 'Del' : 'Revert'}
                            variant="danger"
                            compact
                            onPress={() => void handleRevertOrDelete(row)}
                          />
                        )}
                      </View>
                    )}
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </NativeCard>
  );
};

// ============================================================================
// 2. MEDICAL CAMPS (BIG CARDS + CREATE NEW CAMP + REGISTER PATIENT)
// ============================================================================
interface MobileCampsSectionProps {
  camps: any[];
  selectedCampIdx: number;
  onSelectCampIdx: (idx: number) => void;
  campSlots: any[];
  campRegistrations: any[];
  campFilter: 'ALL' | 'checked_in' | 'registered';
  onChangeFilter: (f: 'ALL' | 'checked_in' | 'registered') => void;
  onToggleCheckIn: (reg: any) => Promise<void>;
  canManage: boolean;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
}

export const MobileCampsSection: React.FC<MobileCampsSectionProps> = ({
  camps,
  selectedCampIdx,
  onSelectCampIdx,
  campSlots,
  campRegistrations,
  campFilter,
  onChangeFilter,
  onToggleCheckIn,
  canManage,
  apiFetch,
  onRefresh,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [showCreateCamp, setShowCreateCamp] = useState(false);
  const [campTitle, setCampTitle] = useState('');
  const [venueName, setVenueName] = useState('');
  const [address, setAddress] = useState('');
  const [campDate, setCampDate] = useState(today);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('14:00');
  const [maxCapacity, setMaxCapacity] = useState('60');
  const [creating, setCreating] = useState(false);

  const [showRegModal, setShowRegModal] = useState(false);
  const [patName, setPatName] = useState('');
  const [patAge, setPatAge] = useState('');
  const [patGender, setPatGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [patPhone, setPatPhone] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');

  const [staffOptions, setStaffOptions] = useState<any[]>([]);
  const [showAssignDutyModal, setShowAssignDutyModal] = useState(false);
  const [dutyRole, setDutyRole] = useState<'optometrist' | 'doctor' | 'pro' | 'driver'>('optometrist');
  const [dutyMembershipId, setDutyMembershipId] = useState('');
  const [dutyNote, setDutyNote] = useState('');
  const [assigningDuty, setAssigningDuty] = useState(false);
  const [staffNoteInput, setStaffNoteInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const activeCamp = camps[selectedCampIdx] || camps[0];

  const handleCreateCamp = async () => {
    if (!campTitle.trim() || !venueName.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(campDate.trim())) {
      modernAlert('Required', 'Please enter Camp Title, Venue Name, and Date (YYYY-MM-DD).');
      return;
    }
    setCreating(true);
    try {
      const cap = Math.max(10, Number(maxCapacity) || 60);
      await apiFetch('/api/v1/camps', {
        method: 'POST',
        body: JSON.stringify({
          title: campTitle.trim(),
          venueName: venueName.trim(),
          address: address.trim() || venueName.trim(),
          campDate: campDate.trim(),
          startTime: startTime.trim() || '09:00',
          endTime: endTime.trim() || '14:00',
          isPublic: true,
          slots: [
            { slotTime: `${startTime.trim() || '09:00'} - 11:30`, maxCapacity: Math.ceil(cap / 2) },
            { slotTime: `11:30 - ${endTime.trim() || '14:00'}`, maxCapacity: Math.floor(cap / 2) },
          ],
        }),
      });
      setShowCreateCamp(false);
      setCampTitle('');
      setVenueName('');
      setAddress('');
      feedback('Camp Created', 'New outreach camp scheduled.');
      await onRefresh();
    } catch (err: any) {
      modernAlert('Create Camp Failed', err?.message || 'Unable to schedule camp');
    } finally {
      setCreating(false);
    }
  };

  const handleRegisterPatient = async () => {
    if (!activeCamp || !patName.trim()) {
      modernAlert('Required', 'Patient name is required.');
      return;
    }
    const slotId = selectedSlotId || campSlots[0]?.id;
    try {
      await apiFetch(`/api/v1/camps/${activeCamp.id}/registrations`, {
        method: 'POST',
        body: JSON.stringify({
          slotId,
          patientName: patName.trim(),
          age: Number(patAge) || 40,
          gender: patGender,
          patientPhone: patPhone.trim(),
        }),
      });
      setShowRegModal(false);
      setPatName('');
      setPatAge('');
      setPatPhone('');
      feedback('Registered', 'Walk-in attendee registered.');
      await onRefresh();
    } catch (err: any) {
      modernAlert('Registration Failed', err?.message || 'Unable to register patient');
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.rowBetween}>
        <Text style={styles.sectionHeading}>Medical Outreach Camps ({camps.length})</Text>
        {canManage && (
          <NativeButton
            label="New Camp"
            icon="plus-circle-outline"
            variant="primary"
            compact
            onPress={() => setShowCreateCamp(true)}
          />
        )}
      </View>

      {camps.length === 0 ? (
        <NativeCard>
          <Text style={styles.itemTitle}>No outreach camps scheduled</Text>
          <Text style={styles.muted}>Tap "New Camp" above to schedule your first community eye screening camp.</Text>
        </NativeCard>
      ) : (
        <>
          {/* BIG FULL-WIDTH CAMP CARDS */}
          {camps.map((camp, idx) => {
            const isSelected = idx === selectedCampIdx;
            const totalBooked = isSelected
              ? campSlots.reduce((s, sl) => s + Number(sl.bookedCount || 0), 0)
              : 0;
            const totalCap = isSelected
              ? campSlots.reduce((s, sl) => s + Number(sl.maxCapacity || 0), 0)
              : 0;
            return (
              <Pressable key={camp.id} onPress={() => onSelectCampIdx(idx)}>
                <NativeCard
                  style={{
                    borderColor: isSelected ? THEME.primary : THEME.border,
                    borderWidth: isSelected ? 2 : 1,
                    backgroundColor: isSelected ? '#F8FAFF' : '#FFFFFF',
                    padding: 18,
                  }}
                >
                  <View style={styles.rowBetween}>
                    <View style={[styles.badge, { backgroundColor: '#DCFCE7' }]}>
                      <Text style={[styles.badgeText, { color: THEME.emeraldDark }]}>
                        {String(camp.status || 'PUBLISHED').toUpperCase()}
                      </Text>
                    </View>
                    {isSelected && (
                      <View style={[styles.badge, { backgroundColor: '#EEF2FF' }]}>
                        <Text style={[styles.badgeText, { color: THEME.primary }]}>SELECTED</Text>
                      </View>
                    )}
                  </View>

                  <Text style={[styles.bigCampTitle, { marginTop: 10 }]}>{camp.title}</Text>

                  <View style={styles.campMetaRow}>
                    <MaterialCommunityIcons name="map-marker-outline" size={16} color={THEME.primary} />
                    <Text style={styles.campMetaText}>
                      {camp.venueName}
                      {camp.address ? ` • ${camp.address}` : ''}
                    </Text>
                  </View>

                  <View style={styles.campMetaRow}>
                    <MaterialCommunityIcons name="calendar-clock" size={16} color={THEME.emeraldDark} />
                    <Text style={[styles.campMetaText, { fontWeight: '700', color: THEME.text }]}>
                      {camp.campDate} • {camp.startTime} – {camp.endTime}
                    </Text>
                  </View>

                  {isSelected && totalCap > 0 && (
                    <View style={{ marginTop: 12 }}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.muted}>Slot Capacity</Text>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: THEME.primary }}>
                          {totalBooked} / {totalCap} booked
                        </Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            { width: `${Math.min(100, Math.round((totalBooked / totalCap) * 100))}%` },
                          ]}
                        />
                      </View>
                    </View>
                  )}
                </NativeCard>
              </Pressable>
            );
          })}

          {/* Slots & Walk-in Registration for Selected Camp */}
          {activeCamp && (
            <>
              <NativeCard>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardHeading}>CAMP DUTIES &amp; TEAM</Text>
                  {canManage && (
                    <NativeButton
                      label="Assign Duty"
                      icon="account-check-outline"
                      variant="primary"
                      compact
                      onPress={async () => {
                        setShowAssignDutyModal(true);
                        if (staffOptions.length === 0) {
                          const list = await apiFetch<any[]>('/api/v1/staff').catch(() => []);
                          setStaffOptions(Array.isArray(list) ? list : []);
                        }
                      }}
                    />
                  )}
                </View>

                <View style={{ gap: 8, marginTop: 10 }}>
                  {([
                    { key: 'optometrist', label: 'Optometrists', color: '#0369A1', bg: '#E0F2FE' },
                    { key: 'doctor', label: 'Doctors', color: '#047857', bg: '#D1FAE5' },
                    { key: 'pro', label: 'PRO', color: '#6D28D9', bg: '#EDE9FE' },
                    { key: 'driver', label: 'Drivers', color: '#B45309', bg: '#FEF3C7' },
                  ] as const).map(rm => {
                    const assigned = (activeCamp.dutyAssignments || []).filter(
                      (a: any) => a.dutyRole === rm.key
                    );
                    const needed = activeCamp.dutySpecifications?.[rm.key] ?? 1;
                    return (
                      <View
                        key={rm.key}
                        style={{
                          backgroundColor: '#F8FAFC',
                          borderRadius: 12,
                          padding: 10,
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                        }}
                      >
                        <View style={styles.rowBetween}>
                          <View style={[styles.badge, { backgroundColor: rm.bg }]}>
                            <Text style={[styles.badgeText, { color: rm.color }]}>{rm.label.toUpperCase()}</Text>
                          </View>
                          <Text style={styles.muted}>
                            {assigned.length} / {needed} assigned
                          </Text>
                        </View>
                        {assigned.length === 0 ? (
                          <Text style={[styles.muted, { marginTop: 6 }]}>
                            No {rm.label.toLowerCase()} assigned yet
                          </Text>
                        ) : (
                          <View style={{ gap: 6, marginTop: 8 }}>
                            {assigned.map((a: any) => (
                              <View key={a.id} style={styles.rowBetween}>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.itemTitle}>{a.employeeName}</Text>
                                  {a.note ? <Text style={styles.muted}>{a.note}</Text> : null}
                                </View>
                                {canManage && (
                                  <Pressable
                                    onPress={async () => {
                                      try {
                                        await apiFetch(`/api/v1/camps/${activeCamp.id}/duties/${a.id}`, {
                                          method: 'DELETE',
                                        });
                                        feedback('Removed', `${a.employeeName} removed from ${rm.label}`);
                                        await onRefresh();
                                      } catch (err: any) {
                                        modernAlert('Failed', err?.message || 'Unable to remove assignment');
                                      }
                                    }}
                                  >
                                    <MaterialCommunityIcons name="close-circle-outline" size={20} color="#DC2626" />
                                  </Pressable>
                                )}
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>

                {activeCamp.campNotes ? (
                  <View
                    style={{
                      marginTop: 10,
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: '#EEF2FF',
                      borderWidth: 1,
                      borderColor: '#C7D2FE',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#312E81' }}>
                      Camp Brief: {activeCamp.campNotes}
                    </Text>
                  </View>
                ) : null}

                <View style={{ marginTop: 10, gap: 8 }}>
                  <TextInput
                    style={styles.input}
                    value={staffNoteInput}
                    onChangeText={setStaffNoteInput}
                    placeholder="Add camp detail / operational note..."
                    placeholderTextColor="#94A3B8"
                  />
                  <NativeButton
                    label={savingNote ? 'Posting...' : 'Add Camp Note'}
                    icon="note-plus-outline"
                    variant="secondary"
                    compact
                    disabled={savingNote || !staffNoteInput.trim()}
                    onPress={async () => {
                      if (!staffNoteInput.trim()) return;
                      setSavingNote(true);
                      try {
                        await apiFetch(`/api/v1/camps/${activeCamp.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ staffNote: staffNoteInput.trim() }),
                        });
                        setStaffNoteInput('');
                        feedback('Note Added', 'Camp update posted.');
                        await onRefresh();
                      } catch (err: any) {
                        modernAlert('Failed', err?.message || 'Unable to add note');
                      } finally {
                        setSavingNote(false);
                      }
                    }}
                  />
                </View>

                {(activeCamp.staffUpdates || []).length > 0 && (
                  <View style={{ gap: 6, marginTop: 10 }}>
                    {(activeCamp.staffUpdates || []).slice(0, 6).map((u: any) => (
                      <View
                        key={u.id}
                        style={{
                          padding: 8,
                          borderRadius: 10,
                          backgroundColor: '#F8FAFC',
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#0F172A' }}>{u.authorName}</Text>
                        <Text style={{ fontSize: 12, color: '#334155', marginTop: 2 }}>{u.text}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </NativeCard>

              <NativeCard>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardHeading}>TIME SLOTS ({campSlots.length})</Text>
                  <NativeButton
                    label="Register Attendee"
                    icon="account-plus-outline"
                    variant="emerald"
                    compact
                    onPress={() => {
                      setSelectedSlotId(campSlots[0]?.id || '');
                      setShowRegModal(true);
                    }}
                  />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
                  {campSlots.map(sl => (
                    <View key={sl.id} style={styles.bigSlotCard}>
                      <Text style={styles.itemTitle}>{sl.slotTime}</Text>
                      <Text style={{ fontWeight: '900', color: THEME.primary, fontSize: 15, marginTop: 2 }}>
                        {sl.bookedCount} / {sl.maxCapacity}
                      </Text>
                    </View>
                  ))}
                </View>
              </NativeCard>

              <NativeCard>
                <Text style={styles.cardHeading}>
                  PATIENT REGISTRATIONS ({campRegistrations.length})
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}>
                  {(['ALL', 'checked_in', 'registered'] as const).map(f => (
                    <NativeChip
                      key={f}
                      label={f === 'ALL' ? 'All' : f === 'checked_in' ? 'Arrived' : 'Pending'}
                      active={campFilter === f}
                      onPress={() => onChangeFilter(f)}
                    />
                  ))}
                </View>
                {campRegistrations
                  .filter(r => campFilter === 'ALL' || r.status === campFilter)
                  .map(reg => {
                    const arrived = reg.status === 'checked_in';
                    return (
                      <View key={reg.id} style={styles.rowBox}>
                        <View style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle}>
                              #{reg.tokenNumber} • {reg.patientName}
                            </Text>
                            <Text style={styles.muted}>
                              {reg.age} Yrs • {reg.gender} • {reg.patientPhone}
                            </Text>
                          </View>
                          <NativeButton
                            label={arrived ? 'Arrived ✓' : 'Check-In'}
                            variant={arrived ? 'emerald' : 'primary'}
                            compact
                            onPress={() => void onToggleCheckIn(reg)}
                          />
                        </View>
                      </View>
                    );
                  })}
              </NativeCard>
            </>
          )}
        </>
      )}

      {/* Modal: Assign Staff to Camp Duty (Optometrist / Doctor / PRO / Driver) */}
      <Modal visible={showAssignDutyModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Assign Camp Duty</Text>
              <Pressable onPress={() => setShowAssignDutyModal(false)}>
                <MaterialCommunityIcons name="close" size={22} color={THEME.textMuted} />
              </Pressable>
            </View>
            <ScrollView style={{ marginTop: 10 }}>
              <Text style={[styles.muted, { marginBottom: 6 }]}>Duty Role</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {(['optometrist', 'doctor', 'pro', 'driver'] as const).map(rk => (
                  <NativeChip
                    key={rk}
                    label={rk === 'pro' ? 'PRO' : rk.charAt(0).toUpperCase() + rk.slice(1)}
                    active={dutyRole === rk}
                    onPress={() => setDutyRole(rk)}
                  />
                ))}
              </View>

              <Text style={[styles.muted, { marginBottom: 6 }]}>Select Staff Member</Text>
              <ScrollView style={{ maxHeight: 190, marginBottom: 12 }} nestedScrollEnabled>
                <View style={{ gap: 6 }}>
                  {staffOptions.map(st => {
                    const mId = st.membershipId || st.id;
                    const active = dutyMembershipId === mId;
                    const name = st.fullName || `${st.firstName || ''} ${st.lastName || ''}`.trim();
                    return (
                      <Pressable
                        key={mId}
                        onPress={() => setDutyMembershipId(mId)}
                        style={{
                          padding: 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: active ? THEME.primary : THEME.border,
                          backgroundColor: active ? '#EEF2FF' : '#F8FAFC',
                        }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '700', color: THEME.text }}>{name}</Text>
                        <Text style={styles.muted}>{st.designation || st.staffCategory || 'Staff'}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              <TextInput
                style={styles.input}
                placeholder="Optional duty note (e.g. Van #2, Refraction Kit)"
                value={dutyNote}
                onChangeText={setDutyNote}
              />

              <View style={{ marginTop: 12 }}>
                <NativeButton
                  label={assigningDuty ? 'Assigning...' : 'Confirm Assignment'}
                  variant="primary"
                  loading={assigningDuty}
                  onPress={async () => {
                    if (!activeCamp || !dutyMembershipId) {
                      modernAlert('Required', 'Please select a staff member to assign.');
                      return;
                    }
                    setAssigningDuty(true);
                    try {
                      await apiFetch(`/api/v1/camps/${activeCamp.id}/duties`, {
                        method: 'POST',
                        body: JSON.stringify({
                          dutyRole,
                          membershipId: dutyMembershipId,
                          note: dutyNote.trim(),
                        }),
                      });
                      setShowAssignDutyModal(false);
                      setDutyNote('');
                      feedback('Duty Assigned', `Assigned as ${dutyRole.toUpperCase()}.`);
                      await onRefresh();
                    } catch (err: any) {
                      modernAlert('Assignment Failed', err?.message || 'Unable to assign camp duty');
                    } finally {
                      setAssigningDuty(false);
                    }
                  }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Schedule New Medical Camp */}
      <Modal visible={showCreateCamp} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Schedule New Medical Camp</Text>
              <Pressable onPress={() => setShowCreateCamp(false)}>
                <MaterialCommunityIcons name="close" size={22} color={THEME.textMuted} />
              </Pressable>
            </View>
            <ScrollView style={{ marginTop: 8 }}>
              <TextInput style={styles.input} placeholder="Camp Title (e.g. Rural Eye Screening Camp)" value={campTitle} onChangeText={setCampTitle} />
              <TextInput style={styles.input} placeholder="Venue Name (e.g. Kundapura Community Hall)" value={venueName} onChangeText={setVenueName} />
              <TextInput style={styles.input} placeholder="Address / Landmark" value={address} onChangeText={setAddress} />
              <TextInput style={styles.input} placeholder="Camp Date (YYYY-MM-DD)" value={campDate} onChangeText={setCampDate} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Start (09:00)" value={startTime} onChangeText={setStartTime} />
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="End (14:00)" value={endTime} onChangeText={setEndTime} />
              </View>
              <TextInput style={styles.input} placeholder="Total Capacity (e.g. 60)" keyboardType="numeric" value={maxCapacity} onChangeText={setMaxCapacity} />
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowCreateCamp(false)} />
                <NativeButton label="Create Camp" icon="check" compact loading={creating} onPress={() => void handleCreateCamp()} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Register Walk-In Attendee */}
      <Modal visible={showRegModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Register Walk-in Attendee</Text>
              <Pressable onPress={() => setShowRegModal(false)}>
                <MaterialCommunityIcons name="close" size={22} color={THEME.textMuted} />
              </Pressable>
            </View>
            <View style={{ marginTop: 8 }}>
              <TextInput style={styles.input} placeholder="Patient Full Name" value={patName} onChangeText={setPatName} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[styles.input, { flex: 1 }]} placeholder="Age" keyboardType="numeric" value={patAge} onChangeText={setPatAge} />
                <TextInput style={[styles.input, { flex: 2 }]} placeholder="Mobile Number" keyboardType="phone-pad" value={patPhone} onChangeText={setPatPhone} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                {(['Male', 'Female', 'Other'] as const).map(g => (
                  <NativeChip key={g} label={g} active={patGender === g} onPress={() => setPatGender(g)} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
                <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowRegModal(false)} />
                <NativeButton label="Register" icon="check" variant="emerald" compact onPress={() => void handleRegisterPatient()} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

// ============================================================================
// 3. DUTY ROSTERS (CREATE TEMPLATE + COPY PREVIOUS + MULTI-SELECT ASSIGN)
// ============================================================================
interface MobileRosterSectionProps {
  shifts: any[];
  assignments: any[];
  canManage: boolean;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
}

export const MobileRosterSection: React.FC<MobileRosterSectionProps> = ({
  shifts,
  assignments,
  canManage,
  apiFetch,
  onRefresh,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [staff, setStaff] = useState<any[]>([]);
  const [showTplModal, setShowTplModal] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCode, setTplCode] = useState('');
  const [tplStart, setTplStart] = useState('08:00');
  const [tplEnd, setTplEnd] = useState('16:00');
  const [appliesTo, setAppliesTo] = useState<string[]>(['DOCTOR', 'NURSE', 'ALLIED_SUPPORT', 'RECEPTIONIST']);

  const [showCopyModal, setShowCopyModal] = useState(false);
  const [copyEndMode, setCopyEndMode] = useState<'week' | 'month' | 'no_expiry'>('week');

  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  const [selectedShiftId, setSelectedShiftId] = useState('');
  const [assignDate, setAssignDate] = useState(today);
  const [assignNotes, setAssignNotes] = useState('');

  useEffect(() => {
    if (showAssignModal && staff.length === 0) {
      void apiFetch<any[]>('/api/v1/employees')
        .then(res => setStaff(Array.isArray(res) ? res : []))
        .catch(() => {});
    }
  }, [showAssignModal, staff.length, apiFetch]);

  const handleCreateTemplate = async () => {
    if (!tplName.trim() || !tplCode.trim()) {
      modernAlert('Required', 'Shift name and code are required.');
      return;
    }
    try {
      await apiFetch('/api/v1/roster/shifts', {
        method: 'POST',
        body: JSON.stringify({
          name: tplName.trim(),
          code: tplCode.trim().toUpperCase(),
          startTime: tplStart.trim(),
          endTime: tplEnd.trim(),
          appliesToCategories: appliesTo,
        }),
      });
      setShowTplModal(false);
      setTplName('');
      setTplCode('');
      feedback('Template Created', 'Shift template saved.');
      await onRefresh();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Could not create template');
    }
  };

  const handleCopyPrevious = async () => {
    try {
      const res = await apiFetch<any>('/api/v1/roster/copy-previous', {
        method: 'POST',
        body: JSON.stringify({ endMode: copyEndMode }),
      });
      setShowCopyModal(false);
      feedback('Roster Copied', `Copied ${res?.copiedCount || 0} shift(s).`);
      await onRefresh();
    } catch (err: any) {
      modernAlert('Copy Failed', err?.message || 'No previous week shifts found.');
    }
  };

  const handleBulkAssign = async () => {
    const shiftId = selectedShiftId || shifts[0]?.id;
    if (selectedStaffIds.length === 0 || !shiftId || !/^\d{4}-\d{2}-\d{2}$/.test(assignDate)) {
      modernAlert('Required', 'Select at least 1 employee, a shift, and a valid date (YYYY-MM-DD).');
      return;
    }
    try {
      const res = await apiFetch<any>('/api/v1/roster/assignments/bulk', {
        method: 'POST',
        body: JSON.stringify({
          membershipIds: selectedStaffIds,
          shiftId,
          dates: [assignDate],
          notes: assignNotes.trim() || undefined,
        }),
      });
      setShowAssignModal(false);
      setSelectedStaffIds([]);
      setAssignNotes('');
      feedback(
        'Shifts Assigned',
        `Assigned ${res?.assignedCount || 0} slot(s)${res?.skippedCount ? ` (${res.skippedCount} skipped)` : ''}.`
      );
      await onRefresh();
    } catch (err: any) {
      modernAlert('Assignment Failed', err?.message || 'Could not assign shift');
    }
  };

  return (
    <View style={{ gap: 12 }}>
      {canManage && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <NativeButton
            label="New Template"
            icon="plus"
            variant="secondary"
            compact
            onPress={() => setShowTplModal(true)}
          />
          <NativeButton
            label="Copy Previous"
            icon="content-copy"
            variant="outline"
            compact
            onPress={() => setShowCopyModal(true)}
          />
          <NativeButton
            label="Assign Shift (Multi)"
            icon="account-multiple-check"
            variant="primary"
            compact
            onPress={() => {
              setSelectedShiftId(shifts[0]?.id || '');
              setShowAssignModal(true);
            }}
          />
        </View>
      )}

      {canManage && (
        <NativeCard>
          <Text style={styles.cardHeading}>SHIFT TEMPLATES ({shifts.length})</Text>
          {shifts.length === 0 ? (
            <Text style={styles.muted}>No shift templates configured yet.</Text>
          ) : (
            shifts.map(sh => (
              <View key={sh.id} style={styles.listRow}>
                <View style={styles.codeBadge}>
                  <Text style={styles.codeBadgeText}>{sh.code}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{sh.name}</Text>
                  <Text style={styles.muted}>
                    {sh.startTime} – {sh.endTime}
                    {Array.isArray(sh.appliesToCategories) && sh.appliesToCategories.length > 0
                      ? ` • ${sh.appliesToCategories.join(', ')}`
                      : ''}
                  </Text>
                </View>
              </View>
            ))
          )}
        </NativeCard>
      )}

      <NativeCard>
        <Text style={styles.cardHeading}>PUBLISHED DUTY ASSIGNMENTS ({assignments.length})</Text>
        {assignments.length === 0 ? (
          <Text style={styles.muted}>No duty assignments scheduled yet.</Text>
        ) : (
          assignments.slice(0, 20).map((a: any) => (
            <View key={a.id} style={styles.listRow}>
              <View style={styles.codeBadge}>
                <Text style={styles.codeBadgeText}>{String(a.date || '').slice(5)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>{a.employeeName || a.shiftName || 'Shift'}</Text>
                <Text style={styles.muted}>{a.shift?.code || a.shiftCode || a.shiftId}</Text>
              </View>
              <Text style={styles.statusText}>{String(a.status || 'scheduled').toUpperCase()}</Text>
            </View>
          ))
        )}
      </NativeCard>

      {/* Modal: Create Shift Template */}
      <Modal visible={showTplModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Create Shift Template</Text>
              <Pressable onPress={() => setShowTplModal(false)}>
                <MaterialCommunityIcons name="close" size={22} color={THEME.textMuted} />
              </Pressable>
            </View>
            <TextInput style={styles.input} placeholder="Shift Name" value={tplName} onChangeText={setTplName} />
            <TextInput style={styles.input} placeholder="Code (e.g. OPD-M1)" value={tplCode} onChangeText={setTplCode} autoCapitalize="characters" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Start (08:00)" value={tplStart} onChangeText={setTplStart} />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="End (16:00)" value={tplEnd} onChangeText={setTplEnd} />
            </View>
            <Text style={[styles.muted, { fontWeight: '700', marginBottom: 6 }]}>Applies to:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {APPLIES_TO_GROUPS.map(g => (
                <NativeChip
                  key={g.code}
                  label={g.label}
                  active={appliesTo.includes(g.code)}
                  onPress={() =>
                    setAppliesTo(prev =>
                      prev.includes(g.code) ? prev.filter(x => x !== g.code) : [...prev, g.code]
                    )
                  }
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowTplModal(false)} />
              <NativeButton label="Save Template" icon="check" compact onPress={() => void handleCreateTemplate()} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Copy Previous Roster */}
      <Modal visible={showCopyModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Copy Previous Roster</Text>
            <Text style={[styles.muted, { marginVertical: 8 }]}>Choose how long the copied roster stays active:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <NativeChip label="This Week" active={copyEndMode === 'week'} onPress={() => setCopyEndMode('week')} />
              <NativeChip label="This Month" active={copyEndMode === 'month'} onPress={() => setCopyEndMode('month')} />
              <NativeChip label="No Expiry" active={copyEndMode === 'no_expiry'} onPress={() => setCopyEndMode('no_expiry')} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowCopyModal(false)} />
              <NativeButton label="Copy Roster" icon="content-copy" compact onPress={() => void handleCopyPrevious()} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Multi-Select Assign Shift */}
      <Modal visible={showAssignModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { maxHeight: '86%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Assign Shift ({selectedStaffIds.length} selected)</Text>
              <Pressable onPress={() => setShowAssignModal(false)}>
                <MaterialCommunityIcons name="close" size={22} color={THEME.textMuted} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 }}>
              {shifts.map(sh => (
                <NativeChip
                  key={sh.id}
                  label={`${sh.code}`}
                  active={(selectedShiftId || shifts[0]?.id) === sh.id}
                  onPress={() => setSelectedShiftId(sh.id)}
                />
              ))}
            </View>
            <TextInput style={styles.input} placeholder="Date (YYYY-MM-DD)" value={assignDate} onChangeText={setAssignDate} />
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 6 }}>
              <NativeButton
                label="Select All"
                variant="secondary"
                compact
                onPress={() => setSelectedStaffIds(staff.map(e => String(e.membershipId || e.id)))}
              />
              <NativeButton label="Clear" variant="outline" compact onPress={() => setSelectedStaffIds([])} />
            </View>
            <ScrollView style={{ maxHeight: 200, marginBottom: 10 }}>
              {staff.map(emp => {
                const id = String(emp.membershipId || emp.id);
                const checked = selectedStaffIds.includes(id);
                return (
                  <Pressable
                    key={id}
                    onPress={() =>
                      setSelectedStaffIds(prev => (checked ? prev.filter(x => x !== id) : [...prev, id]))
                    }
                    style={[styles.checkRow, checked && styles.checkRowActive]}
                  >
                    <MaterialCommunityIcons
                      name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'}
                      size={20}
                      color={checked ? THEME.primary : THEME.textSubtle}
                    />
                    <Text style={styles.itemTitle}>{emp.fullName || emp.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowAssignModal(false)} />
              <NativeButton label={`Assign (${selectedStaffIds.length})`} icon="check" compact onPress={() => void handleBulkAssign()} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

// ============================================================================
// 4. ATTENDANCE OVERVIEW & MULTI-SELECT SET LEAVE / OVERRIDE (HR / ADMIN)
// ============================================================================
interface MobileAttendanceManageSectionProps {
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  canManage: boolean;
}

export const MobileAttendanceManageSection: React.FC<MobileAttendanceManageSectionProps> = ({
  apiFetch,
  canManage,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [mode, setMode] = useState<'weekly' | 'monthly'>('monthly');
  const [overview, setOverview] = useState<any>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [isPaid, setIsPaid] = useState(true);
  const [leaveDate, setLeaveDate] = useState(today);
  const [leaveReason, setLeaveReason] = useState('');
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [ovStatus, setOvStatus] = useState<'present' | 'half_day' | 'holiday' | 'absent'>('present');
  const [ovDate, setOvDate] = useState(today);
  const [ovReason, setOvReason] = useState('');

  const load = useCallback(async () => {
    if (!canManage) return;
    const res = await apiFetch<any>(`/api/v1/attendance/overview?mode=${mode}&month=${today.slice(0, 7)}`).catch(() => null);
    setOverview(res);
  }, [apiFetch, canManage, mode, today]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canManage) return null;

  const rows: any[] = Array.isArray(overview?.rows) ? overview.rows : [];

  const handleSetLeave = async () => {
    if (selectedIds.length === 0) {
      modernAlert('Select Staff', 'Tap employees below to select them first.');
      return;
    }
    try {
      const res = await apiFetch<any>('/api/v1/attendance/manage/set-leave', {
        method: 'POST',
        body: JSON.stringify({
          membershipIds: selectedIds,
          leaveTypeCode: isPaid ? 'casual_leave' : 'lop',
          isPaid,
          startDate: leaveDate,
          endDate: leaveDate,
          reason: leaveReason.trim() || 'Set by HR / Admin on mobile',
        }),
      });
      setShowLeaveModal(false);
      setSelectedIds([]);
      setLeaveReason('');
      feedback('Leave Saved', `Updated ${res?.count || 1} staff record(s).`);
      await load();
    } catch (err: any) {
      modernAlert('Failed', err?.message || 'Could not assign leave');
    }
  };

  const handleOverride = async () => {
    if (selectedIds.length === 0) {
      modernAlert('Select Staff', 'Tap employees below to select them first.');
      return;
    }
    try {
      const res = await apiFetch<any>('/api/v1/attendance/manage/override', {
        method: 'POST',
        body: JSON.stringify({
          membershipIds: selectedIds,
          date: ovDate,
          status: ovStatus,
          reason: ovReason.trim() || 'Override by HR / Admin on mobile',
        }),
      });
      setShowOverrideModal(false);
      setSelectedIds([]);
      setOvReason('');
      feedback('Override Saved', `Updated ${res?.count || 1} day(s).`);
      await load();
    } catch (err: any) {
      modernAlert('Failed', err?.message || 'Could not override attendance');
    }
  };

  return (
    <NativeCard>
      <View style={styles.rowBetween}>
        <Text style={styles.cardHeading}>ATTENDANCE OVERVIEW &amp; MANAGE</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <NativeChip label="Weekly" active={mode === 'weekly'} onPress={() => setMode('weekly')} />
          <NativeChip label="Monthly" active={mode === 'monthly'} onPress={() => setMode('monthly')} />
        </View>
      </View>

      {overview?.totals && (
        <View style={styles.miniStatRow}>
          <Text style={styles.miniStat}>Work: {overview.totals.workingDaysPerStaff}</Text>
          <Text style={[styles.miniStat, { color: THEME.emeraldDark }]}>P: {overview.totals.totalPresent}</Text>
          <Text style={[styles.miniStat, { color: THEME.amberDark }]}>Leave: {overview.totals.totalPaidLeaves}</Text>
          <Text style={[styles.miniStat, { color: THEME.rose }]}>Hol: {overview.totals.totalHolidays}</Text>
        </View>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
        <NativeButton
          label={`Set Leave (${selectedIds.length})`}
          icon="calendar-minus"
          variant="secondary"
          compact
          onPress={() => setShowLeaveModal(true)}
        />
        <NativeButton
          label={`Override (${selectedIds.length})`}
          icon="pencil-outline"
          variant="outline"
          compact
          onPress={() => setShowOverrideModal(true)}
        />
        <NativeButton
          label={selectedIds.length === rows.length && rows.length > 0 ? 'Clear' : 'Select All'}
          variant="secondary"
          compact
          onPress={() =>
            setSelectedIds(selectedIds.length === rows.length ? [] : rows.map(r => String(r.membershipId)))
          }
        />
      </View>

      {rows.slice(0, 20).map(r => {
        const id = String(r.membershipId);
        const checked = selectedIds.includes(id);
        return (
          <Pressable
            key={id}
            onPress={() => setSelectedIds(prev => (checked ? prev.filter(x => x !== id) : [...prev, id]))}
            style={[styles.checkRow, checked && styles.checkRowActive]}
          >
            <MaterialCommunityIcons
              name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={18}
              color={checked ? THEME.primary : THEME.textSubtle}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.itemTitle}>{r.employeeName}</Text>
              <Text style={styles.muted}>
                P:{r.presentDays} • L:{r.paidLeaveDays} • H:{r.holidayDays || 0} • Pay:{r.payableDays}
              </Text>
            </View>
          </Pressable>
        );
      })}

      {/* Set Leave Modal */}
      <Modal visible={showLeaveModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Set Leave ({selectedIds.length} staff)</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 8 }}>
              <NativeChip label="Paid Leave" active={isPaid} onPress={() => setIsPaid(true)} />
              <NativeChip label="LOP (Unpaid)" active={!isPaid} onPress={() => setIsPaid(false)} />
            </View>
            <TextInput style={styles.input} placeholder="Date (YYYY-MM-DD)" value={leaveDate} onChangeText={setLeaveDate} />
            <TextInput style={styles.input} placeholder="Reason / Audit Note" value={leaveReason} onChangeText={setLeaveReason} />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowLeaveModal(false)} />
              <NativeButton label="Save Leave" icon="check" compact onPress={() => void handleSetLeave()} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Override Modal */}
      <Modal visible={showOverrideModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Override Day ({selectedIds.length} staff)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 }}>
              {(['present', 'half_day', 'holiday', 'absent'] as const).map(st => (
                <NativeChip key={st} label={st.replace('_', ' ')} active={ovStatus === st} onPress={() => setOvStatus(st)} />
              ))}
            </View>
            <TextInput style={styles.input} placeholder="Date (YYYY-MM-DD)" value={ovDate} onChangeText={setOvDate} />
            <TextInput style={styles.input} placeholder="Reason / Audit Note" value={ovReason} onChangeText={setOvReason} />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowOverrideModal(false)} />
              <NativeButton label="Apply Override" icon="check" compact onPress={() => void handleOverride()} />
            </View>
          </View>
        </View>
      </Modal>
    </NativeCard>
  );
};

// ============================================================================
// 5. PAYROLL SETUP: 18 ON ROLL COMPONENTS & ADD STRUCTURE MODAL
// ============================================================================
interface MobilePayrollSetupCardProps {
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  canManage: boolean;
}

export const MobilePayrollSetupCard: React.FC<MobilePayrollSetupCardProps> = ({
  apiFetch,
  canManage,
}) => {
  const [components, setComponents] = useState<any[]>([]);
  const [structures, setStructures] = useState<any[]>([]);
  const [showAddStruct, setShowAddStruct] = useState(false);
  const [editingStructId, setEditingStructId] = useState<string | null>(null);
  const [stName, setStName] = useState('');
  const [stCode, setStCode] = useState('');
  const [stDesc, setStDesc] = useState('');
  const [stCodes, setStCodes] = useState<string[]>(['BASIC', 'VDA', 'HRA', 'SPECIAL']);
  const [showCompModal, setShowCompModal] = useState(false);
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [cpName, setCpName] = useState('');
  const [cpCode, setCpCode] = useState('');
  const [cpCategory, setCpCategory] = useState<'earning' | 'deduction'>('earning');

  const load = useCallback(async () => {
    if (!canManage) return;
    const [c, s] = await Promise.all([
      apiFetch<any[]>('/api/v1/payroll/setup/components').catch(() => []),
      apiFetch<any[]>('/api/v1/payroll/setup/structures').catch(() => []),
    ]);
    setComponents(Array.isArray(c) ? c : []);
    setStructures(Array.isArray(s) ? s : []);
  }, [apiFetch, canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canManage) return null;

  const handleSaveStructure = async () => {
    if (!stName.trim() || !stCode.trim()) {
      modernAlert('Required', 'Structure name and code are required.');
      return;
    }
    try {
      if (editingStructId) {
        await apiFetch(`/api/v1/payroll/setup/structures/${encodeURIComponent(editingStructId)}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: stName.trim(),
            code: stCode.trim().toUpperCase(),
            description: stDesc.trim(),
            componentCodes: stCodes,
          }),
        });
        feedback('Structure Updated', 'Salary structure updated.');
      } else {
        await apiFetch('/api/v1/payroll/setup/structures', {
          method: 'POST',
          body: JSON.stringify({
            name: stName.trim(),
            code: stCode.trim().toUpperCase(),
            description: stDesc.trim(),
            componentCodes: stCodes,
          }),
        });
        feedback('Structure Created', 'Salary structure saved.');
      }
      setEditingStructId(null);
      setShowAddStruct(false);
      setStName('');
      setStCode('');
      setStDesc('');
      await load();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Could not save structure');
    }
  };

  const handleSaveComponent = async () => {
    if (!cpName.trim() || !cpCode.trim()) {
      modernAlert('Required', 'Component name and code are required.');
      return;
    }
    try {
      if (editingCompId) {
        await apiFetch(`/api/v1/payroll/setup/components/${encodeURIComponent(editingCompId)}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: cpName.trim(),
            code: cpCode.trim().toUpperCase(),
            category: cpCategory,
          }),
        });
        feedback('Component Updated', 'Salary component updated.');
      } else {
        await apiFetch('/api/v1/payroll/setup/components', {
          method: 'POST',
          body: JSON.stringify({
            name: cpName.trim(),
            code: cpCode.trim().toUpperCase(),
            category: cpCategory,
            calculationType: 'fixed',
          }),
        });
        feedback('Component Created', 'Salary component saved.');
      }
      setEditingCompId(null);
      setShowCompModal(false);
      setCpName('');
      setCpCode('');
      await load();
    } catch (err: any) {
      modernAlert('Error', err?.message || 'Could not save component');
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <NativeCard>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>SALARY STRUCTURES ({structures.length})</Text>
          <NativeButton
            label="Add Structure"
            icon="plus"
            compact
            onPress={() => {
              setEditingStructId(null);
              setStName('');
              setStCode('');
              setStDesc('');
              setStCodes(['BASIC', 'VDA', 'HRA', 'SPECIAL']);
              setShowAddStruct(true);
            }}
          />
        </View>
        {structures.map(s => (
          <View key={s.id} style={styles.listRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemTitle}>{s.name}</Text>
              <Text style={styles.muted}>{s.code} • {s.description || 'Compensation template'}</Text>
            </View>
            <NativeButton
              label="Edit"
              icon="pencil-outline"
              variant="secondary"
              compact
              onPress={() => {
                let codes: string[] = [];
                try {
                  codes = Array.isArray(s.componentCodes) ? s.componentCodes : JSON.parse(s.componentCodes || '[]');
                } catch {
                  codes = [];
                }
                setEditingStructId(s.id);
                setStName(s.name || '');
                setStCode(s.code || '');
                setStDesc(s.description || '');
                setStCodes(codes);
                setShowAddStruct(true);
              }}
            />
          </View>
        ))}
      </NativeCard>

      <NativeCard>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>SALARY COMPONENTS ({components.length})</Text>
          <NativeButton
            label="Add"
            icon="plus"
            variant="secondary"
            compact
            onPress={() => {
              setEditingCompId(null);
              setCpName('');
              setCpCode('');
              setCpCategory('earning');
              setShowCompModal(true);
            }}
          />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {components.map(c => (
            <Pressable
              key={c.id}
              onPress={() => {
                setEditingCompId(c.id);
                setCpName(c.name || '');
                setCpCode(c.code || '');
                setCpCategory(c.category === 'deduction' ? 'deduction' : 'earning');
                setShowCompModal(true);
              }}
              style={[
                styles.badge,
                { backgroundColor: c.category === 'earning' ? '#DCFCE7' : '#FFE4E6', paddingHorizontal: 10, paddingVertical: 6 },
              ]}
            >
              <Text style={[styles.badgeText, { color: c.category === 'earning' ? THEME.emeraldDark : THEME.rose }]}>
                {c.code} ✎
              </Text>
            </Pressable>
          ))}
        </View>
      </NativeCard>

      <Modal visible={showCompModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>{editingCompId ? 'Edit Salary Component' : 'Add Salary Component'}</Text>
            <TextInput style={styles.input} placeholder="Component Name" value={cpName} onChangeText={setCpName} />
            <TextInput style={styles.input} placeholder="Code (e.g. ONCALL)" value={cpCode} onChangeText={setCpCode} autoCapitalize="characters" />
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <NativeChip label="Earning" active={cpCategory === 'earning'} onPress={() => setCpCategory('earning')} />
              <NativeChip label="Deduction" active={cpCategory === 'deduction'} onPress={() => setCpCategory('deduction')} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowCompModal(false)} />
              <NativeButton label="Save Component" icon="check" compact onPress={() => void handleSaveComponent()} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showAddStruct} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>{editingStructId ? 'Edit Salary Structure' : 'Add Salary Structure'}</Text>
            <TextInput style={styles.input} placeholder="Structure Name" value={stName} onChangeText={setStName} />
            <TextInput style={styles.input} placeholder="Code (e.g. STRUCT-OPTO)" value={stCode} onChangeText={setStCode} autoCapitalize="characters" />
            <TextInput style={styles.input} placeholder="Description" value={stDesc} onChangeText={setStDesc} />
            <Text style={[styles.muted, { fontWeight: '700', marginBottom: 6 }]}>Components:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {components.map(c => (
                <NativeChip
                  key={c.id}
                  label={c.code}
                  active={stCodes.includes(c.code)}
                  onPress={() =>
                    setStCodes(prev =>
                      prev.includes(c.code) ? prev.filter(x => x !== c.code) : [...prev, c.code]
                    )
                  }
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowAddStruct(false)} />
              <NativeButton label="Save Structure" icon="check" compact onPress={() => void handleSaveStructure()} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardHeading: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: THEME.textMuted },
  sectionHeading: { fontSize: 17, fontWeight: '900', color: THEME.text },
  itemTitle: { fontSize: 14, fontWeight: '700', color: THEME.text },
  muted: { fontSize: 12, color: THEME.textMuted, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1 },
  eventRowHoliday: { backgroundColor: '#FFF1F2', borderColor: '#FECDD3' },
  eventRowCamp: { backgroundColor: '#F5F7FF', borderColor: '#C7D2FE' },
  eventRowLeave: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  eventDate: { fontSize: 12, fontWeight: '800', width: 46 },
  eventTitle: { flex: 1, fontSize: 13, fontWeight: '700', color: THEME.text },
  bigCampTitle: { fontSize: 18, fontWeight: '900', color: THEME.text, lineHeight: 23 },
  campMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  campMetaText: { fontSize: 13, color: THEME.textMuted, flex: 1 },
  progressTrack: { height: 7, backgroundColor: '#E2E8F0', borderRadius: 6, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: 7, backgroundColor: THEME.primary, borderRadius: 6 },
  bigSlotCard: { minWidth: '46%', flexGrow: 1, padding: 12, borderRadius: 12, backgroundColor: THEME.surface, borderWidth: 1, borderColor: THEME.border },
  rowBox: { padding: 12, borderRadius: 12, backgroundColor: THEME.surface, borderWidth: 1, borderColor: THEME.border, marginTop: 8 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  codeBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: THEME.primarySoft },
  codeBadgeText: { fontSize: 11, fontWeight: '800', color: THEME.primary },
  statusText: { fontSize: 10, fontWeight: '800', color: THEME.emeraldDark },
  miniStatRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, padding: 8, backgroundColor: THEME.surface, borderRadius: 10 },
  miniStat: { fontSize: 12, fontWeight: '800', color: THEME.text },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, borderRadius: 10, borderWidth: 1, borderColor: '#F1F5F9', marginBottom: 6 },
  checkRowActive: { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  modalTitle: { fontSize: 16, fontWeight: '900', color: THEME.text, marginBottom: 6 },
  inlineForm: { marginTop: 10, padding: 12, backgroundColor: THEME.surface, borderRadius: 14, borderWidth: 1, borderColor: THEME.border },
  input: { borderWidth: 1, borderColor: THEME.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, backgroundColor: '#FFFFFF', marginBottom: 8, color: THEME.text },
  holidayItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
});
