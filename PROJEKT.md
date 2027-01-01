# Fit mit 90 — Projektübersicht

Alles Wesentliche aus der Entwicklung an einer Stelle. Stand 01.01.2027, Version `v26`.

- **App:** https://lemaproyal.github.io/fitness-app/
- **Code bei GitHub:** https://github.com/lemaproyal/fitness-app
- **Android-App (APK):** https://github.com/lemaproyal/fitness-app/releases/download/apk/fitness.apk — siehe `APK.md`
- **Projektordner:** `C:\Users\Le Map Royal\Desktop\AI Cloud\FITNESS`

---

## 1. Was das ist

**Fit mit 90** ist eine private Trainings-App für den Kraftplan A/B/C. Am 28.11.2026
hat sie die alte „Fitness-App“ vollständig ersetzt. Die alte Oberfläche, ihr
Plan mit Tag A „Push + Explosiv“ und Tag B „Pull + Beine“ sowie Verwaltung, Verlauf und Export
sind entfernt, übernommen wurde bewusst nichts. Der alte Stand ist in der
Git-Historie bis Commit `1bac4a2` nachlesbar.

Technisch läuft die App weiter im bestehenden Gerüst: eine **PWA** auf GitHub
Pages, auf dem Handy über die **APK** als Hülle. Die APK lädt die Seite von
GitHub Pages. Für Änderungen an der Android-Brücke wie den Heimnetz-Abgleich
ist zusätzlich ein APK-Update erforderlich.

Öffne die App über das gewohnte Lesezeichen. Seit `v23` sucht die Web-App beim
Öffnen, beim Zurückkehren in den Vordergrund und nach Wiederherstellung der Verbindung
nach einer veröffentlichten Fassung. Sobald alle Dateien da sind, lädt sie automatisch
neu. Beende vorher laufende Eingaben, füge einen angefangenen Ausdauernamen hinzu
oder leere das Feld und schließe offene Dialoge. Offline bleibt die zuletzt
vollständig installierte Fassung verfügbar. Die lokale Heimnetz-Seite lädt ihre
Dateien weiterhin direkt vom PC.

---

## 2. Der Plan in der App

Plan und Übungspools stehen fest in [src/plan.js](src/plan.js) (`PLAN`). Begründet
und datiert sind sie in `wissen/03_TRAININGSPLAN.md` (Festlegung 26.11.2026,
„Schlitten schieben“ ergänzt am 28.11.2026). Hier nicht nach dem Plan fragen
und keinen neuen erfinden.

| Einheit | Inhalt |
|---|---|
| **A — Beine & Rücken** | Langhantel-Kniebeuge (gesetzt), Rücken (Hauptübung), Beine · Ergänzung, Rücken · Ergänzung, Bizeps |
| **B — Brust & Schulter** | Brust, Schulter (Hauptübungen), Beine, Trizeps, Griff und Tragen |
| **C — Kettlebells** | Optional. Freie Auswahl aus einem Pool von zehn selbst benannten Kettlebell-Übungen |

- Richtwert **15 Arbeitssätze** je Kraftabend. Die Vorgabe startet bei 13.
- Je Zeile: Übung aus dem Pool wählen, Satzzahl anpassen, Sätze abhaken.
  **„Häkchen zurücksetzen“** leert die Häkchen der Einheit für das nächste Training.
- **Plyo 1–6** und der **Kettlebell-Pool** sind freie Namensfelder.

### Gewicht und Kurzinfo

Tippe bei einer Kraft-, Kettlebell- oder Ausdauerübung auf **Gewicht & Kurzinfo**.
Trage das Gewicht in Kilogramm ein, etwa `12,5`, und bei Bedarf eine kurze Notiz,
etwa „pro Hantel“. Du kannst auch nur eines der Felder ausfüllen. Mit **Speichern**
steht der Eintrag direkt bei der Übung und ist beim nächsten Training auch offline
wieder da. Tippe ihn zum Ändern an. Um ihn zu löschen, leere beide Felder und speichere.

Bei Kraftübungen gehört der Eintrag zum Übungsnamen. Wechselst du zu einer
anderen Übung und später zurück, siehst du wieder den bisherigen Eintrag.
Bei Kettlebell- und Ausdauerübungen gehört er zum jeweiligen Platz im Pool.
**Häkchen zurücksetzen** behält die Einträge. Gespeichert wird jeweils der aktuelle Wert.

