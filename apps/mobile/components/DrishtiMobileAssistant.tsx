import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

interface DrishtiMobileProps {
  apiFetch: <T = any>(path: string, init?: RequestInit) => Promise<T>;
  enabled: boolean;
  isHrAdmin: boolean;
}

interface Msg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  pendingAction?: {
    actionId: string;
    type: string;
    title: string;
    summary: string;
    payload: Record<string, any>;
    status?: 'pending' | 'confirmed' | 'cancelled';
  };
}

const DrishtiAnimatedEyes: React.FC<{ size?: number }> = ({ size = 28 }) => {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(anim, { toValue: 2, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(anim, { toValue: 3, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);

  const tx = anim.interpolate({ inputRange: [0, 1, 2, 3], outputRange: [0, 2.6, -2.6, 0] });
  const ty = anim.interpolate({ inputRange: [0, 1, 2, 3], outputRange: [0, -1.6, -1.6, 1.8] });

  const eyeSize = Math.round(size * 0.34);
  const pupilS = Math.max(5, Math.round(size * 0.19));

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#172554',
        borderWidth: 2,
        borderColor: '#818CF8',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Math.max(2, Math.round(size * 0.07)),
      }}
    >
      {[0, 1].map(idx => (
        <View
          key={idx}
          style={{
            width: eyeSize,
            height: eyeSize,
            borderRadius: eyeSize / 2,
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <Animated.View
            style={{
              width: pupilS,
              height: pupilS,
              borderRadius: pupilS / 2,
              backgroundColor: '#4F46E5',
              alignItems: 'center',
              justifyContent: 'center',
              transform: [{ translateX: tx }, { translateY: ty }],
            }}
          >
            <View
              style={{
                width: Math.max(3, Math.round(pupilS * 0.55)),
                height: Math.max(3, Math.round(pupilS * 0.55)),
                borderRadius: 99,
                backgroundColor: '#0F172A',
              }}
            />
            <View
              style={{
                position: 'absolute',
                top: 1,
                right: 1,
                width: Math.max(2, Math.round(pupilS * 0.32)),
                height: Math.max(2, Math.round(pupilS * 0.32)),
                borderRadius: 99,
                backgroundColor: '#FFFFFF',
              }}
            />
          </Animated.View>
        </View>
      ))}
    </View>
  );
};

export const DrishtiMobileAssistant: React.FC<DrishtiMobileProps> = ({
  apiFetch,
  enabled,
  isHrAdmin,
}) => {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<'en' | 'kn'>('en');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const popupOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(800),
        Animated.timing(popupOpacity, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.delay(2600),
        Animated.timing(popupOpacity, { toValue: 0, duration: 450, useNativeDriver: true }),
        Animated.delay(1800),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [open, popupOpacity]);
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: "Namaste! I'm Drishti, Prasad Netralaya's AI assistant. Ask me about leave balances, doctor cabins, shifts, holidays, or how to use any module.",
    },
  ]);

  if (!enabled) return null;

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;
    setInput('');
    setMessages(prev => [...prev, { id: `u-${Date.now()}`, role: 'user', text: clean }]);
    setLoading(true);
    try {
      const res = await apiFetch<any>('/api/v1/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ message: clean, language: lang }),
      });
      setMessages(prev => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: String(res.reply || 'Done.').replace(/\*\*/g, ''),
          pendingAction: res.pendingAction ? { ...res.pendingAction, status: 'pending' } : undefined,
        },
      ]);
    } catch (err: any) {
      setMessages(prev => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', text: err?.message || 'Unable to reach Drishti.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (msgId: string, action: NonNullable<Msg['pendingAction']>) => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/api/v1/ai/assistant/confirm', {
        method: 'POST',
        body: JSON.stringify({ type: action.type, payload: action.payload }),
      });
      setMessages(prev =>
        prev
          .map(m =>
            m.id === msgId && m.pendingAction
              ? { ...m, pendingAction: { ...m.pendingAction, status: 'confirmed' as const } }
              : m
          )
          .concat({
            id: `c-${Date.now()}`,
            role: 'assistant',
            text: res.message || 'Confirmed and audited.',
          })
      );
    } catch (err: any) {
      setMessages(prev => [
        ...prev,
        { id: `ce-${Date.now()}`, role: 'assistant', text: `Failed: ${err?.message || 'Action rejected'}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const quick =
    lang === 'kn'
      ? [
          'ನನ್ನ ರಜೆ ಬ್ಯಾಲೆನ್ಸ್',
          'ವೈದ್ಯರ ಕ್ಯಾಬಿನ್',
          'ಹಾಜರಾತಿ ಹೇಗೆ ಹಾಕುವುದು?',
          'ರಜೆ ಹೇಗೆ ಹಾಕುವುದು?',
          ...(isHrAdmin ? ['HR ಬಾಕಿ ಸಾರಾಂಶ'] : []),
        ]
      : [
          'My leave balance',
          'Doctor cabins today',
          'How to use Attendance?',
          'How to apply Leave?',
          ...(isHrAdmin ? ['HR pending summary'] : []),
        ];

  return (
    <>
      <View style={s.fabWrap}>
        <Animated.View style={[s.sidePopup, { opacity: popupOpacity }]}>
          <TouchableOpacity onPress={() => setOpen(true)} activeOpacity={0.85}>
            <Text style={s.fabText}>{lang === 'kn' ? 'ದೃಷ್ಟಿಯನ್ನು ಕೇಳಿ ✨' : 'Ask Drishti ✨'}</Text>
          </TouchableOpacity>
        </Animated.View>
        <TouchableOpacity
          onPress={() => setOpen(true)}
          activeOpacity={0.85}
          style={s.fabRound}
        >
          <DrishtiAnimatedEyes size={52} />
        </TouchableOpacity>
      </View>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.modalBg} onPress={() => setOpen(false)}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <View style={s.header}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <DrishtiAnimatedEyes size={32} />
                <View>
                  <Text style={s.headerTitle}>Drishti AI</Text>
                  <Text style={s.headerSub}>Prasad Netralaya Assistant</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TouchableOpacity
                  onPress={() => setLang(l => (l === 'en' ? 'kn' : 'en'))}
                  style={s.closeBtn}
                >
                  <Text style={{ color: '#FDE68A', fontWeight: '800', fontSize: 11 }}>
                    {lang === 'en' ? 'ಕನ್ನಡ' : 'EN'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setOpen(false)} style={s.closeBtn}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Close</Text>
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ maxHeight: 44, backgroundColor: '#F8FAFC', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}
              contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 8, gap: 6 }}
            >
              {quick.map(q => (
                <TouchableOpacity key={q} onPress={() => void sendPrompt(q)} style={s.chip}>
                  <Text style={s.chipText}>{q}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <ScrollView style={{ flex: 1, padding: 12 }} contentContainerStyle={{ gap: 8 }}>
              {messages.map(m => (
                <View key={m.id} style={{ alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
                  <View style={[s.bubble, m.role === 'user' ? s.userBubble : s.botBubble]}>
                    <Text style={{ fontSize: 13, color: m.role === 'user' ? '#FFFFFF' : '#0F172A' }}>
                      {m.text}
                    </Text>
                  </View>
                  {m.pendingAction && (
                    <View style={s.actionBox}>
                      <Text style={{ fontWeight: '800', fontSize: 12, color: '#78350F' }}>{m.pendingAction.title}</Text>
                      <Text style={{ fontSize: 11, color: '#92400E', marginTop: 2 }}>{m.pendingAction.summary}</Text>
                      {m.pendingAction.status === 'pending' ? (
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                          <TouchableOpacity
                            onPress={() => void handleConfirm(m.id, m.pendingAction!)}
                            style={s.confirmBtn}
                          >
                            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 11 }}>Confirm</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() =>
                              setMessages(prev =>
                                prev.map(x =>
                                  x.id === m.id && x.pendingAction
                                    ? { ...x, pendingAction: { ...x.pendingAction, status: 'cancelled' } }
                                    : x
                                )
                              )
                            }
                            style={s.cancelBtn}
                          >
                            <Text style={{ color: '#475569', fontWeight: '700', fontSize: 11 }}>Cancel</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#475569', marginTop: 4 }}>
                          {m.pendingAction.status === 'confirmed' ? 'CONFIRMED & AUDITED' : 'CANCELLED'}
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              ))}
              {loading && <ActivityIndicator color="#4F46E5" />}
            </ScrollView>

            <View style={s.inputRow}>
              <TextInput
                value={input}
                onChangeText={setInput}
                placeholder="Ask Drishti..."
                style={s.input}
                onSubmitEditing={() => void sendPrompt(input)}
              />
              <TouchableOpacity onPress={() => void sendPrompt(input)} style={s.sendBtn}>
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>Send</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};

const s = StyleSheet.create({
  fabWrap: {
    position: 'absolute',
    bottom: 22,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sidePopup: {
    backgroundColor: '#172554',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#818CF8',
  },
  fabRound: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 7,
  },
  fabText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  modalBg: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  sheet: { height: '78%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  header: { backgroundColor: '#172554', padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
  headerSub: { color: '#C7D2FE', fontSize: 11 },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 10 },
  chip: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  bubble: { maxWidth: '86%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  userBubble: { backgroundColor: '#4F46E5' },
  botBubble: { backgroundColor: '#F1F5F9' },
  actionBox: { marginTop: 6, width: '86%', backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', borderRadius: 14, padding: 10 },
  confirmBtn: { backgroundColor: '#059669', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  cancelBtn: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  inputRow: { flexDirection: 'row', padding: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0', gap: 8, alignItems: 'center' },
  input: { flex: 1, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13 },
  sendBtn: { backgroundColor: '#4F46E5', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
});
