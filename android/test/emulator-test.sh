#!/usr/bin/env bash
# Prüft die Debug-APK in einem laufenden Android-Emulator und hält jeden Schritt
# mit Screenshot und Protokoll fest. Läuft in GitHub Actions (.github/workflows/apk.yml).
#
#   bash android/test/emulator-test.sh <app-debug.apk> <ausgabeordner>
#
# Prüft die aktuelle App, Clip-Speicherung, Neustart und Offline-Start.

set -euo pipefail

APK="$1"
AUS="$2"
PAKET="de.lemaproyal.fitness.test"   # Debug-APK, siehe applicationIdSuffix in app/build.gradle
CDP="node $(dirname "$0")/cdp.mjs"
# Das Demo-Video der YouTube-Schnittstelle – öffentlich und einbettbar.
YOUTUBE_ID="M7lc1UVf-VE"
YOUTUBE_HERKUNFT="https://www.youtube-nocookie.com"

mkdir -p "$AUS"
PROTOKOLL="$AUS/protokoll.txt"
: > "$PROTOKOLL"
APP_PID=""

# Der Emulator aktualisiert gelegentlich Google-Play-Dienste und beendet dabei
# die gerade laufende WebView-App. Nur diese Systemzeilen fortlaufend sichern:
# der begrenzte Logcat-Puffer hätte sie nach zwei Minuten sonst verdrängt.
adb logcat -v time -s ActivityManager:I > "$AUS/activity-manager.txt" 2>&1 &
logcat_pid=$!

schritt() { echo; echo "== $*" | tee -a "$PROTOKOLL"; }
notiz()   { echo "$*" | tee -a "$PROTOKOLL"; }
bild()    { adb exec-out screencap -p > "$AUS/$1.png"; notiz "Screenshot: $1.png"; }
fehler()  {
  notiz "FEHLER: $*"
  bild "fehler" || true
  # Ein Neuversuch ist nur zulässig, wenn Android den gerade getesteten Prozess
  # wegen des Neustarts der Google-Play-Dienste tatsächlich beendet hat.
  if [ -n "$APP_PID" ] && [ -z "$(adb shell pidof "$PAKET" | tr -d '\r' || true)" ] \
    && grep -E "Killing $APP_PID:de\\.lemaproyal\\.fitness\\.test/.*depends on provider com\\.google\\.android\\.gms" \
         "$AUS/activity-manager.txt" > /dev/null; then
    notiz "SYSTEM-ABBRUCH: Android beendete PID $APP_PID wegen Google-Play-Diensten"
    exit 75
  fi
  exit 1
}

# Bei jedem Abbruch – auch durch set -e ohne fehler() – das Android-Protokoll sichern.
logcat_sichern() {
  local code=$?
  if [ -n "${server_pid:-}" ]; then kill "$server_pid" 2>/dev/null || true; fi
  if [ -n "${clip_server_pid:-}" ]; then kill "$clip_server_pid" 2>/dev/null || true; fi
  kill "$logcat_pid" 2>/dev/null || true
  if [ "$code" -ne 0 ]; then
    adb logcat -d -b crash > "$AUS/logcat-abstuerze.txt" 2>&1 || true
    adb logcat -d -t 1500 > "$AUS/logcat.txt" 2>&1 || true
  fi
}
trap logcat_sichern EXIT

# Reste eines abgebrochenen ersten Versuchs (emulator-lauf.sh) entfernen: Flugmodus aus
# Schritt 12 und Testdateien, die sonst als „… (1).json“ neu angelegt würden.
adb shell cmd connectivity airplane-mode disable > /dev/null 2>&1 || true
adb shell 'rm -f /sdcard/Download/fitness-*' > /dev/null 2>&1 || true
js()      { $CDP "$@"; }
erwarte() { [ "$2" = "$3" ] || fehler "$1 – erwartet $3, erhalten ${2:-(nichts)}"; notiz "OK: $1"; }

# Die DevTools der WebView hängen an der Prozessnummer – nach jedem Neustart neu verbinden.
devtools_verbinden() {
  local pid=""
  for _ in $(seq 1 30); do
    pid=$(adb shell pidof "$PAKET" | tr -d '\r' || true)
    [ -n "$pid" ] && break
    sleep 1
  done
  [ -n "$pid" ] || fehler "App-Prozess läuft nicht"
  APP_PID="$pid"
  adb forward --remove-all
  adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" > /dev/null
}