### Ausdauer in A, B und C

1. **Ausdauer** aufklappen, bei A und B unter **Rumpf**, bei C unter **Kettlebell-Pool bearbeiten**.
   In C fügt **+ Farmer’s Walk** direkt „Farmer’s Walk mit zwei Kettlebells“ hinzu.
   Für andere Übungen einen eigenen Namen eingeben oder einen Vorschlag wählen und **Hinzufügen** antippen.
   Neue Namen kommen automatisch in den gemeinsamen Pool mit zehn Plätzen.
2. **Minuten** pro Übung eintragen und nach dem Training **Abhaken** antippen.
   Die Überschrift zeigt die Summe der eingetragenen Minuten und die Zahl der erledigten Übungen.
3. **Entfernen** nimmt die Übung nur aus der aktuellen Einheit.
   **Ausdauer-Pool bearbeiten** ändert die Namen für A, B und C. Um einen Namen ganz zu löschen,
   vorher die Übung aus allen Einheiten entfernen, in denen sie ausgewählt ist.

Auswahl, Reihenfolge, Dauer und Häkchen gelten jeweils für die gewählte Einheit.
**Häkchen zurücksetzen** setzt Kraft und Ausdauer der angezeigten Einheit zurück.
In C erscheint der Knopf nach dem ersten Häkchen im Abschnitt **Ausdauer**.
Die Übungen und Minuten bleiben erhalten. Die Minuten zählen nicht als Arbeitssätze.

---

### Trainingsstand im Heimnetz abgleichen

1. **Am PC** das Lesezeichen **Fit mit 90** für <http://127.0.0.1:5175/> öffnen.
   Seit 28.12.2026 startet der Heimnetz-Dienst auf dem eingerichteten PC bei der
   Windows-Anmeldung im Hintergrund. Das Schließen des Browserfensters beendet
   ihn nicht. Die öffentliche GitHub-Seite hat weiterhin einen eigenen Datenstand.
2. **Am Handy** die aktualisierte APK über die bisherige installieren und im
   selben Heimnetz öffnen. Bleibt die bisherige PC-Kopplung erhalten, entfällt
   das Einrichten. Sonst über **PC-Clips → PC verbinden** koppeln (siehe unten).
3. **Einmalig** den aktuellen Plan am Handy prüfen und **Handystand übertragen**
   wählen. Bis dahin wartet der neue PC-Browser. Die bisherige öffentliche
   Webversion und der Entwicklungsserver behalten ihre eigenen Daten.
4. **Später** gleicht die App Eingaben automatisch ab, solange sie im Vordergrund
   ist und der Dienst läuft. **Jetzt synchronisieren** prüft sofort. Erst schließen,
   wenn der PC-Stand aktuell ist. Am Handy vor dem Training kurz abgleichen,
   im Studio offline trainieren, zu Hause die App wieder öffnen. Am PC immer
   dasselbe Browserprofil verwenden. Der Abgleich ist für ein Handy und einen PC ausgelegt.
5. Bei **Unterschiedliche Eingaben** die angezeigten Werte vergleichen und
   die gewünschte Variante wählen. Bei einem Konflikt ohne gemeinsame
   Vorversion bestimmt die Auswahl den gesamten Plan. Sonst betrifft die
   Entscheidung nur die aufgeführten Unterschiede.

Die App übernimmt Übungsauswahl, Sätze und Häkchen, Plyo, Kettlebell-Pool und Reihenfolge
sowie Ausdauerübungen mit Minuten und Häkchen. Seit `v26` gleicht sie auch Gewicht und
Kurzinfo ab. Dazu den aktualisierten Heimnetz-Dienst starten und auf beiden Geräten
die aktuelle App öffnen.
Welcher Trainingstag gerade offen ist, entscheidet jedes Gerät selbst.
Der PC lädt passende Clips aus dem lokalen Ordner. Mit der lokalen Clip-Automatik
holt das gekoppelte Handy neue und geänderte Videos selbst ab. Freie Übungsfelder
bleiben dabei frei. Nur auf dem Handy gespeicherte Videos werden nicht zurückkopiert.

#### Windows-Start verwalten

