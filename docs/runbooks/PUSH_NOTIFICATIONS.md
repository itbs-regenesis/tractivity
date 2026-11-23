# Push notifications: setup, verification and troubleshooting

Audience: the person who runs the server. A short Indonesian version for the owner is in
[`PUSH_NOTIFIKASI.md`](PUSH_NOTIFIKASI.md).

## 1. How the chain works

Web Push has five links. A notification arrives only when all five hold.

| # | Link | Where | What can be wrong |
|---|---|---|---|
| 1 | The VAPID key pair | `.env`: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (optional `VAPID_SUBJECT`) | Never made (a server installed before notifications existed has none), only one key, or two keys that are not a pair |
| 2 | The app has the keys | `docker/compose.yml` passes the three variables to the `app` service | `.env` was edited but the container was only restarted: a restart does not read `.env` again |
| 3 | The browser subscribes | The public key reaches the browser from `GET /api/v1/notifications`; the service worker `push` and `notificationclick` handlers are in `src/app/sw.ts` | Permission denied, iPhone not added to the Home Screen, a subscription made with an older key |
| 4 | The server stores the subscription | `POST /api/v1/notifications/subscriptions` (table `push_subscriptions`) | Push is off, so the server refuses with 409 `NOTIFICATIONS_OFF` |
| 5 | The server sends | The job `runNotificationJob` runs inside the `app` service every minute (`NOTIFY_JOB=on`); the test button sends at once | The server cannot reach the push service (no outbound internet or DNS), or the push service refuses the message |

The app reports the truth about links 1, 2, 4 and 5; it does not stay silent:

- **Account page, Notifikasi card**: "Notifikasi push: aktif", or "belum dikonfigurasi di server (kunci VAPID belum diisi)", or "tidak bisa dipakai,
  kunci VAPID di server salah" followed by the exact reason.
- **Superadmin, Sistem, Ringkasan, Notifikasi push**: the same status, whether the minute job runs and when it last ran, devices
  and people subscribed, devices that failed in a row, and messages delivered in the last 24 hours.
- **The test button** (Kirim notifikasi uji) answers with the reason when the message does not arrive (section 5).

The status values are `ON` (keys fine), `OFF` (no key at all) and `BROKEN` (set, but wrong). The reasons are `NO_KEYS`,
`ONE_KEY_MISSING`, `BAD_PUBLIC_KEY`, `BAD_PRIVATE_KEY` and `KEYS_DO_NOT_MATCH`. The check is made without sending anything
(`src/server/push-keys.ts`): both keys must be URL safe base64, the public key 65 bytes starting with `0x04`, the private key 32 bytes,
and the public key must be the one that belongs to the private key.

## 2. Make the keys (once per server)

Run these on the server, in the project folder. Never paste the private key into a chat, an email or the repository.

1. See what is there: `bash docker/ops/push-keys.sh --check`. Exit status 0 means a pair of the right shape is in `.env`; 2 means none;
   1 means incomplete or malformed (remove both lines, then continue).
2. Make and write the pair: `bash docker/ops/push-keys.sh --apply`. It refuses to overwrite a pair that exists.
3. **Recreate** the app so it reads `.env`:
   `docker compose --env-file .env -f docker/compose.yml up -d app`
   (`docker compose restart app` is not enough.)
4. Verify: `bash docker/ops/doctor.sh`. The Settings section says the keys have the right shape and the Services section says the
   app container has them.
5. Verify in the app: sign in as the Superadmin, open **Sistem**, **Ringkasan**: "Notifikasi push: aktif". Then do section 4 on one device
   and press **Kirim notifikasi uji**.

Changing the key pair later makes every device subscribe again (the browser refuses the old subscription). The app handles that by
subscribing again with the new key when a person presses Aktifkan; people with an old subscription see the test button answer
"matikan lalu aktifkan lagi di perangkat ini".

Optional: `VAPID_SUBJECT` (an `https://` address or a `mailto:`) is the contact the push services may use. Empty means the app address.

## 3. The notification job

It runs inside the `app` service, once a minute, when `NOTIFY_JOB=on`. It claims each decision in `notification_log` before sending, so
a restart or a second tick never sends the same thing twice. What it sends: DA reminders to start (10 minutes before the shift) and to close
the day; to SPV, Manager and Superadmin: DA who have not started, new findings, low scorecards. A DA with a day off gets no reminder and
causes no alert (`docs/launch/SKEMA_HARI_LIBUR.md`). Demo accounts hear only about demo data.

