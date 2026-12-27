# Scan

Private Scan-App fürs iPhone (Web-App). Bücher und Dokumente scannen, kontrastreiches Schwarz-Weiß, Texterkennung auf dem Gerät, Export als durchsuchbare PDF. Alle Scans bleiben auf dem Gerät, es gibt keinen Server.

- Kein Build-Schritt: statische Dateien, veröffentlicht über GitHub Pages.
- `image.js` Bildverarbeitung · `scan-worker.js` Hintergrundarbeit · `ocr.js` Texterkennung (Tesseract) · `pdf.js` PDF-Bau · `store.js` Speicher (IndexedDB) · `app.js` Oberfläche · `sw.js` Offline-Betrieb
- **Nach jeder Änderung `V` in `sw.js` hochzählen**, sonst bekommt das iPhone die neue Fassung nicht.
- Test: `python test/make.py <ordner> 115` erzeugt künstliche Buchfotos, `python test/serve.py <ordner>` startet den Testserver auf Port 8766.

`vendor/` enthält Tesseract.js und Tesseract-Core 7.0.0 (Apache-2.0) sowie die deutschen Sprachdaten.