# Ist die Seite mit diesem Dateinamen fertig geladen – und wirklich die App? Scheitert ein
# Aufruf, zeigt die WebView kurz ihre eigene Fehlerseite unter derselben Adresse; die hat
# kein Programm-Skript der App (belegt: so rutschte ein Lauf auf die Offline-Seite durch).
app_seite_fertig() {
  [ "$(js "return location.pathname.endsWith('/$1') && document.readyState === 'complete'
             && !!document.querySelector('script[type=module][src]')" 2>/dev/null || true)" = "true" ]
}

# Wie ein Tipp aufs App-Symbol. Läuft die App schon, kommt sie so nach vorn,
# statt dass Android ein zweites Fenster öffnet.
symbol_antippen() {
  adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER \
    -n "$PAKET/de.lemaproyal.fitness.MainActivity"
}

# Adresse der Offline-Seite, falls die App sie gerade zeigt (sonst leer).
offline_seite() {
  curl -s http://localhost:9222/json | grep -o '"url": *"file:///android_asset/offline.html[^"]*"' | head -1 || true
}

app_starten() {
  symbol_antippen >> "$PROTOKOLL"
  devtools_verbinden
  startseite_abwarten
}

# Wartet bis zu 2 Minuten auf die Startseite der App. Direkt nach dem Emulator-Start
# scheitert der erste Aufruf gelegentlich (belegt: ERR_NAME_NOT_RESOLVED) – erscheint
# die Offline-Seite, tippt der Test wie ein Nutzer „Erneut versuchen“ (höchstens
# dreimal, jeder Versuch mit Grund im Protokoll). Schritt 12 erzwingt diesen Weg.
# TIPPS zählt die Tipps auf „Erneut versuchen“ – Schritt 12 prüft, dass es welche gab.
startseite_abwarten() {
  local offline
  TIPPS=0
  for _ in $(seq 1 60); do
    if app_seite_fertig ""; then
      return 0
    fi
    offline=$(offline_seite)
    if [ -n "$offline" ] && [ "$TIPPS" -lt 3 ]; then
      TIPPS=$((TIPPS + 1))
      notiz "Offline-Seite ($TIPPS. Mal): $offline – tippe „Erneut versuchen“"
      # Über die DevTools statt uiautomator: dessen Abbild scheitert an WebView-Seiten oft
      # („could not get idle state“). Ein Klick auf den Link ist derselbe Weg wie ein Tipp.
      CDP_SEITE="file:///android_asset/offline.html" \
        js "document.querySelector('a').click(); return true" > /dev/null \
        || fehler "„Erneut versuchen“ ließ sich nicht antippen"
      # Erst weiterzählen, wenn die Offline-Seite verlassen wurde – sonst träfe der
      # nächste Durchlauf noch dieselbe Seite und verbrauchte einen Tipp doppelt.
      for _ in $(seq 1 10); do
        [ -z "$(offline_seite)" ] && break
        sleep 1
      done
    fi
    sleep 2
  done
  notiz "Offene Seiten der App: $(curl -s http://localhost:9222/json | grep -o '"url": *"[^"]*"' | tr '\n' ' ')"
  fehler "Startseite lädt nicht"
}

# Tippt auf das Element mit diesem Merkmal, z. B. tippen_auf resource-id android:id/button1
# (OK im Dialog). Beide Argumente sind Teil eines grep -E-Musters – Sonderzeichen wie
# . ( + im Wert wären zu maskieren. Für Seiteninhalte der WebView nicht geeignet – deren
# Abbild scheitert oft; dort per DevTools klicken.
tippen_auf() {
  local grenzen="" versuch
  # Die WebView baut ihren Bedienungshilfen-Baum erst beim ersten Abbild auf – daher
  # bis zu dreimal nachsehen.
  for versuch in 1 2 3; do
    # Nicht nach /sdcard – dort tauchte die Datei in der Dateiauswahl auf.
    adb shell uiautomator dump /data/local/tmp/ansicht.xml > /dev/null \
      || fehler "uiautomator-Abbild gescheitert"
    grenzen=$(adb shell cat /data/local/tmp/ansicht.xml | tr -d '\r' \
      | grep -oE "$1=\"$2\"[^>]*bounds=\"\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]\"" \
      | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | head -1 || true)
    [ -n "$grenzen" ] && break
    sleep 1
  done
  [ -n "$grenzen" ] || fehler "Element $1=$2 nicht gefunden"
  read -r x1 y1 x2 y2 <<< "$(echo "$grenzen" | tr -c '0-9' ' ')"
  adb shell input tap $(( (x1 + x2) / 2 )) $(( (y1 + y2) / 2 ))
}

# Ein frisch gestarteter Emulator ist manchmal noch offline. Scheitert danach noch
# die Namensauflösung, fängt startseite_abwarten das über die Offline-Seite ab.
internet_abwarten() {
  local versuch
  for versuch in $(seq 1 60); do
    # VALIDATED setzt Android erst, wenn seine eigene Prüfung ins Internet geklappt hat.
    if adb shell dumpsys connectivity | grep -qE "Capabilities: [A-Z_&]*VALIDATED"; then
      notiz "online nach $versuch Versuch(en)"
      return 0
    fi
    sleep 2
  done
  fehler "Emulator bekommt kein Internet"
}

schritt "0. Warten, bis der Emulator Internet hat"
internet_abwarten

schritt "1. APK installieren und starten"
adb install -r "$APK" | tee -a "$PROTOKOLL"
app_starten
sleep 3
notiz "Adresse: $(js 'return location.href')"
notiz "Titel:   $(js 'return document.title')"
bild "1-start"
erwarte "Fit mit 90 geladen" "$(js 'return !!document.getElementById("clipWaehlen") && document.querySelectorAll("[data-tag]").length === 3')" "true"

schritt "2. Datei-Brücke auf der eigenen Adresse vorhanden"
erwarte "window.FitnessAndroid vorhanden" "$(js 'return typeof window.FitnessAndroid')" '"object"'

schritt "3. Clip mit der App speichern"
# Zum Betätigen der Video-Vorschau genügt eine kleine Testdatei. Die echte
# Android-Dateiauswahl wird unten zusätzlich geöffnet.
erwarte "Clip übernommen" "$(js 'const knopf = document.querySelector("#uebungen [data-clip]");
    knopf.click();
    const auswahl = new DataTransfer();
    auswahl.items.add(new File([new Uint8Array([1, 2, 3])], "fitness-emulator-test.mp4", {type: "video/mp4"}));
    const feld = document.getElementById("clipDatei");
    feld.files = auswahl.files;
    feld.dispatchEvent(new Event("change"));
    document.getElementById("clipUebernehmen").click();
    for (let i = 0; i < 50 && !knopf.classList.contains("da"); i++) await new Promise(r => setTimeout(r, 100));
    document.getElementById("clipZu").click();
    return knopf.classList.contains("da")')" "true"

schritt "4. Export über die Brücke: Datei im Download-Ordner, Antwort an die Seite"
antwort=$(js "const b = window.FitnessAndroid;
    const antwort = new Promise(r => { b.onmessage = e => r(JSON.parse(e.data)); });
    b.postMessage(JSON.stringify({ aktion: 'dateiSpeichern', id: 7,
      dateiname: 'fitness-emulator-test.json', inhalt: '{\"test\":true}', typ: 'application/json' }));
    return await antwort")
erwarte "Antwort der App" "$antwort" '{"id":7,"ok":true,"name":"fitness-emulator-test.json"}'
adb shell ls -l /sdcard/Download/ | tee -a "$PROTOKOLL"
erwarte "Dateiinhalt" "$(adb shell cat /sdcard/Download/fitness-emulator-test.json | tr -d '\r' || true)" '{"test":true}'

schritt "5. Bestätigungsdialog (confirm) mit OK"
js "setTimeout(() => { window.dialogAntwort = confirm('Emulator-Test: Dialog sichtbar?'); }, 0); return true" > /dev/null || fehler "Dialog ließ sich nicht öffnen"
sleep 2
bild "2-dialog"
tippen_auf resource-id "android:id/button1"
sleep 1
erwarte "confirm() liefert nach OK true" "$(js 'return window.dialogAntwort')" "true"

schritt "6. YouTube-Video eingebettet, ohne Zugriff auf die Brücke"
js "const f = document.createElement('iframe');
    f.src = '$YOUTUBE_HERKUNFT/embed/$YOUTUBE_ID';
    f.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:56vw;z-index:9999;border:0';
    document.body.append(f); return true" > /dev/null || fehler "YouTube-iframe ließ sich nicht einfügen"
sleep 10
bild "3-youtube"
erwarte "Brücken im YouTube-iframe nicht sichtbar" \
  "$(js 'return !window.FitnessAndroid && !window.FitnessHeimnetz' "$YOUTUBE_HERKUNFT")" "true"

schritt "7. Dateiauswahl für den Import"
js 'document.querySelector("#uebungen [data-clip]").click();
    document.getElementById("clipWaehlen").click(); return true' > /dev/null || fehler "Clip-Auswahl nicht gefunden"
sleep 4
bild "4-dateiauswahl"
oben=$(adb shell dumpsys activity activities | grep -m1 "topResumedActivity\|mResumedActivity" | tr -d '\r' || true)
notiz "Vorderste Ansicht: $oben"
echo "$oben" | grep -qi "documentsui" || fehler "Dateiauswahl hat sich nicht geöffnet"
adb shell input keyevent KEYCODE_BACK
sleep 2
js 'document.getElementById("clipZu").click(); return true' > /dev/null

schritt "9. Wechsel in den Hintergrund erreicht die Seite sofort"
js "localStorage.setItem('sichtbarkeit', '');
    document.addEventListener('visibilitychange', () =>
      localStorage.setItem('sichtbarkeit', localStorage.getItem('sichtbarkeit') + document.visibilityState + ' '));
    return true" > /dev/null || fehler "Beobachter für den Hintergrundwechsel ließ sich nicht setzen"
adb shell input keyevent KEYCODE_HOME
sleep 1
symbol_antippen > /dev/null
sleep 2
erwarte "dieselbe Seite wie vor dem Wechsel" "$(js 'return location.pathname.endsWith("/fitness-app/")')" "true"
erwarte "visibilitychange: hidden, dann visible" "$(js "return localStorage.getItem('sichtbarkeit').trim()")" '"hidden visible"'

schritt "10. Chrome-Daten löschen, App neu starten"
notiz "Speicherort der App-Datenbank (privat, nur für diese App):"
adb shell run-as "$PAKET" ls app_webview/Default | tee -a "$PROTOKOLL"
adb shell am force-stop "$PAKET"
adb shell pm list packages com.android.chrome | grep -q chrome || fehler "Chrome ist im Emulator nicht installiert"
notiz "pm clear com.android.chrome: $(adb shell pm clear com.android.chrome | tr -d '\r')"
app_starten
sleep 3
erwarte "Clip nach dem Löschen der Chrome-Daten noch da" \
  "$(js 'return document.querySelector("#uebungen [data-clip]").classList.contains("da")')" "true"
bild "6-nach-chrome-loeschen"

schritt "11. Absturz der Darstellung: App baut sich neu auf, statt sich zu schließen"
pid_vorher=$(adb shell pidof "$PAKET" | tr -d '\r' || true)
js "@darstellung-abstuerzen" > /dev/null || fehler "Absturz ließ sich nicht auslösen"
sleep 5
erwarte "App-Prozess läuft weiter" "$(adb shell pidof "$PAKET" | tr -d '\r' || true)" "$pid_vorher"
devtools_verbinden
startseite_abwarten
erwarte "Clip nach dem Neuaufbau noch da" \
  "$(js 'return document.querySelector("#uebungen [data-clip]").classList.contains("da")')" "true"
bild "7-nach-absturz"

schritt "12. Allererster Start ohne Internet: Offline-Seite, dann „Erneut versuchen“"
# App-Daten leeren, damit auch der Service Worker weg ist – wie bei einer Neuinstallation.
adb shell cmd connectivity airplane-mode enable
sleep 3
APP_PID="" # pm clear beendet den alten Prozess absichtlich
adb shell pm clear "$PAKET" > /dev/null
symbol_antippen >> "$PROTOKOLL"
devtools_verbinden
offline=""
for _ in $(seq 1 30); do
  offline=$(offline_seite)
  [ -n "$offline" ] && break
  sleep 2
done
[ -n "$offline" ] || fehler "Offline-Seite erscheint nicht"
notiz "OK: Offline-Seite: $offline"
echo "$offline" | grep -q "grund=net" || fehler "Offline-Seite nennt keinen Grund"
bild "8-offline"
adb shell cmd connectivity airplane-mode disable
internet_abwarten
startseite_abwarten
[ "$TIPPS" -ge 1 ] || fehler "„Erneut versuchen“ wurde nicht gebraucht – Offline-Weg nicht geprüft"
notiz "OK: nach $TIPPS Tipp(s) auf „Erneut versuchen“ lädt die App"
bild "9-nach-erneut-versuchen"

schritt "13. PC-Ordner über die Android-Brücke importieren"
clip_temp=$(mktemp -d)
mkdir "$clip_temp/Clips Exercises"
node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const wurzel = process.argv[1];
  fs.writeFileSync(path.join(wurzel, "Clips Exercises", "Poly Local Hop.mp4"), Buffer.alloc(600000, 42));
  require("./werkzeuge/heimnetz").heimnetzStarten({ wurzel, lokalTesten: true });
' "$clip_temp" > "$AUS/clip-server.log" 2>&1 &
clip_server_pid=$!
node server.js > "$AUS/server.log" 2>&1 &
server_pid=$!
for _ in $(seq 1 20); do
  if [ -s "$clip_temp/.clip-ordner/Clip-Verbindung.json" ] &&
     curl -fsS http://localhost:5173/ > /dev/null 2>&1; then break; fi
  sleep 1
done
test -s "$clip_temp/.clip-ordner/Clip-Verbindung.json" || fehler "Clip-Server hat keine Verbindungsdatei erstellt"
adb reverse tcp:5173 tcp:5173 > /dev/null
adb reverse tcp:5174 tcp:5174 > /dev/null
js "location.href = 'http://localhost:5173/'; return true" > /dev/null
export CDP_SEITE="http://localhost:5173/"
startseite_abwarten
sleep 2
verbindung=$(cat "$clip_temp/.clip-ordner/Clip-Verbindung.json")
erwarte "Verbindung importiert Clip einschließlich des letzten Abschnitts" "$(js "
  const datei = new File([JSON.stringify($verbindung)], 'Clip-Verbindung.json', {type: 'application/json'});
  const feld = document.getElementById('pcClipsDatei');
  const auswahl = new DataTransfer();
  auswahl.items.add(datei);
  const oeffnen = document.getElementById('pcClipsOeffnen');
  if (oeffnen.hidden) return false;
  oeffnen.click();
  feld.files = auswahl.files;
  feld.dispatchEvent(new Event('change'));
  for (let i = 0; i < 100 && !document.querySelector('#pcClipsListe li'); i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  const db = await import('./src/speicher.js');
  const eintrag = await db.clips.holen('Poly Local Hop');
  const bytes = eintrag && new Uint8Array(await eintrag.blob.arrayBuffer());
  return bytes?.length === 600000 && bytes.every(b => b === 42) &&
    document.querySelector('#plyo input').value === '' &&
    document.querySelector('#pcClipsListe li button').textContent === 'Poly Local Hop';
")" "true"
bild "10-pc-clip-uebernommen"

schritt "14. Neu hinzugelegte Datei beim Zurückkehren automatisch importieren"
js 'document.getElementById("pcClipsFenster").close(); return true' > /dev/null
adb shell input keyevent KEYCODE_HOME
printf '%s' 'Kettlebell-Test' > "$clip_temp/Clips Exercises/KB Local Swing.mp4"
sleep 3
symbol_antippen > /dev/null
erwarte "Neuer Clip ohne weiteren Import-Klick" "$(js '
  const db = await import("./src/speicher.js");
  for (let i = 0; i < 100; i++) {
    const eintrag = await db.clips.holen("KB Local Swing");
    if (eintrag) return (await eintrag.blob.text()) === "Kettlebell-Test";
    await new Promise(r => setTimeout(r, 100));
  }
  return false;
')" "true"

schritt "15. Trainingsstand über den gekoppelten PC austauschen"
erwarte "Handystand übertragen und wieder gelesen, veraltete Änderung verworfen" "$(js '
  const { pcClips } = await import("./src/clip-ordner.js");
  if (!pcClips.abgleichMoeglich) return false;
  document.querySelector(".satzgruppe button").click();
  document.querySelector("[data-tag=C]").click();
  const feld = document.querySelectorAll("#pool input")[2];
  feld.value = "KB Übung";
  feld.dispatchEvent(new Event("change"));
  document.getElementById("c-wahl").value = "2";
  document.getElementById("c-hinzufuegen").click();
  const start = document.getElementById("heimStart");
  for (let i = 0; i < 50 && start.hidden; i++) await new Promise(r => setTimeout(r, 100));
  if (start.hidden || start.textContent !== "Handystand übertragen") return false;
  start.click();
  for (let i = 0; i < 100 && start.disabled; i++) await new Promise(r => setTimeout(r, 100));
  const erster = await pcClips.abgleichen({basis: null, stand: null});
  const gelesen = await pcClips.abgleichen({basis: null, stand: null});
  if (!erster.basis || gelesen.basis !== erster.basis || gelesen.stand.pool[2] !== "KB Übung"
      || gelesen.stand.reihenfolge[0] !== 2 || !gelesen.stand.einheiten.A[0].erledigt[0]) return false;
  const stand = gelesen.stand;
  stand.pool[2] = "KB Änderung";
  const auftrag = crypto.randomUUID();
  const zweiter = await pcClips.abgleichen({basis: erster.basis, stand, auftrag});
  const erneut = await pcClips.abgleichen({basis: erster.basis, stand, auftrag});
  const alt = await pcClips.abgleichen({basis: erster.basis, stand: erster.stand});
  return zweiter.bestaetigt && erneut.bestaetigt && erneut.basis === zweiter.basis &&
    zweiter.basis !== erster.basis && alt.basis === zweiter.basis && alt.stand.pool[2] === "KB Änderung";
')" "true"

schritt "ALLE PRÜFUNGEN BESTANDEN"
