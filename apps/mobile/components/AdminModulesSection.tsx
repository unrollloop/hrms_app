import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  ToastAndroid,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NativeButton, NativeCard, NativeChip, THEME } from './NativeUI';
import type { MobileNavKey } from './SideNavigationDrawer';

interface AdminModulesSectionProps {
  currentTab: MobileNavKey;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  centres: any[];
  activeOrgId: string;
  locationCoords: { latitude: number; longitude: number; accuracy: number } | null;
  onRefreshParent: () => Promise<void>;
}

const showFeedback = (title: string, msg: string) => {
  if (Platform.OS === 'android') {
    ToastAndroid.show(msg, ToastAndroid.SHORT);
  } else {
    Alert.alert(title, msg);
  }
};

export const AdminModulesSection: React.FC<AdminModulesSectionProps> = ({
  currentTab,
  apiFetch,
  centres,
  activeOrgId,
  locationCoords,
  onRefreshParent,
}) => {
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Data collections
  const [staffList, setStaffList] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [cabins, setCabins] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [reregRequests, setReregRequests] = useState<any[]>([]);
  const [orgPolicy, setOrgPolicy] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [orgProfile, setOrgProfile] = useState<any>(null);
  const [modulesList, setModulesList] = useState<any[]>([]);

  // Doctor Create / Edit modal
  const [showDoctorModal, setShowDoctorModal] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<any>(null);
  const [docName, setDocName] = useState('');
  const [docDisplayName, setDocDisplayName] = useState('');
  const [docSpecialty, setDocSpecialty] = useState('Ophthalmology');

  // Cabin Create / Assign modal
  const [showCabinModal, setShowCabinModal] = useState(false);
  const [cabinNumber, setCabinNumber] = useState('');
  const [cabinName, setCabinName] = useState('');
  const [assignModalCabin, setAssignModalCabin] = useState<any>(null);

  const loadTabData = useCallback(async () => {
    setLoading(true);
    try {
      if (currentTab === 'employees') {
        const res = await apiFetch<any[]>('/api/v1/staff').catch(() => []);
        setStaffList(Array.isArray(res) ? res : []);
      } else if (currentTab === 'admin-doctors') {
        const res = await apiFetch<any[]>('/api/v1/admin/doctors').catch(() => []);
        setDoctors(Array.isArray(res) ? res : []);
      } else if (currentTab === 'admin-doctor-cabins') {
        const [cabRes, docRes] = await Promise.all([
          apiFetch<any[]>('/api/v1/admin/doctor-cabins').catch(() => []),
          apiFetch<any[]>('/api/v1/admin/doctors').catch(() => []),
        ]);
        setCabins(Array.isArray(cabRes) ? cabRes : []);
        setDoctors(Array.isArray(docRes) ? docRes : []);
      } else if (currentTab === 'device-security') {
        const [devs, reqs, pol] = await Promise.all([
          apiFetch<any[]>('/api/v1/device-security/devices').catch(() => []),
          apiFetch<any[]>('/api/v1/device-security/reregistration-requests').catch(() => []),
          apiFetch<any>('/api/v1/device-security/policy').catch(() => null),
        ]);
        setDevices(Array.isArray(devs) ? devs : []);
        setReregRequests(Array.isArray(reqs) ? reqs : []);
        setOrgPolicy(pol);
      } else if (currentTab === 'audit') {
        const res = await apiFetch<any[]>('/api/v1/audit/logs').catch(() => []);
        setAuditLogs(Array.isArray(res) ? res : []);
      } else if (currentTab === 'settings') {
        const [prof, mods] = await Promise.all([
          apiFetch<any>('/api/v1/settings/profile').catch(() => null),
          apiFetch<any[]>('/api/v1/settings/modules').catch(() => []),
        ]);
        setOrgProfile(prof);
        setModulesList(Array.isArray(mods) ? mods : []);
      }
    } finally {
      setLoading(false);
    }
  }, [currentTab, apiFetch, activeOrgId]);

  useEffect(() => {
    void loadTabData();
  }, [loadTabData]);

  const handleCalibrateCentre = (centre: any) => {
    if (!locationCoords) {
      Alert.alert('GPS Unavailable', 'Acquire device GPS location first from Attendance & GPS or grant permission.');
      return;
    }
    Alert.alert(
      'Calibrate Hospital Geofence',
      `Set ${centre.name} perimeter center to your current GPS (${locationCoords.latitude.toFixed(5)}, ${locationCoords.longitude.toFixed(5)})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await apiFetch(`/api/v1/centres/${centre.id}/calibrate-geofence`, {
                method: 'POST',
                body: JSON.stringify({
                  latitude: locationCoords.latitude,
                  longitude: locationCoords.longitude,
                }),
              });
              showFeedback('Geofence Updated', `${centre.name} geofence updated to live GPS.`);
              await onRefreshParent();
            } catch (err: any) {
              Alert.alert('Calibration Failed', err?.message || 'Unable to update geofence');
            }
          },
        },
      ]
    );
  };

  const handleSaveDoctor = async () => {
    if (!docName.trim()) {
      Alert.alert('Required', 'Doctor full name is required.');
      return;
    }
    try {
      if (editingDoctor) {
        await apiFetch(`/api/v1/admin/doctors/${editingDoctor.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: docName.trim(),
            displayName: docDisplayName.trim() || docName.trim(),
            specialization: docSpecialty.trim(),
          }),
        });
        showFeedback('Doctor Updated', `${docName.trim()} updated.`);
      } else {
        await apiFetch('/api/v1/admin/doctors', {
          method: 'POST',
          body: JSON.stringify({
            name: docName.trim(),
            displayName: docDisplayName.trim() || docName.trim(),
            specialization: docSpecialty.trim(),
          }),
        });
        showFeedback('Doctor Added', `${docName.trim()} added to directory.`);
      }
      setShowDoctorModal(false);
      await loadTabData();
    } catch (err: any) {
      Alert.alert('Doctor Save Failed', err?.message || 'Unable to save doctor record');
    }
  };

  const handleToggleDoctorActive = async (doc: any, nextVal: boolean) => {
    try {
      await apiFetch(`/api/v1/admin/doctors/${doc.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextVal }),
      });
      showFeedback('Doctor Status', `${doc.displayName || doc.name} ${nextVal ? 'activated' : 'deactivated'}`);
      await loadTabData();
    } catch (err: any) {
      Alert.alert('Status Error', err?.message || 'Failed to update doctor status');
    }
  };

  const handleCreateCabin = async () => {
    if (!cabinNumber.trim()) {
      Alert.alert('Required', 'Cabin number is required.');
      return;
    }
    try {
      await apiFetch('/api/v1/admin/doctor-cabins', {
        method: 'POST',
        body: JSON.stringify({
          cabinNumber: cabinNumber.trim(),
          cabinName: cabinName.trim() || `Cabin ${cabinNumber.trim()}`,
          centreId: centres[0]?.id,
        }),
      });
      setShowCabinModal(false);
      setCabinNumber('');
      setCabinName('');
      showFeedback('Cabin Created', 'Doctor cabin saved.');
      await loadTabData();
    } catch (err: any) {
      Alert.alert('Cabin Error', err?.message || 'Unable to create cabin');
    }
  };

  const handleAssignCabinDoctor = (cabin: any, doc: any) => {
    Alert.alert(
      'Confirm Cabin Assignment',
      `Assign ${doc.displayName || doc.name} to Cabin ${cabin.cabinNumber}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Assign',
          onPress: async () => {
            try {
              await apiFetch(`/api/v1/admin/doctor-cabins/${cabin.id}/assign`, {
                method: 'POST',
                body: JSON.stringify({
                  doctorMembershipId: doc.membershipId,
                  confirmReassign: true,
                }),
              });
              setAssignModalCabin(null);
              showFeedback('Cabin Assigned', `Assigned ${doc.displayName || doc.name} to Cabin ${cabin.cabinNumber}`);
              await loadTabData();
            } catch (err: any) {
              Alert.alert('Assignment Failed', err?.message || 'Unable to assign cabin');
            }
          },
        },
      ]
    );
  };

  const handleDeviceStatusAction = (device: any, status: 'verified' | 'suspended' | 'revoked') => {
    Alert.alert(
      `Confirm Device ${status.toUpperCase()}`,
      `Mark ${device.employeeName || device.deviceModel} as ${status}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Proceed',
          style: status === 'revoked' ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await apiFetch(`/api/v1/device-security/devices/${device.id}/status`, {
                method: 'POST',
                body: JSON.stringify({
                  status,
                  reason: `Admin ${status} action from mobile app`,
                }),
              });
              showFeedback('Device Updated', `Device marked ${status}.`);
              await loadTabData();
            } catch (err: any) {
              Alert.alert('Action Failed', err?.message || 'Unable to update device status');
            }
          },
        },
      ]
    );
  };

  const handleReregDecision = async (reqId: string, decision: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/v1/device-security/reregistration-requests/${reqId}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reason: `Reviewed on Prasad Netralaya Android app (${decision})`,
        }),
      });
      showFeedback('Decision Saved', `Re-registration ${decision}.`);
      await loadTabData();
    } catch (err: any) {
      Alert.alert('Decision Failed', err?.message || 'Could not process request');
    }
  };

  const handleSetOrgChannelPolicy = async (policy: string) => {
    try {
      await apiFetch('/api/v1/device-security/policy/organisation', {
        method: 'PUT',
        body: JSON.stringify({ defaultChannelPolicy: policy }),
      });
      showFeedback('Policy Saved', `Attendance channel set to ${policy}`);
      await loadTabData();
    } catch (err: any) {
      Alert.alert('Policy Error', err?.message || 'Failed to update channel policy');
    }
  };

  if (loading) {
    return (
      <View style={{ paddingVertical: 40, alignItems: 'center', gap: 10 }}>
        <ActivityIndicator size="large" color={THEME.primary} />
        <Text style={styles.subText}>Loading live hospital module...</Text>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      {/* CENTRES & GEOFENCE */}
      {currentTab === 'centres' && (
        <>
          <Text style={styles.heading}>Hospital Campuses & Geofencing</Text>
          {centres.map(c => (
            <NativeCard key={c.id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>{c.name}</Text>
                  <Text style={styles.subText}>
                    {c.city || 'Udupi'} • Radius: {c.geofenceRadiusMeters || 150}m
                  </Text>
                  <Text style={styles.monoCoord}>
                    GPS: {Number(c.latitude || 0).toFixed(5)}, {Number(c.longitude || 0).toFixed(5)}
                  </Text>
                </View>
                <MaterialCommunityIcons name="map-marker-radius" size={24} color={THEME.primary} />
              </View>
              <View style={{ marginTop: 10 }}>
                <NativeButton
                  label="Set Geofence To My Location"
                  icon="crosshairs-gps"
                  variant="outline"
                  compact
                  onPress={() => handleCalibrateCentre(c)}
                />
              </View>
            </NativeCard>
          ))}
        </>
      )}

      {/* STAFF DIRECTORY */}
      {currentTab === 'employees' && (
        <>
          <Text style={styles.heading}>Staff Directory ({staffList.length})</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by staff name, code, or role..."
            style={styles.searchInput}
          />
          {staffList
            .filter(s => {
              if (!searchQuery.trim()) return true;
              const q = searchQuery.toLowerCase();
              return (
                (s.fullName || '').toLowerCase().includes(q) ||
                (s.staffCode || '').toLowerCase().includes(q) ||
                (s.roleName || s.designation || '').toLowerCase().includes(q)
              );
            })
            .slice(0, 60)
            .map((s, idx) => (
              <NativeCard key={s.id || s.membershipId || idx} style={styles.itemCard}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{s.fullName || `${s.firstName || ''} ${s.lastName || ''}`}</Text>
                    <Text style={styles.subText}>
                      {s.staffCode || 'STAFF'} • {s.designation || s.roleName || 'Workforce'}
                    </Text>
                    {s.departmentName ? <Text style={styles.subText}>{s.departmentName}</Text> : null}
                  </View>
                  <View style={[styles.pill, { backgroundColor: THEME.emeraldSoft }]}>
                    <Text style={[styles.pillText, { color: THEME.emeraldDark }]}>{s.status || 'Active'}</Text>
                  </View>
                </View>
              </NativeCard>
            ))}
        </>
      )}

      {/* ADMIN DOCTOR DIRECTORY */}
      {currentTab === 'admin-doctors' && (
        <>
          <View style={styles.rowBetween}>
            <Text style={styles.heading}>Doctor Directory ({doctors.length})</Text>
            <NativeButton
              label="Add Doctor"
              icon="account-plus"
              compact
              onPress={() => {
                setEditingDoctor(null);
                setDocName('');
                setDocDisplayName('');
                setDocSpecialty('Ophthalmology');
                setShowDoctorModal(true);
              }}
            />
          </View>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search doctors or specializations..."
            style={styles.searchInput}
          />
          {doctors
            .filter(d => !searchQuery.trim() || `${d.name} ${d.displayName} ${d.specialization}`.toLowerCase().includes(searchQuery.toLowerCase()))
            .map(doc => (
              <NativeCard key={doc.id} style={styles.itemCard}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{doc.displayName || doc.name}</Text>
                    <Text style={styles.subText}>
                      {doc.specialization || 'Specialist'} • Cabin {doc.cabinNumber || 'Unassigned'}
                    </Text>
                  </View>
                  <Switch
                    value={doc.isActive !== false}
                    onValueChange={val => void handleToggleDoctorActive(doc, val)}
                    trackColor={{ false: '#CBD5E1', true: '#A5B4FC' }}
                    thumbColor={doc.isActive !== false ? THEME.primary : '#94A3B8'}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <NativeButton
                    label="Edit Doctor"
                    icon="pencil-outline"
                    variant="secondary"
                    compact
                    onPress={() => {
                      setEditingDoctor(doc);
                      setDocName(doc.name || '');
                      setDocDisplayName(doc.displayName || doc.name || '');
                      setDocSpecialty(doc.specialization || 'Ophthalmology');
                      setShowDoctorModal(true);
                    }}
                  />
                </View>
              </NativeCard>
            ))}
        </>
      )}

      {/* ADMIN DOCTOR CABINS */}
      {currentTab === 'admin-doctor-cabins' && (
        <>
          <View style={styles.rowBetween}>
            <Text style={styles.heading}>Doctor Cabins ({cabins.length})</Text>
            <NativeButton
              label="Add Cabin"
              icon="door-open"
              compact
              onPress={() => setShowCabinModal(true)}
            />
          </View>
          {cabins.map(cab => (
            <NativeCard key={cab.id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>
                    Cabin {cab.cabinNumber} {cab.cabinName ? `• ${cab.cabinName}` : ''}
                  </Text>
                  <Text style={styles.subText}>
                    Assigned: {cab.assignedDoctorName || 'Vacant'} • Status: {cab.status || 'available'}
                  </Text>
                </View>
                <NativeButton
                  label="Assign"
                  icon="account-switch"
                  variant="outline"
                  compact
                  onPress={() => setAssignModalCabin(cab)}
                />
              </View>
            </NativeCard>
          ))}
        </>
      )}

      {/* DEVICE & SIM GOVERNANCE */}
      {currentTab === 'device-security' && (
        <>
          <Text style={styles.heading}>Device & SIM Security Governance</Text>
          <NativeCard style={styles.itemCard}>
            <Text style={styles.itemTitle}>Organisation Attendance Channel Policy</Text>
            <Text style={styles.subText}>
              Current Default: {orgPolicy?.effectivePolicy || orgPolicy?.defaultChannelPolicy || 'mobile_and_web'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {[
                { key: 'app_only', label: 'App Only' },
                { key: 'web_allowed', label: 'Web Allowed' },
                { key: 'mobile_and_web', label: 'Mobile & Web' },
              ].map(p => (
                <NativeChip
                  key={p.key}
                  label={p.label}
                  active={(orgPolicy?.defaultChannelPolicy || orgPolicy?.effectivePolicy) === p.key}
                  onPress={() => void handleSetOrgChannelPolicy(p.key)}
                />
              ))}
            </View>
          </NativeCard>

          {reregRequests.filter(r => r.status === 'pending').length > 0 && (
            <>
              <Text style={styles.subHeading}>Pending Re-registration Requests</Text>
              {reregRequests
                .filter(r => r.status === 'pending')
                .map(req => (
                  <NativeCard key={req.id} style={styles.itemCard}>
                    <Text style={styles.itemTitle}>{req.employeeName || req.deviceModel}</Text>
                    <Text style={styles.subText}>{req.reason || 'SIM change / handset update'}</Text>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                      <NativeButton
                        label="Approve"
                        icon="check"
                        variant="emerald"
                        compact
                        onPress={() => void handleReregDecision(req.id, 'approved')}
                      />
                      <NativeButton
                        label="Reject"
                        icon="close"
                        variant="danger"
                        compact
                        onPress={() => void handleReregDecision(req.id, 'rejected')}
                      />
                    </View>
                  </NativeCard>
                ))}
            </>
          )}

          <Text style={styles.subHeading}>Registered Handsets ({devices.length})</Text>
          {devices.map(dev => (
            <NativeCard key={dev.id} style={styles.itemCard}>
              <Text style={styles.itemTitle}>
                {dev.employeeName || 'Employee'} • {dev.deviceModel}
              </Text>
              <Text style={styles.subText}>
                {dev.platform} ({dev.osVersion}) • SIM: {dev.simStatus} • Key v{dev.keyVersion}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                <NativeButton
                  label="Verify"
                  variant="secondary"
                  compact
                  onPress={() => handleDeviceStatusAction(dev, 'verified')}
                />
                <NativeButton
                  label="Suspend"
                  variant="outline"
                  compact
                  onPress={() => handleDeviceStatusAction(dev, 'suspended')}
                />
                <NativeButton
                  label="Revoke"
                  variant="danger"
                  compact
                  onPress={() => handleDeviceStatusAction(dev, 'revoked')}
                />
              </View>
            </NativeCard>
          ))}
        </>
      )}

      {/* OPERATIONAL AUDIT LOG */}
      {currentTab === 'audit' && (
        <>
          <Text style={styles.heading}>Operational Audit Log ({auditLogs.length})</Text>
          {auditLogs.slice(0, 50).map((log, i) => (
            <NativeCard key={log.id || i} style={styles.itemCard}>
              <Text style={styles.itemTitle}>{log.action || log.eventType || 'Audit Event'}</Text>
              <Text style={styles.subText}>
                {log.actorName || log.actorUserId || 'System'} • {log.entityType || 'record'}
              </Text>
              <Text style={styles.monoCoord}>
                {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
              </Text>
            </NativeCard>
          ))}
        </>
      )}

      {/* ORGANISATION SETTINGS */}
      {currentTab === 'settings' && (
        <>
          <Text style={styles.heading}>Organisation Settings</Text>
          <NativeCard style={styles.itemCard}>
            <Text style={styles.itemTitle}>{orgProfile?.name || 'Prasad Netralaya'}</Text>
            <Text style={styles.subText}>
              Timezone: {orgProfile?.timezone || 'Asia/Kolkata'} • Currency: {orgProfile?.currency || 'INR'}
            </Text>
          </NativeCard>
          <NativeCard style={styles.itemCard}>
            <Text style={styles.itemTitle}>Enabled Hospital Modules</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {modulesList.map((m: any) => (
                <NativeChip
                  key={m.moduleKey}
                  label={m.moduleKey}
                  active={Boolean(m.enabled)}
                  onPress={() => {}}
                />
              ))}
            </View>
          </NativeCard>
        </>
      )}

      {/* MODAL: ADD / EDIT DOCTOR */}
      <Modal visible={showDoctorModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editingDoctor ? 'Edit Doctor Record' : 'Add Doctor'}</Text>
            <TextInput
              value={docName}
              onChangeText={setDocName}
              placeholder="Doctor Full Name (e.g. Dr. Anil Kumar)"
              style={styles.modalInput}
            />
            <TextInput
              value={docDisplayName}
              onChangeText={setDocDisplayName}
              placeholder="Display Name (e.g. Dr. Anil K.)"
              style={styles.modalInput}
            />
            <TextInput
              value={docSpecialty}
              onChangeText={setDocSpecialty}
              placeholder="Specialization / Department"
              style={styles.modalInput}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowDoctorModal(false)} />
              <NativeButton label="Save Doctor" icon="check" compact onPress={() => void handleSaveDoctor()} />
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL: CREATE CABIN */}
      <Modal visible={showCabinModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create Doctor Cabin</Text>
            <TextInput
              value={cabinNumber}
              onChangeText={setCabinNumber}
              placeholder="Cabin Number (e.g. 105)"
              style={styles.modalInput}
            />
            <TextInput
              value={cabinName}
              onChangeText={setCabinName}
              placeholder="Cabin Display Name (e.g. Retina Suite)"
              style={styles.modalInput}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <NativeButton label="Cancel" variant="secondary" compact onPress={() => setShowCabinModal(false)} />
              <NativeButton label="Create Cabin" icon="check" compact onPress={() => void handleCreateCabin()} />
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL: ASSIGN DOCTOR TO CABIN */}
      <Modal visible={Boolean(assignModalCabin)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Assign Doctor to Cabin {assignModalCabin?.cabinNumber}
            </Text>
            <View style={{ gap: 8, maxHeight: 320 }}>
              {doctors.slice(0, 12).map(doc => (
                <NativeButton
                  key={doc.id}
                  label={`${doc.displayName || doc.name} (${doc.specialization || 'Doctor'})`}
                  variant="outline"
                  compact
                  onPress={() => handleAssignCabinDoctor(assignModalCabin, doc)}
                />
              ))}
            </View>
            <View style={{ marginTop: 12, alignItems: 'flex-end' }}>
              <NativeButton label="Close" variant="secondary" compact onPress={() => setAssignModalCabin(null)} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: { fontSize: 17, fontWeight: '900', color: THEME.text },
  subHeading: { fontSize: 13, fontWeight: '800', color: '#475569', marginTop: 4 },
  itemCard: { gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  itemTitle: { fontSize: 14, fontWeight: '800', color: THEME.text },
  subText: { fontSize: 12, color: THEME.textMuted },
  monoCoord: { fontSize: 11, color: THEME.primary, fontWeight: '600', marginTop: 2 },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    color: THEME.text,
  },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  pillText: { fontSize: 11, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    elevation: 6,
  },
  modalTitle: { fontSize: 16, fontWeight: '900', color: THEME.text, marginBottom: 12 },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: THEME.text,
    marginBottom: 10,
  },
});
