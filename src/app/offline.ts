export function registerWorker(container: ServiceWorkerContainer | undefined): void {
  container?.register('./sw.js', { updateViaCache: 'none' }).catch((error: unknown) => {
    // Without the service worker the app still runs, only not offline.
    console.warn(error)
  })
}

/** Asks the browser not to clear the offline files. Only when installed: in a tab some browsers would show a prompt. */
export function keepStorage(storage: StorageManager | undefined, installed: boolean): void {
  if (installed) storage?.persist().catch(() => undefined)
}
