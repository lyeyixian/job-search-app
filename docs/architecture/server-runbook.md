# Server runbook

The commands that put the app on the home server and keep it current. The design is in
[Deployment](deployment.md). This page has no host name, user name or tailnet name, because the
repo is public. Replace each `<value>` with your own.

## Before you start

The server has Docker with the Compose plugin, git, and Tailscale. Your user is in the `docker`
group. Port 3000 on `127.0.0.1` is free, or you set `WEB_PORT` to a free port.

Both images are public on `ghcr.io`, so the server does not log in to the registry.

## Folder layout on the server

```
~/srv/job-search-app/
  compose.yaml      a copy of the file in this repo
  .env              VAULT_DIR, POSTGRES_PASSWORD, and WEB_PORT if not 3000
  deploy-key/       the SSH key pair that reads the vault repo
  anthropic-api-key the Anthropic API key of the worker
  vault/            the vault clone
```

Only `compose.yaml` comes from this repo. There is no checkout of the app on the server.

## First install

1. Make the folder and the key.

   ```sh
   mkdir -p ~/srv/job-search-app/deploy-key
   cd ~/srv/job-search-app
   chmod 700 deploy-key
   ssh-keygen -t ed25519 -N "" -C "job-search-app vault deploy key" -f deploy-key/id_ed25519
   ssh-keyscan github.com > deploy-key/known_hosts
   cat deploy-key/id_ed25519.pub
   ```

   The API container reads this folder. It trusts only the hosts in `known_hosts`.

2. Add the public key to the vault repo on GitHub, in Settings, Deploy keys. Do not select
   "Allow write access".

3. Clone the vault with the key. Make the clone use the key for each later pull.

   ```sh
   key="$PWD/deploy-key/id_ed25519"
   GIT_SSH_COMMAND="ssh -i $key -o IdentitiesOnly=yes" \
     git clone git@github.com:<owner>/<vault-repo>.git vault
   git -C vault config core.sshCommand "ssh -i $key -o IdentitiesOnly=yes"
   ```

4. Get the Compose file, set the vault folder and set the database password.

   ```sh
   curl -fsSL https://raw.githubusercontent.com/lyeyixian/job-search-app/main/compose.yaml -o compose.yaml
   printf 'VAULT_DIR=./vault\n' > .env
   printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" >> .env
   ```

   Use only letters and digits in the password. The password is part of `DATABASE_URL`. Set it
   before the first start, because Postgres reads it only when it creates the database.

5. Save the Anthropic API key of the worker. Create the key in the Claude Console, and paste it
   when `read` waits.

   ```sh
   (umask 077; read -rs key && printf '%s\n' "$key" > anthropic-api-key)
   sudo chown 1000:1000 anthropic-api-key
   ```

6. Start the app.

   ```sh
   docker compose pull
   docker compose up -d
   ```

7. Give the app an HTTPS address on the tailnet. This example uses a Tailscale Service.

   1. In the Tailscale admin console, in Services, create a service named `<name>` on `tcp:443`.
   2. In the access controls, let the tag of the server host `svc:<name>`, and let your devices
      reach it.
   3. On the server, add the Serve entry.

      ```sh
      tailscale serve --bg --service=svc:<name> --https=443 http://127.0.0.1:3000
      ```

   4. In the admin console, open the service and approve the server as its host.

   The Serve entry is in the state of Tailscale on the server, not in a file. A rebuilt server
   needs sub-steps 3 and 4 again.

