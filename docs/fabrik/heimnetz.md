# Trainingsplan im Heimnetz

Stand 27.12.2026 · Beginn und Eintritt Stufe 2 um 18:09:54 MEZ wegen Erstübernahme und Schreibzugriff.
Basis `93082ad` nach Fetch von `origin/main`, Branch `codex/feature/heimnetz`.

## Auftrag und Prüfkriterien

Der Browser am PC und die Android-App sollen den Trainingsstand im Heimnetz abgleichen.

1. Nur ein gespeicherter Handystand startet den Abgleich. Ein leerer PC wartet.
2. Übungswahl, Satzzahlen, Häkchen, Plyo, Kettlebell-Pool und Auswahl kommen in beiden Richtungen an. Offline-Eingaben bleiben nach Neustart erhalten.
3. Gleichzeitige Änderungen gehen nicht still verloren. Konflikte sind sichtbar, der Erststand bleibt privat gesichert.
4. Nur der gekoppelte Client und der lokale Browser erreichen den Abgleich. Clips bleiben lokal verfügbar.

## Ausgangslage und Plan

Vorher in v20 am PC geprüft. In Edge zeigt Training C nur leere Namensfelder und eine Platzhalterauswahl.
Der Handy-Import beschränkt sich in `werkzeuge/clip-ordner.js` auf GET von Liste und Clip-Abschnitten.
`src/speicher.js` kennt keine gemeinsame Version. Kein Zugriff auf den tatsächlichen Handyinhalt.
Die bestehende Kopplung wurde um eine lokale PC-Seite und versionierte Änderungen erweitert.

- [x] Station · separater Worktree, fremde Änderungen blieben im Hauptcheckout.
- [x] Montage · Android-Brücke, PC-Dienst, Heimnetz-Startdatei, Bedienung und Datenspeicherung.
- [x] Qualitätskontrolle · lokale Prüfungen und Android-Emulator.
- [x] Versand · unabhängige Prüfung und Freigabe zur Veröffentlichung nach bestandenem Android-Test.

## Stufe 2 · 18:09:54 bis 18:24:50 MEZ

1. Umsetzung `3efdc42`. PC-Dienst mit sechs erfolgreichen Tests, lokale PWA-Prüfung
   und Paketbau. Für die Bedienprobe zwei getrennte Edge-Profile mit simulierter
   Android-Brücke und echter lokaler HTTPS-Schnittstelle. Der zweite Tab brauchte im
   Prüfskript einen expliziten Browserkontext. Danach bestanden Erstübernahme,
   Clip-Import, A/B/C, Offline-Neustart, Konflikt und erneutes Öffnen.
2. Unabhängiger lokaler Review, Runde 1 von 18:19:36 bis 18:20:57 (81 s), 2/5.
   Verlust einer Schreibbestätigung konnte eine Rücknahme überschreiben.
   Ein Konflikt blieb beim Wechsel der PC-Kopplung dem alten PC zugeordnet.
   Erste Nachbesserung in `5864bbf` sichert den offenen Auftrag vor dem Senden
   und bindet ihn an die Kopplung. Beide Gegenproben im Browsertest bestanden.
