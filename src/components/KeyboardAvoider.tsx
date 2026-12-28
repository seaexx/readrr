import { ReactNode, useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, StyleProp, ViewStyle } from 'react-native';

interface Props {
  children: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

// Keeps content above the keyboard on both platforms. Android's edge-to-edge
// windows don't resize for the keyboard, so it needs padding like iOS. Its
// 'height' behavior does nothing next to a flex-1 className, and padding leaves a
// gap once the keyboard closes unless it's switched off then.
export default function KeyboardAvoider({ children, ...rest }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === 'ios' || open} {...rest}>
      {children}
    </KeyboardAvoidingView>
  );
}
