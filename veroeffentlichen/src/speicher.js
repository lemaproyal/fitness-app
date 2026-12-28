/**
 * Lokaler Speicher von Fit mit 90. Der optionale Abgleich teilt nur den Trainingsplan.
 *
 *   zustand  — ein Datensatz "app": gewählte Einheit, Übungswahl, Sätze, Häkchen,
 *              Plyo-Namen, Kettlebell-Pool und die heutige Kettlebell-Reihenfolge
 *   clips    — je Übungsname ein Videoclip als Blob, damit er ohne Netz läuft
 *
 * Eigene Datenbank "fitmit90": Die Datenbank der alten App ("fitness") wird
 * nicht angefasst und nicht mehr gelesen.
 */

const DB_NAME = "fitmit90";
const DB_VERSION = 1;

let dbVersprechen = null;

function anfrage(req) {
  return new Promise((erfuellen, ablehnen) => {
    req.onsuccess = () => erfuellen(req.result);
    req.onerror = () => ablehnen(req.error);
  });
}

function oeffnen() {
  if (dbVersprechen) return dbVersprechen;
  dbVersprechen = new Promise((erfuellen, ablehnen) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("zustand")) db.createObjectStore("zustand", { keyPath: "id" });
      if (!db.objectStoreNames.contains("clips")) db.createObjectStore("clips", { keyPath: "schluessel" });
    };
    req.onsuccess = () => erfuellen(req.result);
    req.onerror = () => ablehnen(req.error);
    req.onblocked = () => ablehnen(new Error("Datenbank blockiert — andere Fenster der App schließen."));
  });
  return dbVersprechen;
}

/** Führt eine Transaktion aus und erfüllt erst, wenn sie abgeschlossen ist. */
async function transaktion(speicher, modus, arbeit) {
  const db = await oeffnen();
  const tx = db.transaction(speicher, modus);
  const ergebnis = await arbeit(tx.objectStore(speicher));
  await new Promise((erfuellen, ablehnen) => {
    tx.oncomplete = () => erfuellen();
    tx.onerror = () => ablehnen(tx.error);
    tx.onabort = () => ablehnen(tx.error ?? new Error("Transaktion abgebrochen"));
  });
  return ergebnis;
}

/** Clips hängen am Übungsnamen; Groß- und Kleinschreibung und Leerzeichen spielen keine Rolle. */
export const clipSchluessel = name => String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export const zustand = {
  async laden() {
    return transaktion("zustand", "readonly", s => anfrage(s.get("app")));
  },
  async lesen() {
    return (await this.laden())?.wert ?? null;
  },
  schreiben(wert, abgleich) {
    // Änderungen und zugehörige Vergleichsbasis müssen gemeinsam auf der Platte landen.
    const daten = structuredClone({ id: "app", wert, abgleich });
    this.letzteSicherung = transaktion("zustand", "readwrite", s => anfrage(s.put(daten)));
    return this.letzteSicherung;
  },
};

export const clips = {
  /** Alle Schlüssel, zu denen ein Clip liegt — ohne die Videodaten zu laden. */
  async schluessel() {
    return new Set(await transaktion("clips", "readonly", s => anfrage(s.getAllKeys())));
  },
  holen(name) {
    return transaktion("clips", "readonly", s => anfrage(s.get(clipSchluessel(name))));
  },
  async ordnerStand() {
    const eintraege = await transaktion("clips", "readonly", s => anfrage(s.getAll()));
    return new Map(eintraege.map(({ schluessel, name, ordnerId, dateiname }) =>
      [schluessel, { name, ordnerId, dateiname }]));
  },
  speichern(name, datei, ordnerId = null) {
    const datensatz = {
      schluessel: clipSchluessel(name),
      name: String(name).trim(),
      blob: datei,
      typ: datei.type || "video/mp4",
      groesse: datei.size,
      dateiname: datei.name ?? "",
      gespeichertAm: new Date().toISOString(),
    };
    if (!ordnerId) return transaktion("clips", "readwrite", s => anfrage(s.put(datensatz)));
    datensatz.ordnerId = ordnerId;
    return transaktion("clips", "readwrite", async s => {
      const alt = await anfrage(s.get(datensatz.schluessel));
      // Ein manuell zugewiesener Clip hat Vorrang, auch während eines Downloads.
      if (alt && (!alt.ordnerId || alt.ordnerId === ordnerId)) return null;
      return anfrage(s.put(datensatz));
    });
  },
  loeschen(name) {
    return transaktion("clips", "readwrite", s => anfrage(s.delete(clipSchluessel(name))));
  },
};

export function groesseText(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
