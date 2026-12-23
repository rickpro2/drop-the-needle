# Put Drop the Needle on DigitalOcean

This runs the game on its own DigitalOcean server (a "droplet"). It runs as two Docker containers:

- **game**: the Drop the Needle server
- **caddy**: gets a free HTTPS certificate for your address and forwards traffic, including the live buzzer connections, to the game

The setup takes about 20 minutes. Replace `game.rickieproctor.com` everywhere with the address you want.

---

## 1. Put the code on GitHub

1. On github.com, create a new repository named `drop-the-needle`. Private is fine.
2. Upload every file in this folder except `node_modules`. Drag them onto the repository page, or use git:

   ```bash
   git init
   git add .
   git commit -m "Drop the Needle"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/drop-the-needle.git
   git push -u origin main
   ```

Never upload a file named `.env`. It holds your password, and `.gitignore` already keeps it out.

## 2. Create the droplet

In DigitalOcean, choose **Create → Droplets**:

| Setting | Choose |
|---|---|
| Region | The one closest to you, such as New York |
| Image | **Ubuntu 24.04 (LTS) x64** |
| Size | Basic → Regular → the **1 GB RAM** plan (the cheapest plan also works, but 1 GB is more comfortable) |
| Authentication | **SSH key** (recommended), or a strong root password |
| Hostname | `drop-the-needle` |

Click **Create Droplet** and copy its **IPv4 address** (for example `164.90.1.23`).

## 3. Point your address at the droplet

Go to wherever the DNS for `rickieproctor.com` is managed (your web host's control panel, or your domain registrar) and add one record:

| Type | Name / Host | Value | TTL |
|---|---|---|---|
| A | `game` | your droplet's IPv4 address | 300 (or the lowest offered) |

This only adds the `game.` subdomain. Your main website and email aren't affected.

It can take from a few minutes up to an hour to take effect. To check, run `ping game.rickieproctor.com` on your computer. It should show the droplet's IP.

## 4. Log in to the droplet and install Docker

On your computer, open Terminal (Mac) or PowerShell (Windows):

```bash
ssh root@YOUR-DROPLET-IP
```

Answer `yes` the first time it asks. Then run these one at a time:

```bash
# Updates
apt update && apt -y upgrade

# Docker (the official install script)
curl -fsSL https://get.docker.com | sh

# Firewall: allow SSH and web traffic only
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
```

Check that Docker works with `docker --version`.

## 5. Download the game onto the droplet

**If your repository is public:**

```bash
git clone https://github.com/YOUR-USERNAME/drop-the-needle.git
```

**If it's private,** give the droplet a read-only "deploy key":

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github -N ""
cat ~/.ssh/github.pub
```

Copy the line that prints. On GitHub, open your repository → **Settings → Deploy keys → Add deploy key**. Paste it, name it `droplet`, leave **Allow write access** unchecked and save. Then, back on the droplet:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github\n' >> ~/.ssh/config
git clone git@github.com:YOUR-USERNAME/drop-the-needle.git
```

Answer `yes` when it asks about GitHub's fingerprint.

## 6. Set your address and host password

```bash
cd drop-the-needle
cp .env.example .env
nano .env
```

Change the two lines:

```
DOMAIN=game.rickieproctor.com
HOST_PASSWORD=pick-a-strong-password
```

To save and exit nano: press **Ctrl+O**, then **Enter**, then **Ctrl+X**.

## 7. Start it

```bash
docker compose up -d --build
```

The first build takes a minute or two. Then check it:

```bash
docker compose ps          # both "game" and "caddy" should say Up / running
docker compose logs caddy  # look for "certificate obtained successfully"
```

Open **https://game.rickieproctor.com/host** on your computer, sign in with your host password, and start a game. 🎉

- Players: `https://game.rickieproctor.com` (or scan the QR code on the big screen)
- Host: `https://game.rickieproctor.com/host`
- Big screen: the **Open big screen** button on the dashboard

The game restarts by itself if the droplet reboots.

---

## Updating the game later

Push your changes to GitHub, then on the droplet:

```bash
cd ~/drop-the-needle
./update.sh
```

It pulls the new code, rebuilds and restarts. Any game in progress ends, so don't update in the middle of a party.

## Changing the password or address

Edit `.env` (`nano .env`), then run `docker compose up -d`.

## If something isn't working

| Problem | Fix |
|---|---|
| The browser says the site isn't secure, or the certificate failed | DNS isn't pointing at the droplet yet. Check with `ping game.rickieproctor.com`, wait, then run `docker compose restart caddy`. |
| The page doesn't load at all | Run `docker compose ps`. If something isn't running, `docker compose logs game` shows why. Also check that the firewall allows ports 80 and 443 (`ufw status`). |
| "Wrong host password" | It's the `HOST_PASSWORD` in `.env`. After changing it, run `docker compose up -d`. |
| You want to see what's happening | `docker compose logs -f` (press Ctrl+C to stop watching). |

## Keeping it safe

- Ubuntu installs security updates automatically. Every month or so, run `apt update && apt -y upgrade` and reboot if it asks.
- Use a strong host password and keep `.env` off GitHub.
- Turn on DigitalOcean's weekly backups for the droplet if you'd like a safety net (small extra cost). The game itself saves nothing permanently, so there's no data to lose.
