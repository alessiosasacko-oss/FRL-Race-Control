# FRL Graphics Studio

## Nutzung

Unter **Admin → Ergebnisse** ist das Graphics Studio direkt sichtbar.
Qualifying bietet Classification, Pole und Front Row. Rennen bietet Race
Classification, Starting Grid, Winner, Fastest Lap, Podium sowie Fahrer- und
Teamwertung. Typ wählen → Grafik erzeugen → PNG herunterladen.

Die Vorschau liest ausschließlich die veröffentlichten Ergebnisse der gewählten
Liga, des Rennens und der passenden Session. Ein gespeicherter Entwurf wird
nicht als offizielles Resultat exportiert. Rendern/Download versendet keine
Discord-Nachricht und verändert keine Ergebnisdaten.

- Pole/Front Row stammen aus den finalen Qualifying-Plätzen.
- Winner/Podium stammen aus den finalen Rennplätzen, nicht aus der Eingabereihenfolge.
- Fastest Lap verwendet die kleinste vorhandene positive Rundenzeit; DSQ/DNS
  sind ausgeschlossen. Bei Zeitgleichheit werden alle zeitgleichen Fahrer gezeigt.
- Grid verwendet die gespeicherten Startpositionen des veröffentlichten Rennens.
  Fehlende oder doppelte Positionen führen zu einer verständlichen Meldung.
  Es wird keine unbestätigte Startaufstellung aus Qualifying-Plätzen erfunden.
- Full-Qualifying-Gaps vergleichen nur dieselbe Q-Phase und werden entsprechend
  beschriftet. Fehlende Zeiten bleiben „—“.
- Die WM-Grafiken zeigen den aktuellen Saisonstand, keinen historischen Snapshot.
  Team, Teamfarbe und Fahrerbild kommen dabei aus der Saisonzuordnung
  (`DriverSeasonAssignment` der Saison/Liga), nicht aus `Driver.teamId`.
  Fahrer-WM: Leader mit seinem Team-Sitzbild. Team-WM: führendes Team mit
  beiden Sitzbildern (Sitz 1 vorne, Sitz 2 dahinter).

## Team-Slot-Fahrerbilder

Primäre Grafikbilder werden unter **Admin → Teams → (Team) → Fahrerbilder für Grafiken**
einmal je globalem Team gepflegt: **Fahrerbild 1** und **Fahrerbild 2**
(Vorschau vor dem Speichern auf Transparenz-Raster, Ersetzen, Entfernen).
Dieselben zwei Bilder gelten für alle Ligen. Pro Liga/aktiver Saison ordnet der
Admin die vorhandenen PRIMARY-Stammfahrer explizit den Nummern 1 und 2 zu.
Die bisherige PRIMARY/SUBSTITUTE-Logik bleibt unverändert; PRIMARY bedeutete
bisher ausdrücklich nicht „Fahrer 1“. Es wird nicht nach Name, Nummer oder
Ergebnisposition geraten. Neu zugewiesene Fahrer erhalten zunächst den Fallback,
bis ihre Slot-Nummer in der Teamverwaltung festgelegt wird.

Die Nummerierung ist ein Feld der bestehenden `DriverSeasonAssignment`, kein
zweites Lineup-System. Ein eindeutiger partieller DB-Index verhindert doppelte
Slots je Team/Saison/Liga. Ein DB-Trigger setzt Slot und Gültigkeitsbeginn bei
Team-/Liga-/Saisonwechsel, Deaktivierung oder Wechsel zum Ersatzfahrer zurück,
unabhängig davon, welcher bestehende Admin-Workflow die Zuordnung ändert.

Bei der ersten Veröffentlichung wird je Ergebnis `graphicSlot` zusammen mit
`graphicOrganizationId` und `graphicSlotCaptured` gespeichert. Maßgeblich sind
`RaceResult.representedTeamId`, die damalige Saison/Liga und bei Ersatzfahrern
`expectedDriverId`, niemals das aktuelle `Driver.teamId`. Eine Zuordnung muss
bereits zum ligaabhängigen Renntermin gültig gewesen sein. Unbekannte Slots
werden ebenfalls als abgeschlossen markiert, damit sie später nicht zufällig
aus einer neuen Teamzuordnung gefüllt werden. Bei nachträglicher Änderung der
vertretenen Identität wird ein bestehender Snapshot sicher auf Fallback gesetzt.
Reine Ergebnis-/Punkte-Korrekturen behalten ihren Snapshot.

Bestehende Ergebnisse werden von der Migration **nicht** anhand aktueller
Fahrerlisten nummeriert; ihr Snapshot bleibt leer.