3. [Erster Android-Lauf](https://github.com/lemaproyal/fitness-app/actions/runs/52144118106)
   vor der Kompilierung wegen HTTP 429 von Maven Central abgebrochen. Zweite
   Nachbesserung in `5864bbf` nutzt für Actions zusätzlich den
   [Maven-Spiegel von Google](https://docs.cloud.google.com/docs/buildpacks/java#google_cloud_hosted_maven_central_mirror).
4. Nachprüfung durch denselben Prüfer von 18:23:32 bis 18:24:26 (54 s), 2/5.
   Beide Fälle behoben. Offener Gegenfall bei Rücknahme auf dem jeweils anderen Gerät.

## Stufe 3 · ab 18:24:50 MEZ

Die zwei Nachbesserungen sind ausgeschöpft. Reproduktion mit einem zunächst
offenen Satz. Handy hakt ab, der PC speichert, die Bestätigung fällt aus.
Am PC wird der Satz wieder geöffnet. Das Handy vergleicht nach Neustart mit der
alten Basis und sieht dasselbe offene Häkchen. Es deutet die Rücknahme als
unverändert und setzt den Haken wieder. Ein Vergleich der Werte allein kann
die Reihenfolge nicht belegen. Ziel ist eine eindeutige Bestätigung je Auftrag,
die zusammen mit der neuen Version gesichert wird.

Vorher gegen `5864bbf` auch mit Edge reproduziert. Das zweite Häkchen zeigte
nach Neustart `true` statt `false`. Der Regressionstest ist in
[heimnetz-browser.cjs](../../werkzeuge/heimnetz-browser.cjs) enthalten.
Jede Seite sichert vor dem Versand ihren noch offenen Auftrag mit einer UUID.
Der PC speichert die letzte angenommene Kennung pro Seite. Eine Wiederholung erhält
die Bestätigung mit dem neuesten PC-Stand, selbst nach einem Dienstneustart.
So kann die App die letzte gemeinsame Fassung bestimmen. Keine Zeitstempel nötig.

Nachher um 18:26 Uhr bestanden sieben lokale Schnittstellentests sowie die
Bedienprobe in Edge einschließlich beider Rücknahmen nach Verbindungsabbruch.
Die Prüfung läuft in temporären Ordnern mit Beispieldaten und Wegwerfzertifikat.

| Kriterium | Beleg mit Testdaten |
|---|---|
| 1 | [Vorher](beweise/heimnetz/vorher.png) · [PC wartet](beweise/heimnetz/pc-wartet.png) · [Handystand übertragen](beweise/heimnetz/handy-start.png) |
| 2 | [Training C danach](beweise/heimnetz/pc-training-c.png) · Edge prüft Felder, Reihenfolge, Häkchen und Offline-Neustart. |
| 3 | [Konflikt](beweise/heimnetz/handy-konflikt.png) · Die Erstkopie behält den alten Namen. Rücknahmen auf beiden Seiten nach verlorener Bestätigung geprüft. |
| 4 | [Schnittstellentests](../../werkzeuge/heimnetz.test.js) · fremde Herkunft, falscher Zugang, falscher Host, ungültige Daten und beschädigte Datei abgewiesen. Clip in zwei Abschnitten im Browser gespeichert. |

Die schmale Ansicht (375 px) simuliert die native Schnittstelle, der PC nutzt den
echten lokalen Dienst. Die Aufnahmen zeigen keine privaten Handy- oder Browserdaten.

### Gezielte Prüfung

Ein frischer unabhängiger Prüfer testete die Bestätigungen in Stufe 3, Runde 1
von 18:27:12 bis 18:28:17 (65 s), zunächst 2/5. Bei einer unabhängigen identischen
Eingabe am PC wurde die Übereinstimmung trotz abgelehntem Auftrag als Bestätigung
gewertet. Korrektur in `69955a9`. Die App erkennt eine Bestätigung am Auftrag
und zeigt bei widersprüchlichen Eingaben beide Werte. Dieselbe Runde, Nachprüfung
von 18:29:01 bis 18:29:15 (14 s), **5/5 für die drei geprüften Abbruchfälle**.
Die lokalen Node-Kontrollproben und die zusätzliche Bedienprobe mit Edge bestanden.
Ausgelegt für ein Handy und ein PC-Browserprofil.

Zusätzlicher Update-Test um 18:28 Uhr im isolierten Edge-Profil mit v20 aus
`93082ad`, danach v21 unter derselben Testadresse. Die Datenbank behielt den
gesamten Testplan und einen Testclip, der neue Offline-Cache ersetzte den alten.
[Android-Lauf zu 5864bbf](https://github.com/lemaproyal/fitness-app/actions/runs/52144627376)
bestand einschließlich Emulator, Clip-Import und signierter APK.
[Abschließender Android-Test zu 69955a9](https://github.com/lemaproyal/fitness-app/actions/runs/52145264522)
am 27.12.2026 um 18:35 Uhr erfolgreich. Der Emulator übernahm den Handystand,
prüfte die Wiederholung des Auftrags und wies eine veraltete Änderung ab.
Der Build der signierten APK war erfolgreich. Die Freigabe für Merge und
Veröffentlichung nach bestandenem Android-Test liegt vor.

Am tatsächlichen Gerät stehen das Installieren über die vorhandene App und
die erste Übernahme noch aus. Dazu [Heimnetz starten](../../PROJEKT.md#trainingsstand-im-heimnetz-abgleichen).

Verbrauch in Auftragstokens einschließlich Reviews: Nicht gemessen.
