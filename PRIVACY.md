# Privacy policy

Raid Signal is local-first. It does not include telemetry, advertising, account
integration, or cloud storage for screenshots, logs, quest state, or custom
pins.

## Desktop data

The Windows application reads only user-selected Escape from Tarkov screenshot
and log directories. Automatic quest import is off until the user reviews and
confirms a local preview. Raw profile IDs are one-way hashed before local
persistence. Quest progress, profile level, and custom waypoints always remain
on the local device and are not part of sharing sessions.

The optional **Copy Diagnostics** action copies counts and safe compatibility
categories only. It excludes filesystem paths, filenames, identifiers,
timestamps, fingerprints, and log contents. Raw Tarkov logs can contain account,
network, token, path, and chat data and must not be posted publicly.

## Sharing data

Internet and LAN sharing sends encrypted map ID, coordinates, heading, callsign,
sequence, and timestamp. AES-256-GCM encryption happens on the publishing device.
The invitation key remains in the URL fragment and is not sent to the HTTP or
WebSocket relay.

The public relay forwards ciphertext without parsing it and stores no message or
position history. The VPS and hosting provider can still observe connection IP
addresses, timing, and room activity. Anyone who possesses an invitation can
view the room, and a modified client holding the key can forge a position.

Opening Item prices can download the public market catalog for the selected game
mode from json.tarkov.dev. The provider receives the connection IP, mode and
request time. Searches and item selection run locally against a device cache.
The Prices tab in the Intel rail is off until the user enables it there; it
uses the same json.tarkov.dev files plus item icons from assets.tarkov.dev,
refreshes every ten minutes only while open, and can be disabled from the tab.
Other outbound features include Internet sharing and external links. LAN
sharing uses the user's selected local network.

## Retention and control

The relay has no database or history. Internet invitation identifiers expire
after three hours. Local settings and progress can be removed by clearing the
application data or uninstalling the application.

Report suspected privacy or security defects through GitHub's private
vulnerability reporting flow described in [SECURITY.md](SECURITY.md).
