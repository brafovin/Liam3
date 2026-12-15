# BlockDuels – Minecraft-Style 1v1 PvP

Spielbares 1v1-PvP im Minecraft-Java-Stil: 3D-Voxel-Welt (Three.js), echter Multiplayer (WebSocket),
Matchmaking, private Räume, ELO-Rangliste und Spielerprofile. Alle Texturen, Skins und Icons werden
prozedural im Code erzeugt (keine fremden Assets).

## Starten

```bash
npm install
npm start          # http://localhost:3000
```

Zwei Browser-Tabs (oder zwei Rechner im selben Netz) öffnen, je einen Namen wählen → **Spielen** →
Modus wählen → **Ranglistenspiel suchen** (Matchmaking) oder **Privater Raum** (Code teilen).
Zum Alleinüben: **Gegen Bot üben** (leicht / normal / schwer).

`PORT=8080 npm start` ändert den Port. Spielerdaten (ELO, Siege, Niederlagen, Statistiken) liegen in `data/players.json`.
`npm test` startet einen Integrationstest mit simulierten Clients (Matchmaking, Kampf, ELO, Räume, Blöcke, Kristalle, Bot).

## Steuerung

| Taste | Aktion |
|---|---|
| WASD | Bewegen |
| Leertaste | Springen (Kritische Treffer beim Fallen) |
| Shift (halten) / W doppelt tippen | Sprinten |
| C | Schleichen |
| Linksklick | Schlagen / Blöcke abbauen (halten) |
| Rechtsklick | Benutzen: Blöcke setzen, Bogen spannen, essen, Tränke/Perlen werfen, Kristalle setzen, Schwert blocken (1.8) |
| 1–9 / Mausrad | Hotbar |
| E | Inventar |
| F5 / F3 | Kameraperspektive / Debug-Info |
| Esc | Pause (Kampf läuft weiter) |

## Spielmodi

NoDebuff · Sword PvP (1.9-Cooldown) · Axe PvP (1.9-Cooldown) · Crystal PvP (Kristalle, Totems) · BuildUHC ·
Boxing (100 Treffer) · Sumo (von der Plattform schubsen) · Classic PvP (1.8). Pro Modus 2 Maps (16 insgesamt),
u. a. schwebende Sky-Arenen, Netherbrücke, End-Plattform, UHC-Wald, Boxring, Sumo-Scheibe.

## Mechanik

- Physik mit Minecraft-Konstanten bei 20 Ticks/s (Gravitation, Reibung, Sprung, Sprint, Schleichen mit Kantenschutz).
- Server-autoritativer Kampf: Reichweite, Trefferverzögerung (10 Ticks), Knockback (1.8-Formel inkl. Sprint-Hit),
  Kritische Treffer, Rüstung/Verzauberungen, Blocken, Angriffsleiste (1.9), Fallschaden, Void-Tod.
- Projektile (Pfeile, Wurftränke, Enderperlen) und Endkristalle werden serverseitig simuliert.
- Runden mit Respawn, Siegbedingung pro Modus („Erster auf N“), Aufgabe/Disconnect = Niederlage.
- ELO (K=32, pro Modus), Siege/Niederlagen/Kills/Tode, Siegesserien, Matchverlauf, Ranglisten pro Modus.
- Matchmaking weitet das ELO-Fenster mit der Wartezeit (±100 + 30/s).

## Struktur

```
shared/   Blöcke, Items, Modi/Kits, Maps, Physik (Client + Server nutzen denselben Code)
server/   HTTP + WebSocket, Lobby/Queue/Räume, Match-Logik, Bot, Datenbank (JSON)
client/   index.html, style.css, js/ (Rendering, Modelle, Spiel-Loop, UI, Audio)
```

Hinweis: Bewegung und Inventar sind client-seitig vertraut (Spaß-Projekt, kein Anti-Cheat).

## Neu: Welt-Modus und realistischere Grafik
- **Welt**: Jedes Match läuft auf einer neuen, zufällig generierten Insel (Seed pro Match). Strände, Seen, Berge, Höhlen, Wüste, Schnee und Wälder. Schwimmen, Bauen und Abbauen sind erlaubt. Server und Clients erzeugen dieselbe Welt aus dem Seed (`shared/worldgen.js`).
- **Blöcke**: 64-px-Texturen mit Detailstruktur, Normal-Maps, PBR-Material, Himmelsreflexionen und Tone-Mapping.
- **Waffen**: Schwerter, Axt, Bogen und Pfeile sind echte 3D-Modelle mit Metall-, Leder- und Holz-Materialien (`client/js/weapons.js`).

## Verbindungssystem (neu)
- **Handshake + Version:** Der Server meldet beim Verbinden sofort Protokoll-Version und Spielerzahl. Bei einer neuen Version fordert der Client zum Neuladen auf.
- **Zeitlimits statt Endlosschleife:** Server suchen max. 5 s, Anmelden max. 8 s, danach klare Fehlermeldung oder Offline-Modus.
- **Offline-Fallback:** Die Einzeldatei-Version (Artifact/Vercel) startet ohne Server direkt im Offline-Modus gegen Bots. Mit `?server=host:port` oder unter Optionen → Server-Adresse verbindet sie mit einem echten Server und fällt bei Ausfall automatisch auf Offline zurück.
- **Heartbeat + Ping-Anzeige:** Alle 4 s Ping, Anzeige oben rechts (grün/gelb/rot). Tote Verbindungen werden erkannt (Client 12 s, Server 30 s).
- **Automatisches Wiederverbinden:** Exponentielles Backoff, Hinweisbanner, Anmeldung läuft automatisch erneut.
- **Match-Wiederaufnahme:** Bricht die Verbindung mitten im Kampf ab, friert der Server das Match ein und wartet 20 s (`AWAY_MS`). Wer rechtzeitig zurückkommt, spielt weiter, sonst gilt es als Aufgabe. Der Gegner sieht einen Hinweis.
- **Konto-Übernahme:** Eine neue Anmeldung desselben Kontos (gleicher Token) ersetzt die alte Verbindung, die abgemeldet wird.
- **Automatische Anmeldung** für wiederkehrende Spieler (abbrechbar, Abmelden-Knopf im Menü).
- `npm test` prüft Handshake, Ping, Übernahme, falschen Token, Wiederaufnahme und Ablauf der Karenzzeit.