Check it: `docker compose --env-file .env -f docker/compose.yml logs --since 10m app | grep -i notification`. A line
"notification job idle: push is not set up" means links 1 or 2 are broken. "notification job failed" carries the error.

## 4. How each person enables notifications

Everyone enables them on their own device: **Akun**, card **Notifikasi**, **Aktifkan di perangkat ini**, then **Izinkan** in the browser's
dialog. The permission and the subscription belong to that browser on that device.

- **Android, Chrome**: nothing else is needed. If the dialog was dismissed, open the site settings (the padlock in the address bar, then
  Permissions) and allow Notifications, then reload.
- **iPhone and iPad**: Safari delivers web push only to a web app that was **added to the Home Screen** and only from iOS 16.4. Open the site
  in Safari, Share, **Add to Home Screen**, open the app from the new icon, and only then enable notifications in the card. In a normal Safari
  tab the card says so and offers no button.
- **Desktop, Chrome or Edge**: same as Android. Focus modes of the operating system can hide the notification without any fault of the app.

Company tablets that several DA share: the subscription follows whoever signs in on the device and is removed on sign out, so a notification
for one person never shows on the next person's session.

## 5. What the test button says, and what to do

| The button says | Meaning | What to do |
|---|---|---|
| Notifikasi uji dikirim | The push service accepted the message | If nothing shows: system settings (Do Not Disturb, the browser's notification permission, the Android battery saver) |
| Belum ada perangkat yang aktif | No subscription for this person | Press Aktifkan di perangkat ini first |
| Perangkat ini sudah tidak dikenal (404 or 410) | The browser gave up the subscription (data cleared, permission removed, app reinstalled). The server removed it | Press Aktifkan again |
| Layanan push menolak kunci server (401 or 403) | The subscription was made with other keys than the server has now | Matikan, then Aktifkan di perangkat ini. If every device fails, check the keys with the Superadmin page |
| Layanan push menolak pesannya (400, 413) | The message or the address is invalid | Matikan, then Aktifkan again |
| Layanan push meminta menunggu (429) | Too many messages | Wait a few minutes |
| Layanan push sedang bermasalah (5xx) | Fault at Google, Mozilla or Apple | Try later; nothing to fix here |
| Server tidak bisa menjangkau layanan push | The server got no answer at all | Outbound internet and DNS of the server: from the server, `curl -sI https://fcm.googleapis.com` must answer with an HTTP status line; if the server sits behind a proxy or firewall, allow outbound HTTPS to the push services |

A subscription that fails five times in a row with an error other than 404 and 410 is dropped as well. A 404 or 410 drops it at once.

## 6. Troubleshooting table

| Symptom | Likely cause | Check | Fix |
|---|---|---|---|
| Card says "belum dikonfigurasi di server" | No keys in `.env` or the container | `push-keys.sh --check`, `doctor.sh` | Section 2 |
| Card says "kunci VAPID di server salah" | One key, wrong shape, or not a pair | The reason in brackets | Remove both lines from `.env`, `--apply`, `up -d app` |
| `.env` has keys, card still says OFF | Container was restarted, not recreated | `doctor.sh`: "the app container does not have them" | `up -d app` |
| No Aktifkan button, text about the Home Screen | iPhone in a Safari tab | | Add to Home Screen first |
| "Izin ditolak di peramban" | Permission was denied once | Site settings | Allow Notifications, reload |
| Test works, reminders do not | `NOTIFY_JOB=off`, a day off, a user switch, or the time window | Superadmin page: job state; Akun: the switches | Set `NOTIFY_JOB=on`; the reminders come 10 minutes before the shift only for a DA who has not opened the day |
| Everybody fails with 403 after the keys were changed | Old subscriptions | Test button | Each person: Matikan, Aktifkan |
| Nothing arrives, no error | Notifications are hidden by the system | Do Not Disturb, battery saver, per app notification settings | Device settings |

## 7. What was verified and what was not (Revision 8, R10)

Verified by test with a fake sender (no push service is contacted): every key status and reason; that no sender is built from wrong keys;
the public key is withheld and the subscription refused when push is not usable; the test button for each answer of the push service
(accepted, no device, 404, 410, 401, 403, 400, 413, 429, 503, no answer); that a device that is gone is removed and one that failed once is
kept; per person switches by kind; the whole Superadmin status block; the openssl pipeline of `push-keys.sh` and `install.sh` (run on the
development machine) produces a pair of the right shape (87 and 43 characters) whose public key is the one of the private key.

Not verified: delivery to a real device (the owner and the developer will do it together on real Android and iPhone devices), the behaviour of
a corporate network that blocks the push services, and the Home Screen flow on iOS.