Ergebnisse ohne Snapshot-Sitz (veröffentlicht, bevor die Sitze zugeordnet
wurden) verwenden beim Rendern die Sitzzuordnung derselben Saison und Liga –
aber nur, wenn der Fahrer (bzw. bei Ersatzfahrern der vertretene Stammfahrer)
dort noch für genau das Team gemeldet ist, für das das Ergebnis gewertet wurde.
Hat der Fahrer das Team inzwischen gewechselt, gibt es kein Teambild, sondern
den Fallback. Ein vorhandener Snapshot hat immer Vorrang (Sitztausch,
Transfers). Logik: `resolveResultSeat` in `lib/graphics/team-render-slots.ts`. Die Team-/Slot-Identität ist eingefroren, die Bilddatei selbst
nicht: ein erneuter Export verwendet das aktuell gepflegte Bild dieses alten
Teams und Slots. Bereits exportierte PNGs ändern sich nicht.

Priorität bei jedem erneuten Rendern:
Team-Slot-Render → persönliches `Driver.resultGraphicImageUrl` → Profilbild →
Initialen-Platzhalter. Ein fehlgeschlagener Asset-Download verwendet dieselbe
Fallback-Kette. Grid, Winner, Pole, Front Row, Fastest Lap, Podium sowie beide
Classifications verwenden den gemeinsamen Resolver.

Bilder: PNG (Transparenz bleibt erhalten), WebP oder JPEG bis 4 MB (unter dem
4,5-MB-Limit von Vercel-Funktionen), max. 10000 × 10000 px Eingabe. Gespeichert
wird ohne Beschnitt als WebP (Qualität 95, verlustfreier Alphakanal) bis
1400 × 1800 px. In den Grafiken werden Renderbilder mit „contain“ unten
ausgerichtet (nie verzerrt oder beschnitten); Profilfotos füllen ihr Feld und
sind oben verankert, damit der Kopf sichtbar bleibt.

Uploads sind nur für `ManageMasterData` erlaubt, mit Origin-Prüfung, Audit und
optimistischer Konfliktprüfung. Dateien bleiben im bestehenden persistenten
Fahrerbild-Bucket (`SUPABASE_DRIVER_IMAGE_BUCKET` / `SUPABASE_STORAGE_BUCKET`)
unter `team-driver-renders/{organizationId}/driver-{1|2}/{uuid}.webp` inklusive
Thumbnail. UUIDs verhindern Cache-Probleme beim Ersetzen. Alte Dateien werden
erst nach erfolgreicher DB-Änderung entfernt; fehlgeschlagene Änderungen räumen
ihre neuen Uploads auf. Keine Service-Role-Schlüssel im Browser.

Additive Migration: `20261006120000_team_driver_render_slots`.
Neue Felder: zwei Bild-URLs auf `TeamOrganization`, `graphicSlot` und
`graphicSlotSince` auf `DriverSeasonAssignment`, sowie die drei oben genannten
Snapshot-Felder auf `RaceResult`. Die Migration enthält auch die dokumentierten
Trigger und den partiellen Index; diese sind Teil der Anwendung und dürfen bei
künftigen Schemaänderungen nicht entfallen. Nur in isoliertem In-Memory-Postgres
getestet, nicht gegen Supabase oder eine bestehende Datenbank ausgeführt.
Vor Deployment muss die Migration im regulären Deployment-Prozess angewendet
werden. Kein automatischer Backfill oder Recovery alter Ergebnisse.

Validierung der Team-Slots: echte Migration und Trigger in isoliertem PGlite,
inklusive Fahrerwechsel, Ersatzfahrer, historischen/verspäteten Ergebnissen,
Korrekturen, Eindeutigkeit und Fallback-Kette. Die echte React-Komponente wurde
mit lokal simulierten Endpunkten bei 360/390/430/768/1024/1440/1920 px geprüft:
keine horizontale Überbreite, Controls mindestens 48 px, Upload/Ersetzen/Entfernen,
Slot-Tausch, Doppelbelegungs-Sperre und Tastaturbedienung. Ein authentifizierter
Supabase-Upload bleibt ein Deployment-Smoke-Test; es wurden keine echten
Storage-Dateien oder Production-Zuordnungen verändert.

## Persönlicher Fahrerbild-Fallback

Unter **Admin → Fahrer → Fahrer bearbeiten → Bild und Karrierestatistik**
gibt es zusätzlich zum Profilbild **Result Graphic Image / Driver Render**.
Nur Benutzer mit der bestehenden Stammdatenberechtigung dürfen dieses Bild
hochladen, ersetzen oder entfernen.

Das persönliche Grafikbild bleibt für Ergebnisse ohne verfügbares Team-Slot-Bild
erhalten. Auch ein nicht erreichbares persönliches Grafikbild fällt auf das
Profilbild zurück. Neue Render-Vorgänge lesen die aktuellen Bildreferenzen;
bereits exportierte PNGs bleiben unverändert.

