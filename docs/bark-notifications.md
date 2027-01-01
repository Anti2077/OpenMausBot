# Bark notifications (iOS)

OpenMausBot can push four kinds of alert to an iPhone through
[Bark](https://github.com/Finb/Bark) — a bot finishing (`done`), asking a
question (`question`), waiting for approval (`approval`), and a routine
failing (`routine-failed`). Approvals and questions are sent at Bark's
`timeSensitive` level so they ring through Focus. This is an alternative to
the paired-phone relay for headless installs, and it works with a
self-hosted Bark server.

It is off until a device key is configured. Nothing leaves the server
before that.

## Configure

In the app: **Settings → Notifications → Bark** — paste the device key from
the Bark app, optionally change the server, flip the switch, and send a
test push. The key is write-only in Settings; it is never read back out.

From a terminal:

```sh
openmausbot bark set --device-key KEY [--server https://bark.example] [--kinds done,approval]
openmausbot bark test
openmausbot bark status
openmausbot bark off   # keeps the saved key
```

Or in `config.json`:

```json
{ "bark": { "enabled": true, "deviceKey": "…", "server": "https://api.day.app", "kinds": ["done", "question", "approval", "routine-failed"] } }
```

The environment wins over the file, for container and service installs:
`OMB_BARK=0|1`, `OMB_BARK_DEVICE_KEY`, `OMB_BARK_SERVER`.

## Notes

- The device key is a credential. It is stored in `config.json` with the
  other keys, never logged, and only sent to the configured Bark server.
  A non-localhost server must use `https`.
- A Bark outage never fails a turn: pushes are fire-and-forget with a
  10-second timeout, and a refused push is one log line.
- Before this existed, the way to get Bark alerts was an external forwarder
  polling `GET /api/notifications` over loopback. Loopback requests carry
  owner trust on a personal install (see `server/request-auth.ts`), so any
  local process could read the notification feed that way. The built-in
  push removes the need for that poller; it does not change loopback trust,
  which the desktop app relies on.