8. Do the checks in [Check the app](#check-the-app).

## Update the app

Do this after a pull request merges and the release workflow has pushed the images.

```sh
cd ~/srv/job-search-app
docker compose pull
docker compose up -d
```

If the pull request changed `compose.yaml`, get the new file first with the `curl` command from
step 4 of the first install. If `.env` has no `POSTGRES_PASSWORD`, add it with the `printf`
command from step 4 before you start the app.

If the folder has no `anthropic-api-key`, the worker does not start, and `docker compose up -d`
stops with an error about the secret. Do step 5 of the first install, then start the app again.

Old images stay on the disk. Remove them when you want the space back.

```sh
docker image prune
```

## Update the vault

Select **Refresh** at the top of a page. The API runs `git pull` in the vault clone, reads each
note again and shows the new time. The API also pulls when it starts.

The pull only moves forward. Do not commit in the clone on the server.

If Refresh shows "The app could not get the newest vault", read the reason in the log.

```sh
cd ~/srv/job-search-app
docker compose logs api | grep "vault pull failed" | tail -n 3
```

### An install from before Refresh

An install that is older than Refresh has no `known_hosts` file, and its Compose file does not
mount the key. Do this one time.

```sh
cd ~/srv/job-search-app
ssh-keyscan github.com > deploy-key/known_hosts
curl -fsSL https://raw.githubusercontent.com/lyeyixian/job-search-app/main/compose.yaml -o compose.yaml
docker compose pull
docker compose up -d
id -u        # 1000
```

If `id -u` does not show 1000, the API container cannot read the key or write the clone. Give
both folders to the user 1000: `sudo chown -R 1000:1000 deploy-key vault`.

## Check the app

```sh
cd ~/srv/job-search-app
docker compose ps                                              # db, api, worker and web are Up, db and api are healthy
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/   # 200
docker compose logs --tail 20 api                              # "vault index built" with "pulled":true and a note count
docker compose logs --tail 5 worker                            # "worker ready"
tailscale serve status                                         # the entry that proxies to 127.0.0.1:3000
```

Then open the tailnet address in a browser on one of your devices. Select **Refresh** and make
sure that the time at the top of the page changes.

Make sure that other devices cannot open the app.

1. On a device that is not in the tailnet, open the tailnet address. The page does not open.
2. On a second machine of your home network, open `http://<address of the server>:3000`. The page
   does not open, because Web listens only on `127.0.0.1` of the server.

## Connect Claude Code on the Mac

The MCP server is at `/api/mcp` of the tailnet address. Run this one time on the Mac, which must
be on the tailnet.

```sh
claude mcp add --transport http job-search https://<tailnet address>/api/mcp
claude mcp list                                                # job-search: ... - Connected
```

In Claude Code, ask for a change such as "mark the Example Co platform role as applied". Claude
calls `find_applications` and then `set_application_status`. The board shows the new status.

## If something is wrong

| You see | Do this |
|---|---|
| `api` is not healthy | Read `docker compose logs api`. Make sure that `.env` has `VAULT_DIR=./vault` and that `vault/` holds the clone. |
| The pages show made-up notes | `VAULT_DIR` is not set, so Compose looked for `fixtures/vault/`. Write `.env` again and run `docker compose up -d`. |
| `git pull` on the server asks for a password or fails with "Permission denied" | The clone does not use the deploy key, or the key is not on the vault repo. Do step 3 of the first install again. |
| Refresh shows "The app could not get the newest vault" | Read the reason with the command in [Update the vault](#update-the-vault). "Host key verification failed": make `deploy-key/known_hosts` again with `ssh-keyscan`. "Permission denied": the user 1000 does not own `deploy-key/` or `vault/`, or the key is not on the vault repo. "Not possible to fast-forward": the clone has a commit that the vault repo does not have. Remove that commit. |
| `worker` restarts again and again | Read `docker compose logs worker`. "ENOENT" or "EACCES" on `/run/secrets/anthropic_api_key`: do step 5 of the first install again. |
| A scan shows `Failed` with "The scan could not finish" | Read `docker compose logs worker` for the job. A key that is not valid or has no credit shows there. |
| The tailnet address does not open | Run `tailscale serve status`. If the entry is there, approve the host for the service in the admin console. |
| The app must go back one version | In `compose.yaml` on the server, change `latest` to the commit tag of the last good image for each service. Then run `docker compose up -d`. |

## Stop or remove the app

```sh
cd ~/srv/job-search-app
docker compose down                                            # stops both containers
tailscale serve clear svc:<name>                               # removes the tailnet address
```

`docker compose down` does not delete the vault clone or the key.
