import * as SecureStore from 'expo-secure-store';

const KEY = 'tapbridge.v1';

export function load(): any {
  try {
    return JSON.parse(SecureStore.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function save(v: unknown) {
  SecureStore.setItemAsync(KEY, JSON.stringify(v), {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  }).catch(() => {});
}
