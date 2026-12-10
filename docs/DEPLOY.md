# Deploying AViSha Sim on a server

One Docker image holds the frontend, the backend, `arduino-cli`, ESP-IDF and
the ESP32 emulator. Caddy sits in front of it and handles HTTPS.

## What you need

- A Linux server with Docker (Compose v2.24 or newer), about 4 GB RAM and
  40 GB of disk. The first build downloads a lot (ESP-IDF) and takes a while.
- A domain with an A record pointing at the server. Ports 80 and 443 open.
- The ESP32 emulator files. Either a key from
  <https://velxio.dev/license/signup>, or your own QEMU build in
  `prebuilt/qemu/` (see `docs/BUILD-QEMU.md`). Without them the image does not
  build. Check the terms of the key you get before using it for a public
  service; the free tier is called "personal".

## Steps

```bash
git clone https://github.com/ajangrahmat/avisha-sim.git
cd avisha-sim
cp deploy/.env.example .env     # set SIM_DOMAIN and VELXIO_LICENSE_KEY
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Open `https://<SIM_DOMAIN>`. The first visit can take a minute while Caddy gets
the certificate.

Update later:

```bash
git pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Logs: `docker compose logs -f velxio` and `docker compose logs -f caddy`.

## Good to know

- Libraries and compile caches live in Docker volumes, so they survive
  updates. `./data` holds the app's own data.
- Anyone who can open the site can compile code on your server. Put it behind
  a login (for example Caddy `basic_auth`) or a firewall if it is not meant to
  be public.
- AGPLv3 section 13: people who use the service over the network must be able
  to get its source. Keep the repository public and link it from the app.
