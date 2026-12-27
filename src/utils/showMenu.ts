import { Alert, AlertButton, Platform } from 'react-native';

// Alert used as an action menu. Android dialogs show at most three buttons and
// drop the rest, which hid Cancel on four-item menus and left no way out. There,
// Cancel gives up its slot and back / tapping outside dismisses instead. Android
// also stacks buttons bottom-up, so they're reversed to read in the given order.
export function showMenu(title: string | undefined, message: string | undefined, buttons: AlertButton[]) {
  let items = buttons;
  if (Platform.OS === 'android') {
    if (items.length > 3) items = items.filter((b) => b.style !== 'cancel');
    items = [...items].reverse();
  }
  Alert.alert(title ?? '', message, items, { cancelable: true });
}
