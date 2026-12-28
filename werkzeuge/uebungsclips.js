/** Private PC-Kopien für „Übernehmen“. Nur die fertige JSON-Zuordnung macht ein Video abrufbar. */
const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomBytes } = require("node:crypto");

const MAX_BYTES = 256 * 1024 * 1024;
const ENDUNGEN = new Map([
  ["video/mp4", ".mp4"], ["video/webm", ".webm"], ["video/quicktime", ".mov"],
  ["video/x-m4v", ".m4v"], ["video/3gpp", ".3gp"],
]);

function ablehnen(status, text) {
  throw Object.assign(new Error(text), { status });
}

function normalisieren(wert) {
  if (typeof wert !== "string" || /\p{Cc}/u.test(wert)) return "";
  const name = wert.trim().replace(/\s+/g, " ");
  return name.length <= 80 ? name : "";
}

function platz(name) {
  return createHash("sha256").update(name.toLowerCase()).digest("hex");
}

function uebungsclips(wurzel) {
  const privat = path.resolve(wurzel, ".clip-ordner");
  const ordner = path.join(privat, "uebungsclips");

  function bereit(anlegen) {
    for (const pfad of [path.resolve(wurzel), privat, ordner]) {
      if (anlegen && pfad !== path.resolve(wurzel)) {
        try { fs.mkdirSync(pfad, { mode: 0o700 }); }
        catch (fehler) { if (fehler.code !== "EEXIST") throw fehler; }
      }
      const info = fs.lstatSync(pfad, { throwIfNoEntry: false });
      if (!info && !anlegen) return false;
      if (!info?.isDirectory() || info.isSymbolicLink()) throw new Error("Ungültiger Clip-Ordner.");
    }
    return true;
  }

  function eintrag({ name, typ, id, groesse }) {
    const clip = { dateiname: name + ENDUNGEN.get(typ), typ, id, groesse };
    // Jede Übung hat einen eigenen Namensraum. Auch eine fremde ID in der
    // Zuordnung kann dadurch keine Datei einer anderen Übung ersetzen.
    const pfad = path.join(ordner, platz(name).slice(0, 16) + "-" + id + ENDUNGEN.get(typ));
    return { clip, pfad };
  }

  function lesen(key) {
    const datei = path.join(ordner, key + ".json");
    const info = fs.lstatSync(datei, { throwIfNoEntry: false });
    if (!info?.isFile() || info.nlink !== 1 || info.size > 2048) return null;
    const fd = fs.openSync(datei, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    let daten;
    try {
      const offen = fs.fstatSync(fd);
      if (offen.dev !== info.dev || offen.ino !== info.ino) return null;
      daten = JSON.parse(fs.readFileSync(fd, "utf8"));
    } catch (fehler) {
      if (fehler instanceof SyntaxError) return null;
      throw fehler;
    } finally { fs.closeSync(fd); }
    const { name, typ, id, groesse } = daten ?? {};
    if (!name || normalisieren(name) !== name || platz(name) !== key || !ENDUNGEN.has(typ) ||
        typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) ||
        !Number.isSafeInteger(groesse) || groesse < 1 || groesse > MAX_BYTES) return null;
    const wert = eintrag(daten);
    const video = fs.lstatSync(wert.pfad, { throwIfNoEntry: false });
    return video?.isFile() && video.nlink === 1 && video.size === groesse ? wert : null;
  }

  async function liste() {
    if (!bereit(false)) return [];
    return fs.readdirSync(ordner).filter(datei => /^[a-f0-9]{64}\.json$/.test(datei))
      .map(datei => lesen(datei.slice(0, 64))).filter(Boolean);
  }

  function uebungsname(anfrage) {
    let name;
    try { name = normalisieren(decodeURIComponent(anfrage.headers["x-fit-name"] ?? "")); }
    catch { ablehnen(400, "Ungültige Kodierung des Übungsnamens."); }
    if (!name) ablehnen(400, "Ungültiger Übungsname.");
    return name;
  }

  function entfernen(anfrage) {
    const key = platz(uebungsname(anfrage));
    if (!bereit(false)) return;
    const alt = lesen(key);
    if (!alt) return;
    // Ausschließlich die vom Dienst erstellte Kopie und ihre Zuordnung.
    fs.unlinkSync(path.join(ordner, key + ".json"));
    fs.unlinkSync(alt.pfad);
  }

  async function speichern(anfrage) {
    const name = uebungsname(anfrage);
    const typ = anfrage.headers["content-type"]?.trim().toLowerCase();
    if (!ENDUNGEN.has(typ)) ablehnen(415, "Nicht unterstütztes Videoformat.");
    const laenge = anfrage.headers["content-length"];
    if (laenge === undefined) ablehnen(411, "Dateigröße fehlt.");
    if (!/^\d+$/.test(laenge) || !Number(laenge)) ablehnen(400, "Ungültige Dateigröße.");
    const groesse = Number(laenge);
    if (groesse > MAX_BYTES) ablehnen(413, "Der Clip ist größer als 256 MiB.");

    bereit(true);
    const key = platz(name);
    const id = randomBytes(32).toString("hex");
    const daten = { name, typ, id, groesse };
    const neu = eintrag(daten);
    const teil = neu.pfad + ".part";
    const tmp = path.join(ordner, id + ".tmp");
    const datei = await fs.promises.open(teil, "wx", 0o600);
    let fertig = false;
    try {
      try {
        let bytes = 0;
        for await (const block of anfrage) {
          bytes += block.length;
          if (bytes > groesse) ablehnen(400, "Clip länger als angekündigt.");
          await datei.writeFile(block);
        }
        if (bytes !== groesse || anfrage.complete === false) ablehnen(400, "Unvollständiger Clip.");
        await datei.sync();
      } finally { await datei.close(); }

      // Kurzer synchroner Abschluss, damit parallele Uploads derselben Übung
      // jeweils genau die zuletzt veröffentlichte Kopie ablösen.
      bereit(true);
      const alt = lesen(key);
      fs.writeFileSync(tmp, JSON.stringify(daten), { flag: "wx", mode: 0o600, flush: true });
      fs.renameSync(teil, neu.pfad);
      fertig = true;
      fs.renameSync(tmp, path.join(ordner, key + ".json"));
      if (alt) {
        try { fs.unlinkSync(alt.pfad); }
        catch { console.warn("Die alte private Clip-Kopie konnte nicht entfernt werden."); }
      }
      return neu;
    } catch (fehler) {
      fs.rmSync(fertig ? neu.pfad : teil, { force: true });
      fs.rmSync(tmp, { force: true });
      throw fehler;
    }
  }

  return { speichern, liste, entfernen };
}

module.exports = { uebungsclips };
