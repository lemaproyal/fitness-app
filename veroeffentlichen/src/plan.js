// ------------------------------------------------------------------ Plan

export const RICHTWERT = 15;
export const FARMERS_WALK = "Farmer’s Walk mit zwei Kettlebells";
const ruecken = ["Stange am Seilzug", "Klimmzugmaschine", "Rudern am Seilzug"];
const brust = ["Seilzug am Stuhl", "Butterfly auf der Schrägbank"];
const beine = ["Beinpresse", "Bosu Ball", "Pistol Squat", "Schlitten schieben"];
const schulter = [
  "Face Pull", FARMERS_WALK,
  "Rudern am Seilzug mit körpernahen Ellenbogen", "Vorgebeugtes Seitheben über Kreuz am Seilzug",
];
export const PLAN = {
  A: {
    titel: "Beine & Rücken",
    zeilen: [
      { gruppe: "Beine", optionen: ["Langhantel-Kniebeuge"], saetze: 3, haupt: true, fest: true },
      { gruppe: "Rücken", optionen: ruecken, saetze: 3, haupt: true },
      { gruppe: "Beine · Ergänzung", optionen: beine, saetze: 3 },
      { gruppe: "Rücken · Ergänzung", optionen: ruecken, wahl: 2, saetze: 2 },
      { gruppe: "Bizeps", optionen: ["Konzentrationscurls"], saetze: 2 },
    ],
  },
  B: {
    titel: "Brust & Schulter",
    zeilen: [
      { gruppe: "Brust", optionen: brust, saetze: 3, haupt: true },
      { gruppe: "Schulter", optionen: schulter, saetze: 3, haupt: true },
      { gruppe: "Beine", optionen: beine, saetze: 2 },
      { gruppe: "Trizeps", optionen: ["Trizeps am Kabelturm", "Seilzug mit Seil", "Seilzug mit Stange"], saetze: 3, haupt: true },
      { gruppe: "Griff und Tragen", optionen: [FARMERS_WALK], saetze: 2 },
    ],
  },
};
export const KRAFTTAGE = ["A", "B"];
export const AUSDAUERTAGE = [...KRAFTTAGE, "C"];
export const KRAFTNAMEN = Object.values(PLAN).flatMap(tag => tag.zeilen.flatMap(zeile => zeile.optionen));
export const MAX_GEWICHT = 9999.99;
export const KURZINFO_LAENGE = 120;
const WERTESCHLUESSEL = new Set([
  ...KRAFTNAMEN.map(name => "kraft:" + name),
  ...Array.from({ length: 10 }, (_, i) => ["kb:" + i, "ausdauer:" + i]).flat(),
]);

// --------------------------------------------------------------- Zustand

/** Baut aus dem Gespeicherten einen gültigen Zustand; Unpassendes fällt auf die Vorgabe zurück. */
function zeilenFormen(tag, gespeichert) {
  return PLAN[tag].zeilen.map((zeile, i) => {
    const alt = gespeichert?.[i];
    const altWahl = zeile.optionen.indexOf(alt?.name);
    const wahl = altWahl >= 0 ? altWahl : zeile.wahl ?? 0;
    const minimum = zeile.fest ? 1 : 0;
    const saetze = Number.isInteger(alt?.saetze) && alt.saetze >= minimum && alt.saetze <= RICHTWERT
      ? alt.saetze : zeile.saetze;
    const erledigt = Array.from({ length: saetze }, (_, s) => altWahl >= 0 && alt.erledigt?.[s] === true);
    return { name: zeile.optionen[wahl], saetze, erledigt };
  });
}

const namenKopieren = (alt, anzahl) => Array.from({ length: anzahl }, (_, i) =>
  typeof alt?.[i] === "string" ? alt[i].slice(0, 80) : "");

export function kurzinfoLesen(text) {
  if (typeof text !== "string") return "";
  // Einzeilige Eingabe, auch nach Einfügen aus der Zwischenablage. Eine
  // einzelne UTF-16-Hälfte kann etwa beim Kürzen eines Emojis entstehen.
  return text.slice(0, KURZINFO_LAENGE).replace(/[\p{Cc}\u2028\u2029]/gu, " ").replace(/\p{Cs}/gu, "�");
}

function trainingswerteLesen(alt) {
  const werte = {};
  for (const [schluessel, eintrag] of Object.entries(alt ?? {})) {
    if (!WERTESCHLUESSEL.has(schluessel)) continue;
    const kg = eintrag?.gewicht;
    const gewicht = typeof kg === "number" && kg >= 0 && kg <= MAX_GEWICHT && Number(kg.toFixed(2)) === kg
      ? kg : null;
    const kurzinfo = kurzinfoLesen(eintrag?.kurzinfo);
    if (gewicht !== null || kurzinfo !== "") werte[schluessel] = { gewicht, kurzinfo };
  }
  return werte;
}

export function ausdauerLesen(alt) {
  const pool = namenKopieren(alt?.pool, 10).map(name => name.trim());
  const ausdauer = { pool, A: [], B: [], C: [] };
  for (const tag of AUSDAUERTAGE) {
    if (!Array.isArray(alt?.[tag])) continue;
    const gewaehlt = new Set();
    for (const eintrag of alt[tag]) {
      const { index, minuten, erledigt } = eintrag ?? {};
      if (!Number.isInteger(index) || !pool[index] || gewaehlt.has(index)) continue;
      gewaehlt.add(index);
      ausdauer[tag].push({
        index,
        minuten: Number.isInteger(minuten) && minuten >= 1 && minuten <= 999 ? minuten : null,
        erledigt: erledigt === true,
      });
    }
  }
  return ausdauer;
}

export function zustandLesen(q) {
  const reihenfolge = Array.isArray(q?.reihenfolge) ? q.reihenfolge : [];
  return {
    tag: AUSDAUERTAGE.includes(q?.tag) ? q.tag : "A",
    einheiten: Object.fromEntries(KRAFTTAGE.map(t => [t, zeilenFormen(t, q?.einheiten?.[t])])),
    plyo: namenKopieren(q?.plyo, 6),
    pool: namenKopieren(q?.pool, 10),
    reihenfolge: [...new Set(reihenfolge.filter(i => Number.isInteger(i) && i >= 0 && i < 10))],
    ausdauer: ausdauerLesen(q?.ausdauer),
    trainingswerte: trainingswerteLesen(q?.trainingswerte),
  };
}

const LEERE_AUSDAUER_V22 = { pool: namenKopieren(null, 10), A: [], B: [] };

/** Nur Trainingsdaten teilen. Welcher Tab offen ist, entscheidet jedes Gerät selbst. */
export function trainingsplan({ einheiten, plyo, pool, reihenfolge, ausdauer, trainingswerte }) {
  const plan = { einheiten, plyo, pool, reihenfolge };
  // Ohne Eingaben bleiben auch ältere Vergleichsstände und offene Aufträge unverändert.
  if (gleich(ausdauer?.C, [])) {
    ausdauer = { ...ausdauer };
    delete ausdauer.C;
  }
  if (ausdauer !== undefined && !gleich(ausdauer, LEERE_AUSDAUER_V22)) plan.ausdauer = ausdauer;
  if (trainingswerte && Object.keys(trainingswerte).length) plan.trainingswerte = trainingswerte;
  return plan;
}

export function gleich(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object"
      || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length
    && keys.every(k => Object.hasOwn(b, k) && gleich(a[k], b[k]));
}

/** Für den Abgleich keine stillen Korrekturen und keine zusätzlichen Felder zulassen. */
export function istPlan(wert) {
  return gleich(wert, trainingsplan(zustandLesen(wert)));
}
