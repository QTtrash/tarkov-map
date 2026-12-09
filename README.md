# Raid Signal

Local-first Escape from Tarkov map intelligence and end-to-end encrypted squad
position sharing for Windows.

[![Release](https://img.shields.io/github/v/release/QTtrash/tarkov-map?display_name=tag&sort=semver)](https://github.com/QTtrash/tarkov-map/releases/latest)
[![License](https://img.shields.io/badge/code-Apache--2.0-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows-0078D4.svg)](https://github.com/QTtrash/tarkov-map/releases)

![Raid Signal — local-first, encrypted, and open source](public/images/raid-signal-open-source.png)

> **License boundary:** Raid Signal's original source code is Apache-2.0. Bundled
> community map artwork and game-data snapshots are separately licensed and
> include noncommercial or usage restrictions. Read [the asset ledger](ASSET_LICENSES.md)
> before redistributing the complete application.

Raid Signal passively observes screenshot filenames and application logs written
by Tarkov. It does not read game memory, inject input, automate play, or modify
game files. No official approval or anti-cheat guarantee is implied.

## Features

![Raid Signal desktop map](public/images/raid-signal-desktop.webp)

- Native Tauri desktop map and compact always-on-top overlay with live squad,
  quest, and extract markers.
- Screenshot coordinate parsing, raid/map detection, floors, POIs, extracts,
  quests, candidate find-item locations, and local custom waypoints.
- Experimental, opt-in quest progress import for recognized Tarkov-created log
  records, with an anonymized review, privacy-safe diagnostics, isolated PvP,
  PvE, and Seasonal profiles, and manual corrections. Current Tarkov builds may
  not retain a supported quest-event format; Raid Signal never guesses progress
  from ambiguous lifecycle traces or unrelated IDs.
- Open **Quest Navigator → Story** for offline chapter checklists, including Tour.
  After an empty import, **Select quests manually** searches trader quests across all maps.
- Open **Intel → Quests** on the desktop map for your active quests. Select a mapped
  objective to focus its location. **Intel → Prices** shows flea and trader prices for
  regular PvP, seasonal PvP, or PvE, including value per inventory slot.
- Open **Item prices** on desktop or the interactive overlay to search flea and trader prices
  by game mode. Click a named requirement or reward in the desktop quest navigator for its quote.
- Three-hour Internet invitations and same-Wi-Fi LAN sessions.
- AES-256-GCM position updates with a fresh nonce and room-bound authenticated
  data; invitation keys remain in URL fragments and never reach the relay.
- Hosted phone companion that decrypts and renders positions locally.
- No telemetry, account integration, relay message history, or cloud quest/pin
  storage.

## Install and verify

Download the Windows installer and SHA-256 file from the
[latest published release](https://github.com/QTtrash/tarkov-map/releases/latest).
Installers are unsigned initially, so Windows may display an unknown-publisher
warning. Do not download installers from repository commits or third-party mirrors.

Verify the checksum in PowerShell from the directory containing both downloads.
Enter the version shown on the release page when prompted.

```powershell
$version = Read-Host "Release version (for example, 1.6.0)"
$installer = "Raid-Signal-Setup-$version.exe"
$expected = (Get-Content -LiteralPath "$installer.sha256").Split()[0]
$actual = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actual -ne $expected) { throw "Raid Signal checksum mismatch" }
```

For the existing v1.4.1 release, use the GitHub CLI to verify its original
GitHub Actions build provenance:

```text
gh attestation verify Raid-Signal-Setup-1.4.1.exe -R QTtrash/tarkov-map
```

The v1.4.1 release also contains `release.json` and an SPDX SBOM. The historical
[release workflow history](https://github.com/QTtrash/tarkov-map/actions/workflows/release.yml)
records the successful build, Microsoft Defender scan, independent ClamAV scan,
and publication gate. These controls provide traceable release evidence; they
are not a third-party security audit or anti-cheat approval.

For v1.6.0, the release notes record the manual Windows build, installer checksum,
and Microsoft Defender and ClamAV scans. See the [v1.6.0 release](https://github.com/QTtrash/tarkov-map/releases/tag/v1.6.0)
and the [manual release procedure](docs/RELEASING.md).

After installation, use the
[v1.4.1 manual Windows test](docs/MANUAL_TEST_V1.4.1.md) to check the map,
overlay, candidate quest locations, screenshot locator, extract persistence,
and optional encrypted sharing flows.

Quest-log compatibility reports must use the app's **Copy Diagnostics** action.
Never publish raw Tarkov logs; they can contain account, network, token, path,
and chat data. Use the dedicated
[compatibility report](https://github.com/QTtrash/tarkov-map/issues/new?template=quest_log_compatibility.yml)
for counts-only reports.

## Build and verify

Requirements are Node 22.23, npm 11.14, Rust 1.93, and the current
[Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/).

```text
npm ci
npm --prefix relay ci
npm run check:all
npm run tauri:dev
```

Useful commands:

| Command                 | Purpose                                        |
| ----------------------- | ---------------------------------------------- |
| `npm run dev`           | Browser preview on port 1420                   |
| `npm run tauri:dev`     | Native Windows development app                 |
| `npm test`              | Frontend/domain unit tests                     |
| `npm run test:e2e`      | Playwright critical user journeys              |
| `npm run assets:verify` | Verify bundled hashes and intelligence bundles |
| `npm run check:all`     | Required local quality gate                    |

## System shape

```text
Tarkov-created files -> Rust watcher/parsers -> validated Tauri events -> desktop UI
                                                               |
                                                               v
                                                     AES-GCM ciphertext
                                                               |
                                      Node Internet relay or native LAN relay
                                                               |
                                                               v
                                               desktop / phone companion
```

The Node relay serves the landing page and companion, enforces bounded rooms,
connections, payloads, and message rates, and forwards ciphertext only. It never
receives the fragment key or parses position messages. Installers are hosted only
as GitHub Release assets. See [architecture](docs/ARCHITECTURE.md),
[security model](docs/SECURITY.md), and [VPS deployment](docs/DEPLOYMENT.md).

## Privacy limitations

The relay can observe connection IP addresses, timing, and room activity even
though it cannot decrypt messages. Anyone with an invitation can view the room,
and a modified client holding the key can forge a position. Treat invitations as
secrets and use LAN mode only on a trusted network.

## Contributing and support

Read [AGENTS.md](AGENTS.md) for repository navigation and [CONTRIBUTING.md](CONTRIBUTING.md)
for the development workflow. Use GitHub Issues for reproducible defects and
scoped implementation work, Discussions Q&A for setup and usage help,
Discussions Ideas for product suggestions, the community Discord for informal
help, and private vulnerability reporting for security issues. The
[Code of Conduct](CODE_OF_CONDUCT.md) applies to all project spaces.
Read the [privacy policy](PRIVACY.md) for the desktop, Internet relay, and LAN
sharing boundaries.

## Licensing and attribution

- Original Raid Signal code and documentation: [Apache-2.0](LICENSE).
- SVG maps and RE3MR-derived raster maps: CC BY-NC-SA 4.0 plus the source-specific
  conditions recorded in [ASSET_LICENSES.md](ASSET_LICENSES.md).
- Tarkov.dev metadata: MIT; data/API terms remain upstream-controlled.
- Complete notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [NOTICE](NOTICE).

Escape from Tarkov and related materials are property of their respective owners.
Raid Signal is independent and not endorsed by Battlestate Games, Tarkov.dev, or
the community map authors.
