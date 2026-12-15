# Spiele-Shop (3,00 €) mit Stripe

Dunkle Gaming-Verkaufsseite mit echter Bezahlung und geschütztem Download. Keine Abhängigkeiten, nur Node 18+.

## Lokal ausprobieren
```bash
cd shop
npm start        # http://localhost:3100  (Demo-Modus ohne Stripe-Key: Kauf wird simuliert)
npm test         # 24 Tests: Kauf, Download-Schutz, Webhook, Signaturen
```
Der Demo-Modus funktioniert **nur auf localhost** und nur ohne `STRIPE_SECRET_KEY`. Auf einem echten Server liefert ein fehlender Key eine Fehlermeldung, nie einen kostenlosen Download.

## Inhalte austauschen
Alles Wichtige steht in `public/config.js`: Spielname, Slogan, Hero-Bild, Trailer (YouTube-ID oder Videodatei), Screenshots, Bewertungen. Texte der Features, FAQ und Rechtsseiten stehen direkt in den HTML-Dateien in `public/`.

## Live schalten (Vercel)
1. Repository bei Vercel importieren und als **Root Directory** `shop` einstellen.
2. Unter *Settings → Environment Variables* die Werte aus `.env.example` eintragen (mindestens `STRIPE_SECRET_KEY`, `SITE_URL` und eine Download-Variante).
3. Optional, aber empfohlen: In Stripe einen Webhook auf `https://deine-domain.de/api/webhook` für `checkout.session.completed` anlegen und `STRIPE_WEBHOOK_SECRET` setzen. Mit `RESEND_API_KEY` und `MAIL_FROM` bekommen Käufer den Download-Link zusätzlich per E-Mail.
4. Teste zuerst mit `sk_test_…` und der Testkarte `4242 4242 4242 4242`, dann auf Live-Keys wechseln.

## So ist der Download geschützt
* Der Preis (300 Cent, EUR) steht nur im Server-Code (`lib/util.js`), der Browser kann ihn nicht ändern.
* `/api/download` fragt bei **jedem** Aufruf Stripe, ob die Session bezahlt ist (Betrag, Währung, dieser Shop). Sonst 403.
* Die Spieldatei liegt nie öffentlich: entweder in einem privaten S3/R2-Bucket (Link läuft nach 10 Minuten ab) oder in `private/` (wird nicht ausgeliefert).
* Auf Vercel sind Antworten auf ca. 4,5 MB begrenzt. Für größere Spiele S3/R2 nutzen.
* Die Session-ID in der Download-URL ist der „Schlüssel“ des Käufers. Weitergeben ist möglich, wie bei jedem Link-Download. Für strengere Kontrolle kannst du Downloads pro Bestellung zählen.

## Rechtliches (bitte unbedingt prüfen)
* Impressum, Datenschutz und Widerruf sind **Vorlagen mit Platzhaltern**. Trage deine Daten ein und lass sie rechtlich prüfen.
* Vor dem Kauf muss der Kunde dem sofortigen Download und dem Verlust des Widerrufsrechts zustimmen. Die Checkbox ist eingebaut, die Zustimmung wird in Stripe (`metadata`) gespeichert.
* Die Bewertungen sind Platzhalter und als solche markiert. Erfundene Bewertungen auf einer echten Verkaufsseite sind in der EU verboten. Trage nur echte ein und setze danach `placeholderReviews: false`.
