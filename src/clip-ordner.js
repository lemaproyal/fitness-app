const VERBINDUNG = "fitmit90-clip-ordner";
const ABSCHNITT = 512 * 1024;
const HEX64 = /^[a-f0-9]{64}$/;
const bruecke = window.FitnessClipOrdner;
let naechsteId = 0;
const offeneAuftraege = new Map();

if (bruecke) bruecke.onmessage = ereignis => {
  const antwort = JSON.parse(ereignis.data);
  offeneAuftraege.get(antwort.id)?.(antwort);
};

function auftrag(aktion, verbindung, felder) {
  const id = ++naechsteId;
  return new Promise((fertig, fehler) => {
    function aufraeumen() {
      clearTimeout(zeitlimit);
      offeneAuftraege.delete(id);
    }
    const zeitlimit = setTimeout(() => {
      aufraeumen();
      fehler(new Error("Der PC antwortet gerade nicht."));
    }, 30000);
    offeneAuftraege.set(id, antwort => {
      aufraeumen();
      if (antwort.ok) fertig(antwort);
      else fehler(new Error(antwort.fehler));
    });
    try {
      bruecke.postMessage(JSON.stringify({ id, aktion, verbindung, ...felder }));
    } catch (e) {
      aufraeumen();
      fehler(e);
    }
  });
}

function verbindungPruefen(wert) {
  if (wert?.format !== VERBINDUNG || wert.port !== 5174
      || typeof wert.token !== "string" || !HEX64.test(wert.token)
      || typeof wert.fingerabdruck !== "string" || !HEX64.test(wert.fingerabdruck)
      || !Array.isArray(wert.adressen) || !wert.adressen.length
      || !wert.adressen.every(adresse => typeof adresse === "string" && /^\d{1,3}(\.\d{1,3}){3}$/.test(adresse))) {
    throw new Error("Das ist keine gültige Clip-Verbindungsdatei.");
  }
  const { format, adressen, port, token, fingerabdruck } = wert;
  return { format, adressen: [...new Set(adressen)].slice(0, 8), port, token, fingerabdruck };
}

export const pcClips = {
  verfuegbar: typeof bruecke?.postMessage === "function",
  verbindung() {
    try {
      return verbindungPruefen(JSON.parse(localStorage.getItem(VERBINDUNG)));
    } catch {
      return null;
    }
  },
  async verbinden(datei) {
    let verbindung;
    try {
      if (datei.size > 8192) throw new Error("Datei zu groß");
      verbindung = verbindungPruefen(JSON.parse(await datei.text()));
    } catch {
      throw new Error("Bitte wähle die Datei „Clip-Verbindung.json“ vom PC.");
    }
    // Eine funktionierende Verbindung erst durch eine geprüfte neue ersetzen.
    const liste = await this.liste(verbindung);
    localStorage.setItem(VERBINDUNG, JSON.stringify(verbindung));
    return { verbindung, liste };
  },
  async liste(verbindung) {
    const { adresse, dateien } = await auftrag("liste", verbindung);
    if (verbindung.adressen[0] !== adresse) {
      verbindung.adressen = [adresse, ...verbindung.adressen.filter(wert => wert !== adresse)].slice(0, 8);
      if (this.verbindung()?.token === verbindung.token) {
        localStorage.setItem(VERBINDUNG, JSON.stringify(verbindung));
      }
    }
    return { adresse, dateien: dateien.filter(clip =>
      HEX64.test(clip?.id) && typeof clip.dateiname === "string" && typeof clip.typ === "string"
      && clip.typ.startsWith("video/") && Number.isSafeInteger(clip.groesse) && clip.groesse > 0) };
  },
  async holen(verbindung, adresse, clip) {
    const teile = [];
    for (let start = 0; start < clip.groesse; start += ABSCHNITT) {
      const { daten } = await auftrag("abschnitt", verbindung, { adresse, clip: clip.id, start });
      const bytes = Uint8Array.from(atob(daten), zeichen => zeichen.charCodeAt(0));
      if (bytes.length !== Math.min(ABSCHNITT, clip.groesse - start)) {
        throw new Error("Ein Clip wurde unvollständig übertragen.");
      }
      teile.push(bytes);
    }
    return new File(teile, clip.dateiname, { type: clip.typ });
  },
};
