# The outside watcher (RS-29)

> Resilience and security spec RS-29, built in RS-g4b2 (2026-12-24). Code: `scripts/watcher/`.

Every alert we send goes through Cloudflare: the notify Worker, the back office, the alert intake. If Cloudflare itself is down, none of them can say so. The watcher runs somewhere else, on the live sessions VPS (Domains.co.za, ADR-0022), and texts the owners straight through Meta.

## 1. What it checks, every minute

| Check | Address | Passes when |
|---|---|---|
| `site` | `https://robotsforall.org.za/` | 200, and the page says *Robots For All* (not a host's error or parking page) |
| `db` | `https://robotsforall.org.za/db/auth/v1/user`, signed out | any answer below 500 (Supabase says 401 through our Pages Function); 503 means accounts are not set up, which also counts as down |
| `admin` | `https://admin.robotsforall.org.za/` | any answer below 500, without following redirects; with the Access service token (§3, step 4) this reaches the back office's Worker, without it only Cloudflare Access |

Each check waits at most ten seconds.

## 2. When it texts

- After **three failed minutes in a row**, one text naming what is down: *Outside watcher: the site not answering for 3 minutes*.
- **Hourly** while it stays down (*… (still down)*), and once when everything answers again (*… answers again after about 40 minutes*).
- At most **eight texts a day** in all, so a flapping site can't flood anyone.
- On WhatsApp, with the same approved `admin_alert` template the notify service uses for critical alerts (RS-g3b1; `docs/deploy.md` §11 step 4b). No link, nothing personal. Owners without WhatsApp get the same line by SMS through BulkSMS (RS-g3b2; `docs/deploy.md` §11 step 4c).

The log (journald) holds one line a run: each check, its status, and how many texts went. Never a number.

## 3. Set it up (owner, once)

On the VPS, as root:

1. **Node 22 or later**: `node --version` (install from the distribution or nodejs.org if missing).
2. **The files and a user of its own:**
   ```
   useradd --system --no-create-home --shell /usr/sbin/nologin rfa-watcher
   mkdir -p /opt/rfa-watcher
   cp scripts/watcher/watch.mjs /opt/rfa-watcher/
   cp scripts/watcher/rfa-watcher.service scripts/watcher/rfa-watcher.timer /etc/systemd/system/
   ```
3. **The settings file**, `/etc/rfa-watcher.env`, then `chmod 600 /etc/rfa-watcher.env` (root only; systemd reads it before the run drops to `rfa-watcher`):
   ```
   WATCH_PHONES=+27…,+27…
   WHATSAPP_TOKEN=…
   WHATSAPP_PHONE_ID=…
   WHATSAPP_ADMIN_ALERT_TEMPLATE=admin_alert
   WATCH_SMS_PHONES=+27…
   BULKSMS_TOKEN_ID=…
   BULKSMS_TOKEN_SECRET=…
   ```
   `WATCH_SMS_PHONES` holds the numbers of owners who chose **By SMS** on Capacity (leave the three SMS lines out if nobody did); the BulkSMS token is the notify service's, or better a second token on the same account.
   The numbers are the owners' own, the same ones verified on **Capacity**. The WhatsApp token and phone id are the notify service's (or, better, a second system-user token for the same number, so either can be revoked alone).
4. **Optional, the back office's Worker:** in Cloudflare Zero Trust → Access → Service Auth, make a service token *Outside watcher* and add it to the back office's application with a *Service Auth* policy; then add `WATCH_ACCESS_ID=…` and `WATCH_ACCESS_SECRET=…` to the settings file.
5. **Start it:** `systemctl daemon-reload && systemctl enable --now rfa-watcher.timer`. Check with `journalctl -u rfa-watcher -n 5`: `site=ok(200) db=ok(401) admin=ok(302)`.
6. **Test a text once:** set `WATCH_SITE=https://robotsforall.org.za/not-a-page` in the settings file for four minutes, see the text arrive, then take the line out (the next good run sends *answers again*).

## 4. Keeping it right

- When someone stops being an owner, or removes their number on Capacity, take their number out of `WATCH_PHONES` (or `WATCH_SMS_PHONES`) the same day (spec §4).
- When the WhatsApp token is rotated (`docs/runbook.md` §6.1), change it here too.
- When the VPS is replaced, set the watcher up again; until then Cloudflare's own notifications and our heartbeat on Capacity are the only alerts.
