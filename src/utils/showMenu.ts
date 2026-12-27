import { Alert, AlertButton, Platform } from 'react-native';

// Alert used as an action menu. Android dialogs show at most three buttons and
// drop the rest, which hid Cancel on four-item menus and left no way out. There,
// Cancel gives up its slot and back / tapping outside dismisses instead.
export function showMenu(title: string | undefined, message: string | undefined, buttons: AlertButton[]) {
  const items =
    Platform.OS === 'android' && buttons.length > 3
      ? buttons.filter((b) => b.style !== 'cancel')
      : buttons;
  Alert.alert(title ?? '', message, items, { cancelable: true });
}
