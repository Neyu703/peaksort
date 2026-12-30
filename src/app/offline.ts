export function registerWorker(container: ServiceWorkerContainer | undefined): void {
  container?.register('./sw.js', { updateViaCache: 'none' }).catch((error: unknown) => {
    // Without the service worker the app still runs, only not offline.
    console.warn(error)
  })
}
