// Some embedded browsers deny persistent storage. Keep the game and chat in the same tab in that case.
export function gameStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  for (const key of ['localStorage', 'sessionStorage'] as const) {
    try {
      const store = window[key];
      store.setItem('nt.storage-check', '1');
      store.removeItem('nt.storage-check');
      return store;
    } catch {
      // Try the tab next. If that is unavailable, only non-persistent settings can work.
    }
  }
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
}

export const gameStore = gameStorage();
