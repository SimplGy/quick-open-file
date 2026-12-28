/**
 * Ask the browser to mark this origin's storage as persistent so it is not
 * evicted under disk pressure. iOS WebKit can still drop it in some cases, so
 * treat a `true` result as a helpful signal, not a guarantee.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) {
    console.log('Persistent storage: API unavailable');
    return false;
  }
  try {
    const granted = await navigator.storage.persist();
    const persisted = await navigator.storage.persisted();
    console.log(`Persistent storage: granted=${granted} persisted=${persisted}`);
    return persisted;
  } catch (error) {
    console.warn('Persistent storage request failed', error);
    return false;
  }
}
