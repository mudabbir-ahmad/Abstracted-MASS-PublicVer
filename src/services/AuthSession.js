import * as SecureStore from 'expo-secure-store';

const USER_ID_KEY = 'auth_user_id';

export async function getStoredUserId() {
  try {
    const raw = await SecureStore.getItemAsync(USER_ID_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export async function setStoredUserId(userId) {
  try {
    if (userId == null) return;
    await SecureStore.setItemAsync(USER_ID_KEY, String(userId));
  } catch {
    /* ignore */
  }
}

export async function clearStoredUserId() {
  try {
    await SecureStore.deleteItemAsync(USER_ID_KEY);
  } catch {
    /* ignore */
  }
}

