import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export type ModernAlertButton = {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

export type ModernAlertTone = 'success' | 'error' | 'warning' | 'info';

interface QueuedAlert {
  id: string;
  title: string;
  message?: string;
  buttons: ModernAlertButton[];
  tone: ModernAlertTone;
}

type Listener = (alert: QueuedAlert) => void;
let activeListener: Listener | null = null;
const pendingBeforeMount: QueuedAlert[] = [];

function inferTone(title: string, message?: string): ModernAlertTone {
  const text = `${title} ${message || ''}`.toLowerCase();
  if (
    text.includes('rejected_outside') ||
    text.includes('outside geofence') ||
    text.includes('failed') ||
    text.includes('error') ||
    text.includes('denied') ||
    text.includes('blocked') ||
    text.includes('mismatch') ||
    text.includes('unable') ||
    text.includes('invalid')
  ) {
    return 'error';
  }
  if (
    text.includes('required') ||
    text.includes('warning') ||
    text.includes('revoke') ||
    text.includes('lost') ||
    text.includes('unavailable') ||
    text.includes('pending')
  ) {
    return 'warning';
  }
  if (
    text.includes('verified') ||
    text.includes('success') ||
    text.includes('saved') ||
    text.includes('approved') ||
    text.includes('updated') ||
    text.includes('enabled') ||
    text.includes('published') ||
    text.includes('created') ||
    text.includes('submitted') ||
    text.includes('completed') ||
    text.includes('copied')
  ) {
    return 'success';
  }
  return 'info';
}

export function modernAlert(
  title: string,
  message?: string,
  buttons?: ModernAlertButton[],
  tone?: ModernAlertTone
) {
  const normalizedButtons: ModernAlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];

  const payload: QueuedAlert = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    message,
    buttons: normalizedButtons,
    tone: tone || inferTone(title, message),
  };

  if (activeListener) {
    activeListener(payload);
  } else {
    pendingBeforeMount.push(payload);
  }
}

const TONE_META: Record<
  ModernAlertTone,
  { icon: keyof typeof Ionicons.glyphMap; color: string; bg: string; border: string }
> = {
  success: {
    icon: 'checkmark-circle',
    color: '#059669',
    bg: '#ECFDF5',
    border: '#A7F3D0',
  },
  error: {
    icon: 'alert-circle',
    color: '#DC2626',
    bg: '#FEF2F2',
    border: '#FECACA',
  },
  warning: {
    icon: 'warning',
    color: '#D97706',
    bg: '#FFFBEB',
    border: '#FDE68A',
  },
  info: {
    icon: 'information-circle',
    color: '#4F46E5',
    bg: '#EEF2FF',
    border: '#C7D2FE',
  },
};

export const ModernAlertHost: React.FC = () => {
  const [queue, setQueue] = useState<QueuedAlert[]>([]);

  useEffect(() => {
    const handler: Listener = alert => {
      setQueue(prev => [...prev, alert]);
    };
    activeListener = handler;
    if (pendingBeforeMount.length > 0) {
      const drained = pendingBeforeMount.splice(0, pendingBeforeMount.length);
      setQueue(prev => [...prev, ...drained]);
    }
    return () => {
      if (activeListener === handler) {
        activeListener = null;
      }
    };
  }, []);

  const current = queue[0] || null;

  const dismiss = (btn?: ModernAlertButton) => {
    setQueue(prev => prev.slice(1));
    if (btn?.onPress) {
      setTimeout(() => btn.onPress?.(), 10);
    }
  };

  if (!current) return null;
  const meta = TONE_META[current.tone];

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => dismiss()}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={[styles.iconBadge, { backgroundColor: meta.bg, borderColor: meta.border }]}>
            <Ionicons name={meta.icon} size={26} color={meta.color} />
          </View>

          <Text style={styles.title}>{current.title}</Text>

          {current.message ? (
            <ScrollView style={styles.messageScroll} showsVerticalScrollIndicator={false}>
              <Text style={styles.message}>{current.message}</Text>
            </ScrollView>
          ) : null}

          <View style={[styles.buttonRow, current.buttons.length > 2 && styles.buttonCol]}>
            {current.buttons.map((btn, idx) => {
              const isCancel = btn.style === 'cancel';
              const isDestructive = btn.style === 'destructive';
              return (
                <Pressable
                  key={`${current.id}-${idx}`}
                  onPress={() => dismiss(btn)}
                  style={({ pressed }) => [
                    styles.btn,
                    current.buttons.length <= 2 && { flex: 1 },
                    isCancel
                      ? styles.btnCancel
                      : isDestructive
                      ? styles.btnDestructive
                      : { backgroundColor: meta.color === '#4F46E5' ? '#4F46E5' : '#0F172A' },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text
                    style={[
                      styles.btnText,
                      isCancel ? styles.btnCancelText : styles.btnPrimaryText,
                    ]}
                  >
                    {btn.text || 'OK'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  messageScroll: {
    maxHeight: 240,
    marginBottom: 18,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    color: '#475569',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  buttonCol: {
    flexDirection: 'column',
  },
  btn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCancel: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  btnDestructive: {
    backgroundColor: '#DC2626',
  },
  btnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  btnCancelText: {
    color: '#334155',
  },
  btnPrimaryText: {
    color: '#FFFFFF',
  },
});