Im persönlichen Autostart-Ordner (`shell:startup`) verweist **Fit mit 90 - Heimnetz**
auf `wscript.exe` mit dem vollständigen Pfad zu `werkzeuge\heimnetz-start.vbs` als
Argument. Das Skript startet Node.js aus `%ProgramFiles%\nodejs` mit
`werkzeuge/heimnetz.js --hintergrund`. Bei Bedarf das Skript manuell doppelklicken.
Zum Abschalten die Verknüpfung aus dem Autostart nehmen und von Windows abmelden.
Die bisherige Startdatei **Fit mit 90 im Heimnetz.bat** öffnet den laufenden Dienst.
Ohne Hintergrunddienst startet sie den bisherigen manuellen Modus mit offenem Fenster.

## 3. Clips je Übung

Jede Übung hat einen Knopf **„+ Clip“**. Liegt ein Clip vor, zeigt er **„▶ Clip“**.
Ein Tipp darauf öffnet ein Fenster:

- **Am PC über das Heimnetz-Lesezeichen** die Übung benennen, **+ Clip → Clip wählen**
  anklicken und das Video prüfen. Erst **Übernehmen** legt eine private Kopie für
  das gekoppelte Handy an. Der Übungsname bestimmt die Zuordnung, der Dateiname ist
  frei wählbar. Das Clip-Fenster anschließend schließen, damit auch die Übung
  abgeglichen wird. Ein geöffnetes PC-Browserfenster ist danach nicht erforderlich.
- **Anderen Clip wählen → Übernehmen** ersetzt die bereitgestellte Kopie. Die
  Quelldatei bleibt erhalten. **Entfernen** am PC beendet die Bereitstellung dieser
  Kopie. Bereits auf dem Handy gespeicherte Videos bleiben dort. Ein gleichnamiger
  Ordnerclip kann dann wieder automatisch importiert werden.
- **Clip wählen** öffnet die Dateiauswahl des Geräts. Die gewählte Datei läuft zuerst
  nur **zur Ansicht**, mit Dateiname und Größe, und ist noch nicht gespeichert.
  Erst **Übernehmen** kopiert sie **in die Datenbank der App**. Danach läuft sie ohne
  Internet: stumm, in Schleife, mit Steuerleiste.
- Bei den **freien Feldern** (Plyo, Kettlebell) geht „+ Clip“ auch bei leerem Feld.
  Die App schlägt dann den Dateinamen ohne Endung als Übungsnamen vor („Poly Twin
  Hop.mp4“ → „Poly Twin Hop“). Der Vorschlag lässt sich ändern und wird mit
  „Übernehmen“ ins Feld geschrieben. So lässt sich erst schauen und dann benennen (seit `v19`).
- **Anderen Clip wählen** ersetzt ihn, **Entfernen** löscht ihn aus der App.
  Die Originaldatei auf dem Gerät bleibt dabei liegen.
- Clips hängen am **Übungsnamen**. Groß- und Kleinschreibung spielt keine Rolle.
  Ein Clip für „Beinpresse“ erscheint deshalb in A und B. Wird ein freies
  Namensfeld (Plyo, Kettlebell) umbenannt, passt der Clip nicht mehr. Dann muss
  er neu zugeordnet werden.
