/**
 * Meldet den Service Worker an und kümmert sich um Aktualisierungen.
 *
 * Service Worker laufen nur in einem sicheren Kontext: https oder localhost.
 * Über die WLAN-Adresse des Rechners (http://192.168.…) verweigert der Browser
 * die Anmeldung — dort läuft die App dann eben ohne Offline-Fähigkeit.
 */

/** Läuft die Seite in der Android-App (APK)? Die APK stellt dieses Objekt bereit. */
export const inAndroidApp = () => "FitnessAndroid" in window;

export async function serviceWorkerAnmelden() {
  if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
  try {
    const anmeldung = await navigator.serviceWorker.register("./sw.js", {
      scope: "./", updateViaCache: "none",
    });
    const pruefen = () => {
      if (!anmeldung.installing && navigator.onLine) {
        anmeldung.update().catch(() => { /* Offline bleibt die installierte Fassung aktiv. */ });
      }
    };
    if (anmeldung.active) pruefen();
    window.addEventListener("online", pruefen);
    window.addEventListener("pageshow", ev => { if (ev.persisted) pruefen(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) pruefen(); });
  } catch {
    // Bei nicht verfügbarer Registrierung bleibt die geladene Seite benutzbar.
  }
}

/**
 * Bittet den Browser, die Daten dauerhaft zu behalten. Ohne das darf er bei
 * Speicherdruck alles verwerfen. Die Chance steigt deutlich, sobald die App
 * zum Startbildschirm hinzugefügt wurde.
 */
export async function dauerhaftSpeichern() {
  if (!navigator.storage?.persist) return false;
  return await navigator.storage.persisted() || await navigator.storage.persist();
}

/**
 * Fängt die Einladung des Browsers zum Installieren ab, damit die App sie zu
 * einem passenden Zeitpunkt selbst anbieten kann.
 */
export function installationBeobachten({ beiVerfuegbar, beiInstalliert } = {}) {
  let einladung = null;

  window.addEventListener("beforeinstallprompt", ev => {
    ev.preventDefault();
    einladung = ev;
    beiVerfuegbar?.(async () => {
      einladung.prompt();
      const { outcome } = await einladung.userChoice;
      einladung = null;
      return outcome === "accepted";
    });
  });

  window.addEventListener("appinstalled", () => { einladung = null; beiInstalliert?.(); });

  // display-mode: standalone bedeutet, dass die App vom Startbildschirm läuft.
  // In der Android-App (APK) ist sie ohnehin installiert.
  const standalone = matchMedia("(display-mode: standalone)").matches;
  return { bereitsInstalliert: standalone || inAndroidApp() };
}
