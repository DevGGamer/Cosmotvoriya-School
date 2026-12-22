# Server hardening — fail2ban

fail2ban bans IPs that repeatedly fail SSH login. It is host-level (runs on the
server, not in a container) and is **not** installed by the deploy workflow — set it
up once, by hand, with sudo.

HTTP request floods are already handled without fail2ban: nginx rate-limits `/api/`
(`frontend/nginx/default.conf.template`, `limit_req`/`limit_conn`) and the backend
limits failed logins per account. fail2ban here only covers SSH.

`jail.local` in this folder is the canonical config. The install block below writes
the same content straight to the server, so it does not depend on the file being
copied there by a deploy.

## Install (run once on the server, as `deploy`)

```bash
sudo apt-get update && sudo apt-get install -y fail2ban

sudo tee /etc/fail2ban/jail.local >/dev/null <<'CONF'
[DEFAULT]
bantime  = 1h
findtime = 10m
maxretry = 5
# Never lock ourselves out. Add any fixed office/home IPs here, space-separated.
ignoreip = 127.0.0.1/8 ::1

[sshd]
enabled  = true
backend  = systemd
port     = ssh
maxretry = 5
CONF

sudo systemctl enable --now fail2ban
sudo systemctl restart fail2ban
```

## Check it works

```bash
sudo systemctl is-active fail2ban        # → active
sudo fail2ban-client status sshd         # shows the jail and "Currently banned"
```

## Tuning

- `bantime` — how long a ban lasts (default 1h). Raise to `24h` for persistent abusers.
- `maxretry` / `findtime` — 5 failures within 10 min → ban.
- `ignoreip` — add fixed office/home IPs so you never lock yourself out.

After editing `/etc/fail2ban/jail.local`: `sudo systemctl restart fail2ban`.

## Optional later: ban HTTP abusers

An nginx jail can ban IPs that keep tripping the edge rate limit (429). It needs the
nginx access log readable from the host (mount it out of the frontend container), so
it is left out here; the edge `limit_req` already sheds that load cheaply.