- Vorbereitet werden die Clips am PC mit ClipStudio (`wissen/03_APP.md`). Die
  Originale liegen in `Clips Exercises\`. Dieser Ordner wird **nie** ins öffentliche
  Repository aufgenommen.

Die App speichert Kopien für die Offline-Wiedergabe. Nach „Speicher leeren“ oder
einer Deinstallation lassen sich die Originale am Handy erneut zuordnen oder
aus dem PC-Ordner erneut importieren. Bewahre die Originaldateien am PC auf.

### Automatischer Import vom PC im Heimnetz

Seit 28.12.2026 kann der Hintergrunddienst alle unterstützten Videos aus
`Clips Exercises\` automatisch mit dem gekoppelten Handy abgleichen.

1. Videos am PC über **+ Clip** übernehmen (MP4, M4V, WebM, MOV oder 3GP bis 256 MiB)
   oder direkt in `Clips Exercises\` ablegen. Bei gleicher Übung hat die bewusste
   Auswahl über **+ Clip** Vorrang. Auf der öffentlichen Website bleibt die
   manuelle Zuordnung im jeweiligen Browser. Aus früheren Versionen rein im
   PC-Browser gespeicherte Clips bei Bedarf nochmals über **Übernehmen** auswählen.
2. PC eingeschaltet und angemeldet lassen. Im selben Heimnetz **Fit mit 90** auf dem
   Handy öffnen. Beim Öffnen, bei der Rückkehr zur App und einmal pro Minute im
   Vordergrund holt das Handy neue und geänderte Clips ab.
3. **PC-Clips → Jetzt abgleichen** prüft sofort. Die Automatik ändert keine
   Übungsnamen und fügt dem Plan keine Übungen hinzu.

**Einstellung am PC.** Der Hintergrunddienst liest beim Start die private Datei
`.clip-ordner\automatik.json`. Mit `{"automatisch": true}` ist die Automatik aktiv.
Zum Ausschalten den Wert auf `false` setzen und den Dienst neu starten, etwa durch
erneute Windows-Anmeldung. Fehlt die Datei oder ist sie ungültig, bleibt es beim
Knopf **Clips aufs Handy**. Bei aktiver Automatik zeigt der Knopf auf Wunsch den
Fortschritt an. Der Trainingsabgleich läuft unabhängig davon.

Für eine Übung mit abweichendem Originalnamen kann die Datei zusätzlich
`"zuordnungen": {"Übung.mp4": "Original.mp4"}` enthalten. Sind beide Dateien im
Ordner, liefert der Dienst unter dem Übungsnamen den neueren Schnitt aus.
Beide Dateien bleiben unverändert. Die Zuordnungen bleiben lokal.

Zum Koppeln eines neuen Handys bei aktiver Automatik oder während einer Übertragung die Datei
`.clip-ordner\Clip-Verbindung.json` aufs Handy kopieren und in der Android-App über
**PC-Clips → PC verbinden** wählen. Die Datei enthält den Zugang und bleibt privat.
Fragt die Windows-Firewall nach, den Zugriff für das private Netzwerk zulassen.

Ist der Dateiname gleich dem Übungsnamen, ist der Clip an der Übung verfügbar.
Nur bei manueller Übertragung mit ausgeschalteter Automatik können Dateien mit
„Poly“ oder „Plyo“ freie Plyo-Felder und mit „KB“ oder „Kettlebell“ freie
Kettlebell-Felder belegen. Alle vom PC importierten Clips stehen
unter **PC-Clips**, auch wenn kein passendes Übungsfeld frei ist. Eine vorhandene
manuelle Zuordnung hat Vorrang. Ändert sich eine bereits importierte Datei mit
demselben Namen, wird die automatisch übernommene Kopie aktualisiert.
Löschen am PC lässt die Offline-Kopie auf dem Handy bestehen.

Die Kopplung prüft das PC-Zertifikat und den zufälligen Zugangsschlüssel.
Das Windows-Werkzeug verwendet Node.js und OpenSSL aus Git für Windows.
Bei geänderter PC-Adresse sucht die App den gekoppelten PC im Heimnetz.
Blockiert der Router solche lokalen Suchanfragen, kann die aktuelle
**Clip-Verbindung.json** erneut in der App gewählt werden.

---

## 4. Aufbau

| Datei | Aufgabe |
|---|---|
| `index.html` | Die ganze App: Oberfläche und Gestaltung |
| `src/app.js`, `src/plan.js` | Bedienung, Clip-Fenster, Trainingsplan und Validierung |
| `src/heimnetz.js`, `werkzeuge/heimnetz.js` | Abgleich, Konflikte, PC-Dienst und lokale Browserseite |
| `src/speicher.js` | IndexedDB-Datenbank `fitmit90`: Zustand und Clips (siehe `DATENMODELL.md`) |
| `src/dienst.js`, `src/start.js` | Service Worker anmelden, Updates prüfen und nach dem Speichern übernehmen |
| `sw.js` | Service Worker: Programmcode offline vorhalten |
| `manifest.webmanifest` | Name „Fit mit 90“, Symbole, Vollbild |
| `server.js` | Entwicklungsserver (nur am PC) |
| `werkzeuge/` | `clips-uebertragen.js` (Knopf „Clips aufs Handy“) mit `clip-ordner.js`, `paket-bauen.js`, `online-pruefen.js`, `pwa-pruefen.js`, `icons-erzeugen.js` |
| `android/` | APK-Hülle, siehe `APK.md` |

`src/dienst.js` hieß bis `v17` `pwa.js`. Der neue Name ist Absicht: Beim ersten Start
nach dem Update liefert der alte Service Worker noch seine zwischengespeicherte
`pwa.js` aus. Mit dem alten Namen bliebe die Seite dann einmal leer.

---

## 5. Abläufe

### Entwickeln

```
node server.js
```
→ http://localhost:5173/ (oder `Fitness starten.bat`)

Der Entwicklungsserver synchronisiert keine Daten. Der lokale PC-Dienst für den
Abgleich startet mit `node werkzeuge/heimnetz.js`. Die Tests unter Windows liefen
mit Node.js 24 und OpenSSL aus Git für Windows. Die Tests verwenden ausschließlich
Wegwerfdaten. Mit `node --test werkzeuge/heimnetz.test.js` die Schnittstellen
prüfen, mit `node werkzeuge/heimnetz-browser.cjs` die Oberfläche (Edge und
Playwright erforderlich, Port 17685 frei halten). Mit `FIT90_TEST_HANDY_V24=1`
lässt sich das Zusammenspiel der neuen PC-Seite mit dem Handy-Stand `v24` prüfen.
Mit `node werkzeuge/update-browser.cjs` den Wechsel von der alten Web-App auf
die aktuelle Fassung sowie ausgefallene Downloads und Offline-Start prüfen.

### Code aufs Handy bringen

1. `VERSION` in `sw.js` hochzählen — **der Schritt, den man vergisst**
2. `node werkzeuge/pwa-pruefen.js` und `node werkzeuge/paket-bauen.js`
3. Committen und `main` zu GitHub pushen. GitHub Pages liefert `main` aus der Wurzel aus
   (siehe `VEROEFFENTLICHEN.md`).
4. `node werkzeuge/online-pruefen.js` bis „Aktuell“ erscheint
5. Die App öffnen. Die veröffentlichte Fassung wird automatisch übernommen.

Eine Änderung unter `android/` startet zusätzlich den APK-Bau in GitHub Actions.

---

## 6. Wichtige Entscheidungen und warum

**PWA mit APK-Hülle** — kein Java und kein Android SDK auf dem Rechner. Die APK
(seit September 2026) hält die Datenbank im privaten Speicher der App. „Browserdaten
löschen“ in Chrome kann sie deshalb nicht treffen. Gebaut wird sie von GitHub Actions.

**Neue App im alten Gerüst (28.11.2026)** — Adresse, APK und Signaturschlüssel
blieben, nur der Inhalt wurde ersetzt. Eine neue APK mit neuem Schlüssel hätte
im Alltag kein anderes Ergebnis gebracht, aber eine neue Einrichtung verlangt.

**Eigene Datenbank `fitmit90`** — die alte Datenbank `fitness` wird nicht mehr gelesen
und nicht angefasst. Die neue App beginnt leer.

**Clips als Datei im Gerät statt YouTube-Links** — sie müssen im Studio ohne Empfang
laufen. Der Preis sind Speicherplatz und die fehlende Sicherung (siehe §3).

**Aktuelles Trainingsgewicht je Übung** — seit 01.01.2027 mit einer optionalen Kurzinfo, siehe §2.

---

## 7. Fallstricke

| Symptom | Ursache | Abhilfe |
|---|---|---|
| Änderung kommt am Handy nicht an | `VERSION` in `sw.js` nicht hochgezählt | Nummer erhöhen, neu pushen |
| App bleibt auf dem alten Stand | Download unvollständig, Eingabe oder Dialog offen | Eingabe abschließen, Dialog schließen und App mit Internetverbindung erneut öffnen |
| Clip-Knopf zeigt nach Umbenennen „+ Clip“ | Clips hängen am Namen | Clip neu zuordnen |
| Clips weg | „Speicher leeren“ oder Deinstallation | Aus den Originalen neu zuordnen. **APK nie deinstallieren**, neue APK darüberlegen |

---

## 8. Was noch offen ist

- App-Name der APK: Er kommt aus `android/app/build.gradle` und heißt noch nach der
  alten App. Eine Änderung verlangt einen neuen APK-Bau.
- Sicherung der Clips. Sie fehlt bewusst, die Originale auf PC und Handy sind die Sicherung.