PNG, WebP und JPEG bis 4 MB (Profilbild weiterhin 3 MB). Die bestehende Dateisignatur-/MIME-Prüfung bleibt
aktiv. Sharp entfernt Metadaten, begrenzt Eingabepixel und erhält für Renderbilder
Transparenz und Seitenverhältnis (maximal 1400 × 1800, kein quadratischer Crop).
Freigestellte PNGs/WebPs im Rennanzug sind ideal. Keine automatische
Freistellung und keine künstlich erzeugten Fahrer.

Storage: bestehender öffentlicher Bucket aus `SUPABASE_DRIVER_IMAGE_BUCKET`
oder `SUPABASE_STORAGE_BUCKET`; neue Dateien liegen unter
`drivers/{driverId}/result/{uuid}.webp`. Schreiben erfolgt ausschließlich
serverseitig. Alte Dateien werden nach erfolgreicher DB-Aktualisierung
bereinigt; fehlgeschlagene DB-Updates räumen die neu angelegten Dateien auf.

## Migration / Rollout

Neue additive Migration:
`20261005120000_driver_result_graphic_image`

Sie ergänzt ausschließlich die nullable Textspalte
`Driver.resultGraphicImageUrl`. Keine Änderung an Profilbild, Fahreridentität,
Zuordnungen, Ergebnissen oder Historie. Die Migration muss vor Nutzung des neuen
Prisma-Clients in der Zielumgebung angewendet sein. Sie wurde von Codex nicht
gegen eine bestehende Datenbank ausgeführt. Frühere offene/fehlgeschlagene
Migrationen sind separat zu klären; hier wird kein Recovery automatisiert.

Keine neue Storage-Variable notwendig. Für die bisherigen automatischen
Grafik-Uploads bleibt `SUPABASE_RESULT_GRAPHICS_BUCKET` (Default:
`result-graphics`) erforderlich.

## Architektur

- `lib/graphics/templates/catalog.ts`: Typen, Labels, Session-Zuordnung, Layoutwahl.
- `templates/types.ts`: reines Render-Datenmodell.
- `templates/primitives.ts`: gemeinsame Schwarz/Magenta/Cyan-Tokens,
  XML-Escaping, begrenzte Textbreiten, sichere eingebettete Bilder.
- `templates/layouts.ts`: Classification, Solo, Duo, Podium und Grid.
- `result-graphic-data.ts`: testbare Auswahl, Sortierung und Zeit-/Gap-Aufbereitung.
- `result-graphic-service.ts`: echte App-Daten, Asset-Hydration, bestehende Job-Pipeline.
- `result-graphic-storage.ts`: kontrollierte Supabase-Quellen, keine Redirects,
  Byte-/Pixel-/Zeitlimits; maximal vier Assets werden gleichzeitig geladen.
- `result-graphic-renderer.ts`: SVG-Komposition und verlustfreier Sharp-PNG-Export.

Standardformat 1920 × 1080; größere Tabellen/Grids wachsen vertikal, statt
Teilnehmer abzuschneiden. Harte Höhen-/8-MB-Grenzen schützen den Renderer.
Textgrößen passen sich ihrer Spaltenbreite an; untrusted Text wird escaped.
Raster-Assets werden vor dem Einbetten normalisiert. Keine externe Browser-
oder Screenshot-Engine im Production-Renderer.

Alle Texte werden serverseitig mit OpenType.js aus mitgelieferten Barlow-TTFs
(Regular/Bold/Black) in SVG-Pfade umgewandelt. Noto Sans Regular/Bold übernimmt
Textläufe mit zusätzlichen Glyphen wie `ẞ`. Dateien, Herkunft und OFL-Lizenzen
liegen unter `assets/graphics/fonts`; Next Output Tracing schließt sie explizit
in Server-Bundles ein. Keine Systemfonts, CSS-Webfonts, Fontconfig-Konfiguration
oder Laufzeit-Downloads nötig. Sharp erhält ausschließlich geometrische Pfade,
keine SVG-Textknoten. Preview, Export und automatische Jobs verwenden denselben
Renderer. Nicht unterstützte Glyphen erzeugen einen kontrollierten Fehler,
keine stillen Kästchen. Vorhandene PNGs müssen neu erzeugt werden.

Textbreiten werden anhand tatsächlicher Glyphenkonturen begrenzt, inklusive
Kerning und NFC-Normalisierung. Identische Daten liefern mit denselben
mitgelieferten Fonts und derselben Sharp-Version deterministische PNGs.
Race Classification zeigt zusätzlich die gespeicherte Startposition (Grid)
und schnellste Rundenzeit (Best Lap); fehlende Werte bleiben „—“.

