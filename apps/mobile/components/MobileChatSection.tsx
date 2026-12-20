import React, { useState, useEffect, useCallback, useRef } from 'react';
import { modernAlert } from './ModernAlertModal';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Modal,
  Platform,
  ActivityIndicator,
} from 'react-native';

import { buildDeviceContextHeaders, safeParseJson } from './deviceSecurityClient';

interface MobileChatSectionProps {
  activeOrgId: string;
  isTabletOrDesktop: boolean;
  onUnreadCountChange?: (count: number) => void;
  apiBaseUrl?: string;
  externalAuthToken?: string | null;
  externalSessionUser?: { id: string; email: string; fullName: string } | null;
}

const DEFAULT_API_BASE = 'https://minihrms.unrollloop.com';

export const MobileChatSection: React.FC<MobileChatSectionProps> = ({
  activeOrgId,
  isTabletOrDesktop,
  onUnreadCountChange,
  apiBaseUrl: externalApiBaseUrl,
  externalAuthToken,
  externalSessionUser,
}) => {
  const [apiBaseUrl, setApiBaseUrl] = useState(externalApiBaseUrl || DEFAULT_API_BASE);
  const [authToken, setAuthToken] = useState<string | null>(externalAuthToken || null);
  const [sessionUser, setSessionUser] = useState<{ id: string; email: string; fullName: string } | null>(
    externalSessionUser || null
  );
  const [tenantHeader, setTenantHeader] = useState<string | null>(activeOrgId);

  // Login Form state (fallback only if opened unauthenticated)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    if (externalApiBaseUrl) setApiBaseUrl(externalApiBaseUrl);
  }, [externalApiBaseUrl]);

  useEffect(() => {
    if (externalAuthToken !== undefined) {
      setAuthToken(externalAuthToken);
      setTenantHeader(activeOrgId || null);
    }
    if (externalSessionUser !== undefined) {
      setSessionUser(externalSessionUser);
    }
  }, [externalAuthToken, externalSessionUser, activeOrgId]);

  // Messaging state
  const [eligibility, setEligibility] = useState<any>(null);
  const [preferences, setPreferences] = useState<any>(null);
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [draftText, setDraftText] = useState('');
  const [replyTo, setReplyTo] = useState<any>(null);
  const [sending, setSending] = useState(false);

  // Modals
  const [showNewModal, setShowNewModal] = useState(false);
  const [showPrefsModal, setShowPrefsModal] = useState(false);
  const [contacts, setContacts] = useState<any[]>([]);
  const [newGroupName, setNewGroupName] = useState('');

  const latestSeqRef = useRef<number>(0);

  const apiFetch = useCallback(
    async <T,>(path: string, opts: RequestInit = {}): Promise<T> => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...buildDeviceContextHeaders({ platform: Platform.OS }),
        ...(opts.headers as Record<string, string> | undefined),
      };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      if (tenantHeader) headers['X-Organisation-ID'] = tenantHeader;

      const res = await fetch(`${apiBaseUrl}${path}`, { ...opts, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err: any = new Error(data.error || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
      }
      return data as T;
    },
    [apiBaseUrl, authToken, tenantHeader]
  );

  useEffect(() => {
    if (sessionUser && tenantHeader !== null) {
      setTenantHeader(activeOrgId);
    }
  }, [activeOrgId, sessionUser, tenantHeader]);

  const handleLogin = async () => {
    setLoggingIn(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword.trim() }),
      });
      const json = await safeParseJson<any>(res);
      if (!res.ok) throw new Error(json.error || `Authentication failed (${res.status})`);

      setAuthToken(json.token);
      setTenantHeader(json.activeOrganisationId || null);
      setSessionUser({
        id: json.user?.id,
        email: json.user?.email,
        fullName: `${json.person?.firstName || ''} ${json.person?.lastName || ''}`.trim() || json.user?.email,
      });
      setActiveConvId(null);

      // Register push token cleanly for Android / iOS device
      const devicePlatform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
      await fetch(`${apiBaseUrl}/api/v1/messaging/push-tokens`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${json.token}`,
          ...(json.activeOrganisationId ? { 'X-Organisation-ID': json.activeOrganisationId } : {}),
        },
        body: JSON.stringify({
          platform: devicePlatform,
          token: `expo-push-${devicePlatform}-${json.user?.id}`,
          deviceName: `Prasad Netralaya ${Platform.OS} Device`,
        }),
      }).catch(() => undefined);
    } catch (err: any) {
      modernAlert('Sign-In Error', err.message || 'Unable to connect to hospital messaging service.');
    } finally {
      setLoggingIn(false);
    }
  };

  const refreshData = useCallback(async () => {
    if (!authToken) return;
    try {
      const elig = await apiFetch<any>('/api/v1/messaging/eligibility');
      setEligibility(elig);
      setPreferences(elig.preferences);

      if (!elig.allowed) {
        setConversations([]);
        setMessages([]);
        if (onUnreadCountChange) onUnreadCountChange(0);
        return;
      }

      const [convs, eligibleContacts] = await Promise.all([
        apiFetch<any[]>('/api/v1/messaging/conversations'),
        apiFetch<any[]>('/api/v1/messaging/contacts').catch(() => []),
      ]);
      setConversations(convs || []);
      setContacts(Array.isArray(eligibleContacts) ? eligibleContacts : []);
      const totalUnread = (convs || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      if (onUnreadCountChange) onUnreadCountChange(totalUnread);

      if (activeConvId) {
        const msgs = await apiFetch<any[]>(`/api/v1/messaging/conversations/${activeConvId}/messages`);
        setMessages(msgs || []);
        const maxSeq = (msgs || []).reduce((m, x) => Math.max(m, Number(x.seq || 0)), 0);
        if (maxSeq > latestSeqRef.current) latestSeqRef.current = maxSeq;
        await apiFetch(`/api/v1/messaging/conversations/${activeConvId}/read`, {
          method: 'POST',
          body: JSON.stringify({ upToSeq: maxSeq }),
        }).catch(() => undefined);
      }
    } catch (err: any) {
      if (err?.status === 403 || err?.status === 401) {
        setEligibility((prev: any) => ({ ...prev, allowed: false, reason: err.message }));
      }
    }
  }, [authToken, activeConvId, apiFetch, onUnreadCountChange]);

  useEffect(() => {
    if (authToken) {
      void refreshData();
    }
  }, [authToken, activeConvId, refreshData]);

  // Recoverable real-time sync fallback poller (every 4s while connected)
  useEffect(() => {
    if (!authToken || !eligibility?.allowed) return;
    const timer = setInterval(async () => {
      try {
        const sync = await apiFetch<any>(`/api/v1/messaging/sync?sinceSeq=${latestSeqRef.current}`);
        if (sync.latestSeq > latestSeqRef.current) {
          latestSeqRef.current = sync.latestSeq;
          if (sync.events?.some((e: any) => e.type === 'messaging.access_revoked')) {
            setEligibility((prev: any) => ({ ...prev, allowed: false, reason: 'Access revoked' }));
            return;
          }
          if (activeConvId) {
            const msgs = await apiFetch<any[]>(`/api/v1/messaging/conversations/${activeConvId}/messages`);
            setMessages(msgs || []);
          }
        }
        if (sync.conversations) {
          setConversations(sync.conversations);
          if (onUnreadCountChange) onUnreadCountChange(sync.unreadMessagesCount || 0);
        }
        if (sync.contacts) {
          setContacts(sync.contacts);
        }
      } catch (err: any) {
        if (err?.status === 403 || err?.status === 401) {
          setEligibility((prev: any) => ({ ...prev, allowed: false, reason: err.message }));
        }
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [authToken, eligibility?.allowed, activeConvId, apiFetch, onUnreadCountChange]);

  // Real-time mobile presence heartbeat
  useEffect(() => {
    if (!authToken || !eligibility?.allowed) return;
    void apiFetch('/api/v1/messaging/presence', {
      method: 'POST',
      body: JSON.stringify({ status: 'online' }),
    }).catch(() => undefined);
    const hb = setInterval(() => {
      void apiFetch('/api/v1/messaging/presence', {
        method: 'POST',
        body: JSON.stringify({ status: 'online' }),
      }).catch(() => undefined);
    }, 25000);
    return () => {
      clearInterval(hb);
      void apiFetch('/api/v1/messaging/presence', {
        method: 'POST',
        body: JSON.stringify({ status: 'offline' }),
      }).catch(() => undefined);
    };
  }, [authToken, eligibility?.allowed, apiFetch]);

  const handleSendMessage = async () => {
    if (!activeConvId || !draftText.trim()) return;
    setSending(true);
    try {
      const idemKey = `mob-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const sent = await apiFetch<any>(`/api/v1/messaging/conversations/${activeConvId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: draftText.trim(),
          replyToMessageId: replyTo?.id,
          idempotencyKey: idemKey,
        }),
      });
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
      setDraftText('');
      setReplyTo(null);
      void refreshData();
    } catch (err: any) {
      modernAlert('Cannot Send', err.message || 'Failed to deliver message');
    } finally {
      setSending(false);
    }
  };

  const handleOpenNewModal = async () => {
    try {
      const list = await apiFetch<any[]>('/api/v1/messaging/contacts');
      setContacts(list || []);
      setShowNewModal(true);
    } catch (err: any) {
      modernAlert('Error', err.message || 'Unable to fetch eligible contacts');
    }
  };

  const handleStartDirect = async (targetUserId: string) => {
    try {
      const conv = await apiFetch<any>('/api/v1/messaging/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      setShowNewModal(false);
      setActiveConvId(conv.id);
      void refreshData();
    } catch (err: any) {
      modernAlert('Blocked', err.message);
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      const conv = await apiFetch<any>('/api/v1/messaging/conversations/group', {
        method: 'POST',
        body: JSON.stringify({ name: newGroupName.trim(), scopeType: 'organisation' }),
      });
      setNewGroupName('');
      setShowNewModal(false);
      setActiveConvId(conv.id);
      void refreshData();
    } catch (err: any) {
      modernAlert('Denied', err.message);
    }
  };

  const handleReact = async (messageId: string, emoji: string) => {
    try {
      const reactions = await apiFetch<any[]>(`/api/v1/messaging/messages/${messageId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, reactions } : m)));
    } catch {
      // ignore
    }
  };

  const handleTogglePreference = async (key: string, val: boolean) => {
    try {
      const updated = await apiFetch<any>('/api/v1/messaging/preferences', {
        method: 'PUT',
        body: JSON.stringify({ [key]: val }),
      });
      setPreferences(updated);
    } catch (err: any) {
      modernAlert('Error', err.message);
    }
  };

  if (!authToken || !sessionUser) {
    return (
      <View style={styles.card}>
        <Text style={styles.cardLabel}>SECURE INTERNAL MESSAGING AUTHENTICATION</Text>
        <Text style={styles.title}>Connect to Chat &amp; Messages</Text>
        <Text style={styles.sub}>
          Individual authentication required. Real-time sync supports Android phones, tablets, Chromebooks &amp; iOS.
        </Text>

        {__DEV__ && (
          <>
            <Text style={styles.fieldLabel}>Gateway Endpoint (Dev Only)</Text>
            <View style={styles.endpointRow}>
              {[
                { label: 'Local API', url: Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://localhost:8787' },
                { label: 'Production Cloud', url: 'https://minihrms.unrollloop.com' },
              ].map(opt => (
                <TouchableOpacity
                  key={opt.label}
                  style={[styles.chip, apiBaseUrl === opt.url && styles.chipActive]}
                  onPress={() => setApiBaseUrl(opt.url)}
                >
                  <Text style={[styles.chipText, apiBaseUrl === opt.url && styles.chipTextActive]}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        <Text style={styles.fieldLabel}>Staff Email</Text>
        <TextInput
          style={styles.input}
          value={loginEmail}
          onChangeText={setLoginEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="staff@prasadnetralaya.org"
        />

        <Text style={styles.fieldLabel}>Password</Text>
        <TextInput
          style={styles.input}
          value={loginPassword}
          onChangeText={setLoginPassword}
          secureTextEntry
          placeholder="••••••••"
        />

        <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loggingIn}>
          {loggingIn ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Sign In &amp; Open Chat</Text>
          )}
        </TouchableOpacity>
      </View>
    );
  }

  if (eligibility && !eligibility.allowed) {
    return (
      <View style={[styles.card, { borderColor: '#FECDD3' }]}>
        <Text style={[styles.cardLabel, { color: '#DC2626' }]}>ACCESS RESTRICTED</Text>
        <Text style={styles.title}>
          {eligibility.accessMode === 'revoked' ? 'Messaging Access Revoked' : 'Messaging Not Enabled'}
        </Text>
        <Text style={styles.sub}>{eligibility.reason}</Text>
        <View style={styles.rowGap}>
          <TouchableOpacity style={styles.primaryBtn} onPress={refreshData}>
            <Text style={styles.primaryBtnText}>Re-check Entitlement</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => {
              setAuthToken(null);
              setSessionUser(null);
            }}
          >
            <Text style={styles.secondaryBtnText}>Switch Account</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const activeConv = conversations.find(c => c.id === activeConvId);
  const filteredConvs = conversations.filter(c =>
    !searchQuery.trim() || (c.displayName || '').toLowerCase().includes(searchQuery.toLowerCase())
  );
  const liveOnlineCount = contacts.filter(c => c.presence?.status === 'online').length;

  return (
    <View style={styles.wrapper}>
      {/* Identity Header Strip */}
      <View style={styles.identityBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.identityName}>{sessionUser.fullName}</Text>
          <Text style={styles.identityMeta}>
            {sessionUser.email} • {liveOnlineCount} online
          </Text>
        </View>
        <TouchableOpacity style={styles.smallBtn} onPress={() => setShowPrefsModal(true)}>
          <Text style={styles.smallBtnText}>Privacy</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.smallBtn} onPress={handleOpenNewModal}>
          <Text style={styles.smallBtnText}>+ New Chat</Text>
        </TouchableOpacity>
      </View>

      {/* Split Master-Detail for Tablet/Chromebook or Stacked on Mobile */}
      <View style={[styles.splitContainer, isTabletOrDesktop && styles.splitContainerDesktop]}>
        {/* Conversation List Pane */}
        {(isTabletOrDesktop || !activeConvId) && (
          <View style={[styles.listPane, isTabletOrDesktop && { width: 300 }]}>
            <TextInput
              style={styles.searchBox}
              placeholder="Search staff or conversations..."
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {filteredConvs.map(c => (
              <TouchableOpacity
                key={c.id}
                style={[styles.convItem, c.id === activeConvId && styles.convItemActive]}
                onPress={() => setActiveConvId(c.id)}
              >
                <View style={styles.convTop}>
                  <Text style={styles.convTitle} numberOfLines={1}>
                    {c.type === 'group' ? '👥 ' : ''}
                    {c.displayName}
                  </Text>
                  {c.unreadCount > 0 && (
                    <View style={styles.unreadPill}>
                      <Text style={styles.unreadText}>{c.unreadCount}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.convPreview} numberOfLines={1}>
                  {c.lastMessagePreview}
                </Text>
              </TouchableOpacity>
            ))}
            {searchQuery.trim().length > 0 && (
              <View style={{ marginTop: 10 }}>
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#64748B', marginBottom: 6 }}>
                  START NEW CHAT WITH STAFF
                </Text>
                {contacts
                  .filter(ct => {
                    const q = searchQuery.trim().toLowerCase();
                    return (
                      String(ct.fullName || '').toLowerCase().includes(q) ||
                      String(ct.designation || '').toLowerCase().includes(q) ||
                      String(ct.departmentName || '').toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 12)
                  .map(ct => (
                    <TouchableOpacity
                      key={ct.membershipId}
                      style={[styles.convItem, { borderColor: '#C7D2FE', backgroundColor: '#EEF2FF' }]}
                      onPress={() => void handleStartDirect(ct)}
                    >
                      <View style={styles.convTop}>
                        <Text style={styles.convTitle} numberOfLines={1}>
                          {ct.fullName}
                        </Text>
                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#4F46E5' }}>Message →</Text>
                      </View>
                      <Text style={styles.convPreview} numberOfLines={1}>
                        {ct.designation || 'Staff'}
                        {ct.departmentName ? ` • ${ct.departmentName}` : ''}
                      </Text>
                    </TouchableOpacity>
                  ))}
              </View>
            )}
          </View>
        )}

        {/* Thread Pane */}
        {(isTabletOrDesktop || activeConvId) && (
          <View style={styles.threadPane}>
            {!activeConv ? (
              <View style={styles.emptyThread}>
                <Text style={styles.sub}>Select a conversation to view real-time messages.</Text>
              </View>
            ) : (
              <>
                <View style={styles.threadHeader}>
                  {!isTabletOrDesktop && (
                    <TouchableOpacity onPress={() => setActiveConvId(null)} style={styles.backBtn}>
                      <Text style={styles.backBtnText}>←</Text>
                    </TouchableOpacity>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.threadTitle}>{activeConv.displayName}</Text>
                    <Text style={styles.threadMeta}>
                      {activeConv.type === 'group' ? `${activeConv.memberCount} members` : 'Private 1-to-1 Chat'}
                    </Text>
                  </View>
                </View>

                <ScrollView style={styles.messagesScroll}>
                  {messages.map(m => {
                    const isMine = m.senderUserId === sessionUser.id;
                    return (
                      <TouchableOpacity
                        key={m.id}
                        activeOpacity={0.85}
                        onLongPress={() => setReplyTo(m)}
                        style={[styles.msgBubble, isMine ? styles.msgMine : styles.msgTheirs]}
                      >
                        {!isMine && <Text style={styles.msgSender}>{m.senderName}</Text>}
                        {m.replyToSnippet && (
                          <View style={styles.replyQuote}>
                            <Text style={styles.replyQuoteText} numberOfLines={1}>
                              ↩ {m.replyToSnippet.senderName}: {m.replyToSnippet.body}
                            </Text>
                          </View>
                        )}
                        <Text style={[styles.msgBody, isMine && { color: '#FFFFFF' }]}>{m.body}</Text>
                        <View style={styles.msgFooter}>
                          <Text style={[styles.msgTime, isMine && { color: '#C7D2FE' }]}>
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {isMine ? (m.receiptStatus === 'read' ? ' ✓✓' : ' ✓') : ''}
                          </Text>
                          <TouchableOpacity onPress={() => handleReact(m.id, '👍')}>
                            <Text style={styles.quickReact}>👍</Text>
                          </TouchableOpacity>
                        </View>
                        {m.reactions && m.reactions.length > 0 && (
                          <Text style={styles.reactionsRow}>
                            {m.reactions.map((r: any) => `${r.emoji}${r.count}`).join('  ')}
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {replyTo && (
                  <View style={styles.replyBanner}>
                    <Text style={styles.replyBannerText} numberOfLines={1}>
                      Replying to {replyTo.senderName}: {replyTo.body}
                    </Text>
                    <TouchableOpacity onPress={() => setReplyTo(null)}>
                      <Text style={{ color: '#DC2626', fontWeight: '800' }}>✕</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <View style={styles.composerRow}>
                  <TextInput
                    style={styles.composerInput}
                    value={draftText}
                    onChangeText={setDraftText}
                    placeholder="Write message..."
                  />
                  <TouchableOpacity
                    style={[styles.sendBtn, sending && { opacity: 0.6 }]}
                    onPress={handleSendMessage}
                    disabled={sending}
                  >
                    <Text style={styles.sendBtnText}>Send</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        )}
      </View>

      {/* New Direct / Group Modal */}
      <Modal visible={showNewModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.title}>New Conversation or Group</Text>
            <Text style={styles.fieldLabel}>Create Group Channel</Text>
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="e.g. OT Team, Nursing Team"
                value={newGroupName}
                onChangeText={setNewGroupName}
              />
              <TouchableOpacity style={styles.primaryBtnSmall} onPress={handleCreateGroup}>
                <Text style={styles.primaryBtnText}>Create</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Direct Message Eligible Staff</Text>
            <ScrollView style={{ maxHeight: 220 }}>
              {contacts.map(c => (
                <TouchableOpacity
                  key={c.userId}
                  style={styles.contactRow}
                  onPress={() => handleStartDirect(c.userId)}
                >
                  <Text style={styles.convTitle}>{c.fullName}</Text>
                  <Text style={styles.convPreview}>
                    {c.roleLabel} • {c.organisationName}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity style={[styles.secondaryBtn, { marginTop: 12 }]} onPress={() => setShowNewModal(false)}>
              <Text style={styles.secondaryBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Privacy & Lock-Screen Preferences Modal */}
      <Modal visible={showPrefsModal && Boolean(preferences)} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.title}>Mobile Privacy &amp; Push Alerts</Text>
            {preferences &&
              [
                { key: 'hideLockScreenPreview', label: 'Hide Message Body on Lock Screen' },
                { key: 'showOnlineStatus', label: 'Show Online Status' },
                { key: 'showLastSeen', label: 'Show Last Seen Timestamp' },
                { key: 'readReceiptsEnabled', label: 'Send Read Receipts' },
                { key: 'androidPushEnabled', label: 'Android Push Notifications' },
                { key: 'iosPushEnabled', label: 'Future Apple iOS Push Alerts' },
              ].map(item => (
                <TouchableOpacity
                  key={item.key}
                  style={styles.prefRow}
                  onPress={() => handleTogglePreference(item.key, !preferences[item.key])}
                >
                  <Text style={styles.prefLabel}>{item.label}</Text>
                  <Text style={[styles.prefBadge, preferences[item.key] ? styles.prefOn : styles.prefOff]}>
                    {preferences[item.key] ? 'ON' : 'OFF'}
                  </Text>
                </TouchableOpacity>
              ))}
            <TouchableOpacity style={[styles.primaryBtn, { marginTop: 14 }]} onPress={() => setShowPrefsModal(false)}>
              <Text style={styles.primaryBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { gap: 12 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardLabel: { fontSize: 10, fontWeight: '800', color: '#4F46E5', letterSpacing: 1, marginBottom: 6 },
  title: { fontSize: 16, fontWeight: '900', color: '#0F172A' },
  sub: { fontSize: 12, color: '#64748B', marginTop: 4, marginBottom: 12 },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: '#334155', marginBottom: 4, marginTop: 6 },
  endpointRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: '#F1F5F9' },
  chipActive: { backgroundColor: '#4F46E5' },
  chipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 8,
  },
  quickPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 },
  quickPill: { backgroundColor: '#EEF2FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  quickPillText: { fontSize: 11, fontWeight: '700', color: '#4338CA' },
  primaryBtn: { backgroundColor: '#4F46E5', paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginTop: 6 },
  primaryBtnSmall: { backgroundColor: '#4F46E5', paddingHorizontal: 14, justifyContent: 'center', borderRadius: 12 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  secondaryBtn: { backgroundColor: '#F1F5F9', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center' },
  secondaryBtnText: { color: '#334155', fontSize: 12, fontWeight: '700' },
  rowGap: { flexDirection: 'row', gap: 8 },
  identityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  identityName: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  identityMeta: { fontSize: 10, color: '#64748B' },
  smallBtn: { backgroundColor: '#EEF2FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  smallBtnText: { fontSize: 11, fontWeight: '800', color: '#4338CA' },
  splitContainer: { minHeight: 420 },
  splitContainerDesktop: { flexDirection: 'row', gap: 12 },
  listPane: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  searchBox: {
    backgroundColor: '#F5F7FC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
  convItem: { padding: 10, borderRadius: 12, backgroundColor: '#F8FAFC' },
  convItemActive: { backgroundColor: '#EEF2FF', borderWidth: 1, borderColor: '#C7D2FE' },
  convTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  convTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A', flex: 1 },
  convPreview: { fontSize: 11, color: '#64748B', marginTop: 2 },
  unreadPill: { backgroundColor: '#4F46E5', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10 },
  unreadText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  threadPane: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    minHeight: 420,
  },
  emptyThread: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  threadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  backBtn: { backgroundColor: '#F1F5F9', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  backBtnText: { fontSize: 14, fontWeight: '900', color: '#334155' },
  threadTitle: { fontSize: 14, fontWeight: '900', color: '#0F172A' },
  threadMeta: { fontSize: 11, color: '#64748B' },
  messagesScroll: { flex: 1, maxHeight: 320, padding: 12, backgroundColor: '#F5F7FC' },
  msgBubble: { maxWidth: '82%', padding: 10, borderRadius: 14, marginBottom: 8 },
  msgMine: { alignSelf: 'flex-end', backgroundColor: '#4F46E5' },
  msgTheirs: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  msgSender: { fontSize: 10, fontWeight: '800', color: '#4F46E5', marginBottom: 2 },
  replyQuote: { backgroundColor: 'rgba(0,0,0,0.08)', padding: 4, borderRadius: 6, marginBottom: 4 },
  replyQuoteText: { fontSize: 10, color: '#475569' },
  msgBody: { fontSize: 13, color: '#0F172A' },
  msgFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 8 },
  msgTime: { fontSize: 10, color: '#64748B' },
  quickReact: { fontSize: 12 },
  reactionsRow: { fontSize: 11, marginTop: 4, backgroundColor: '#FFFFFF', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, alignSelf: 'flex-start' },
  replyBanner: { flexDirection: 'row', justifyContent: 'space-between', padding: 8, backgroundColor: '#EEF2FF' },
  replyBannerText: { fontSize: 11, color: '#3730A3', flex: 1 },
  composerRow: { flexDirection: 'row', padding: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 8 },
  composerInput: { flex: 1, backgroundColor: '#F5F7FC', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  sendBtn: { backgroundColor: '#4F46E5', paddingHorizontal: 16, justifyContent: 'center', borderRadius: 12 },
  sendBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  contactRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  prefRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  prefLabel: { fontSize: 13, fontWeight: '600', color: '#1E293B' },
  prefBadge: { fontSize: 11, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  prefOn: { backgroundColor: '#ECFDF5', color: '#047857' },
  prefOff: { backgroundColor: '#F1F5F9', color: '#64748B' },
});
