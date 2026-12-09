## Intel Quests and Prices

Open Quests in the desktop Intel rail to see active quests for your profile, with objectives for the current map first. Select a mapped objective to focus its location. The opt-in Prices tab searches public market data locally for regular PvP, seasonal PvP, and PvE, including trader offers and value per slot.

Thank you to @itsdekii for contributing the Intel tabs, quest notification fallback, and removal of running-process discovery in [PR #82](https://github.com/QTtrash/tarkov-map/pull/82). Settings schema v2 and sharing protocol v1 remain compatible. Quest progress stays on the device.

## Windows x64 download

The unsigned NSIS installer is `Raid-Signal-Setup-1.6.0.exe` (37,378,524 bytes). Verify the download with PowerShell:

```powershell
Get-FileHash .\Raid-Signal-Setup-1.6.0.exe -Algorithm SHA256
```

Expected SHA-256: `7ee41862bfbc31206e977c0c9ad103521523771164b626ad501bad9c3b641476`. The accompanying checksum and release manifest identify the same bytes.

## Build and verification

Manually built on Windows 11 x64 from protected tag `v1.6.0`, commit `f6c3e3d9b999702b99f470b27b4d3285fb9f7725`. Node 22.23.2, npm 11.14.1, Rust and Cargo 1.93.0, Tauri CLI 2.11.5.

- The full repository gate passed, including 100 frontend, 5 relay and 37 Rust tests, builds, Clippy, asset checksums and both npm audits. All 18 Chromium end-to-end tests passed. The x64 NSIS build passed after correcting the build shell's CI flag.
- Microsoft Defender 4.18.26100.4, engine 1.1.26110.6, signatures 1.465.19.0 (December 9, 2026), reported no threats. Protection history was checked.
- ClamAV 1.5.5, daily database 28206 (December 9, 2026), scanned the same installer and reported zero infected files.
- Syft 1.57.2 generated the SPDX 2.3 JSON SBOM. The root npm, relay npm and Rust lockfile dependency names and versions were checked against it, including npm development dependencies.

The published installer opened on Windows. The manual smoke test ended before installation completed or the installed Intel tabs were exercised.