## Bestehende Automatisierung

Automatische Qualifying-/Race-/WM-Jobs laufen weiterhin nach Veröffentlichung
über die vorhandene Outbox; zusätzliche Highlight-Typen werden im Studio bei
Bedarf erzeugt, um nicht automatisch mehrere neue Discord-Posts zu senden.
Die exakte Liga-Zuordnung und vorhandenen Retry-Regeln bleiben erhalten.
Veraltete Ergebnisrevisionen werden nicht als aktuelle Job-Grafik gerendert.
Neurendern erhöht die Renderrevision und schreibt eine neue cache-sichere Datei.
Vorhandene Fremdänderungen an TCWM-Benennung und serieller Job-Verarbeitung
wurden erhalten.

## Lokale Prüfung

`npm test` enthält PNG-Decoding und deterministische Ausgabe für alle zehn
Typen, große Teilnehmerfelder, XML-/URL-Sicherheit, finale Platzierungen,
Qualifying-Gaps, Session-/Publication-Gates, fehlende Zeiten/Startpositionen
sowie transparente Renderbild-Verarbeitung.

`node --conditions=react-server --import tsx scripts/preview-result-graphics.ts`
erzeugt lokale PNGs und eine Kontaktübersicht in einem neuen temporären
Verzeichnis. Die klar beschrifteten synthetischen Fixtures sind ausschließlich
Testdaten; Production-Routen importieren sie nicht.

`node --conditions=react-server --import tsx scripts/verify-graphics-text.ts`
erzeugt Qualifying-, Race-, Pole- und Podium-PNGs sowie eine Sonderzeichenprobe
und Kontaktübersicht im temporären Verzeichnis. Die Beispielstrings durchlaufen
die echte Session-Auswahl, Ergebnisaufbereitung, Asset-Hydration und denselben
Composer wie der Production-Service; es gibt keinen Datenbankzugriff.
Regressionstests prüfen Glyphen, tatsächliche PNG-Textpixel, Spaltenbreiten und
identische Ausgabe in einem frischen Prozess mit leerer Fontconfig.

Beim Text-Fix wurden alle zehn Templates visuell geprüft; Qualifying, Race,
Pole und Podium zusätzlich aus der echten Aufbereitung mit den angeforderten
Beispielstrings. Eine lokale reine PNG-Vorschau wurde bei
360/390/430/768/1024/1440/1920 px auf vollständiges Laden, Seitenverhältnis und
Überbreite geprüft. Das Studio-UI wurde dabei nicht geändert; dies ersetzt
keinen authentifizierten Production-Smoke-Test. Die gebauten Preview-, Results-
und Automation-Trace-Manifeste enthalten alle fünf TTF-Dateien.

Graphics Studio und Renderbild-Uploader wurden mit den echten Komponenten
in einer isolierten lokalen UI-Prüfung bei 360/390/430/768/1024/1440/1920 px
geprüft: keine horizontale Überbreite, Bedienelemente mindestens 48 px hoch.
Die Podiumsvorschau wurde im Browser als vollständiges 1920 × 1080-PNG geladen.
Der automatisierte Download-Abschluss im In-App-Browser meldete einen Timeout;
das Speichern über einen normalen Browser sowie ein echter Supabase-Upload
sind deshalb noch als Deployment-Smoke-Test auszuführen.

## Dateien dieses Umbaus

Neu:

- `lib/graphics/templates/catalog.ts`
- `lib/graphics/templates/types.ts`
- `lib/graphics/templates/primitives.ts`
- `lib/graphics/templates/layouts.ts`
- `lib/graphics/result-graphic-data.ts`
- `lib/graphics/testing/fixtures.ts`
- `scripts/preview-result-graphics.ts`
- `prisma/migrations/20261005120000_driver_result_graphic_image/migration.sql`

Geändert:

- `lib/graphics/result-graphic-renderer.ts`
- `lib/graphics/result-graphic-renderer.test.ts`
- `lib/graphics/result-graphic-service.ts`
- `lib/graphics/result-graphic-storage.ts`
- `components/championship/ResultGraphicPreview.tsx`
- `components/championship/ResultsEditor.tsx`
- `app/api/admin/results/graphics/preview/route.ts`
- `components/drivers/DriverImageUploader.tsx`
- `app/(protected)/admin/drivers/[id]/page.tsx`
- `app/api/drivers/[id]/image/route.ts`
- `lib/storage/driver-image-storage.ts`
- `lib/master-data/types.ts`
- `lib/master-data/queries.ts`
- `prisma/schema.prisma`
- `docs/result-graphics.md`

Andere bereits vorhandene Working-Tree-Änderungen gehören nicht zu diesem Umbau.
