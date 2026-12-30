import { useState } from 'react';
import { View, Text, Modal, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SwapEndReason } from '../models/Swap';
import { fonts } from '../theme/fonts';
import { useThemeColors } from '../theme/colors';

const REASONS: { value: SwapEndReason; label: string }[] = [
  { value: 'wrong_book', label: 'Not the right book for me' },
  { value: 'no_time', label: "We couldn't arrange a time" },
  { value: 'no_reply', label: 'No reply' },
  { value: 'changed_mind', label: 'I changed my mind' },
];

interface Props {
  visible: boolean;
  otherUsername?: string;
  submitting: boolean;
  onEnd: (reason: SwapEndReason) => void;
  onCancel: () => void;
}

export default function EndSwapModal({ visible, otherUsername, submitting, onEnd, onCancel }: Props) {
  const ink = useThemeColors();
  const [reason, setReason] = useState<SwapEndReason | null>(null);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} onShow={() => setReason(null)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: ink.isDark ? '#111827' : '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 }}>
          <Text style={{ fontSize: 21, fontFamily: fonts.serifSemiBold, color: ink.heading, textAlign: 'center', marginBottom: 4 }}>
            End without swapping?
          </Text>
          <Text style={{ fontSize: 14, color: ink.muted, textAlign: 'center', marginBottom: 20 }}>
            This closes the chat for both of you, and no swap is counted. @{otherUsername} won't see your reason.
          </Text>

          {REASONS.map(({ value, label }) => {
            const selected = reason === value;
            return (
              <TouchableOpacity
                key={value}
                onPress={() => setReason(value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={{
                  borderWidth: 1.5,
                  borderColor: selected ? '#38B6FF' : ink.border,
                  borderRadius: 12,
                  padding: 14,
                  marginBottom: 10,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: selected ? '600' : '400', color: ink.strong }}>{label}</Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            onPress={() => reason && onEnd(reason)}
            disabled={!reason || submitting}
            style={{
              backgroundColor: reason ? '#ef4444' : ink.border,
              borderRadius: 12,
              padding: 16,
              alignItems: 'center',
              marginTop: 10,
              marginBottom: 12,
            }}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ fontSize: 16, fontWeight: '600', color: '#fff' }}>End Swap</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={onCancel} disabled={submitting} style={{ alignItems: 'center', padding: 8 }}>
            <Text style={{ fontSize: 15, color: ink.muted }}>Keep chatting</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
