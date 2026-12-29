export function readPreference(key: string) {
  try {
    return localStorage.getItem('lifeos-' + key);
  } catch {
    return null;
  }
}
export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem('lifeos-' + key, value);
  } catch {
    /* Session only. */
  }
}
