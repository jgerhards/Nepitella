# Future installation guide

This kit is for a new Linux host. Generating files is safe offline. Initialization, proxy startup, DNS, firewall changes, cutover and data transfers are separate operator decisions. Never run the initialization steps on the private demo machine. Never store generated bundles or real host details in Git.

## 1. Prepare reviewed images

Use Python 3.11+, Bash and current Docker Engine with Compose v2 or newer. Use a dedicated Docker engine with no existing projects or volumes named nepitella-stable, nepitella-development or nepitella-edge. Docker project names are fixed. Changing the directory alone does not isolate a second installation. Check available disk, RAM, CPU, trusted DNS, clock synchronization and recovery access. Reserve host overhead above container limits and space for media and backups.

Build profile0 from a reviewed stable release on main. If needed, build profile1 from a reviewed develop commit. Use the Dockerfile target names exactly. Publish through your approved registry process and record the full immutable repository@sha256 digest for each image. Use verified PostgreSQL 17 Alpine and official Caddy 2.10+ images with immutable digests as well. A digest pins content but does not prove its origin. Never use checks as a release image.

## 2. Generate configuration only

Run from the checkout with a new output directory outside Git. Keep the enclosing directory private. The wizard prompts for exact DNS names, image references, initial usernames and starting languages. It never prompts for account passwords. It writes only after the final confirmation.

```bash
python3 -m deploy.setup --output "$HOME/cookbook-plan"
# Alternative for a new plan with testing included
python3 -m deploy.setup --output "$HOME/cookbook-pair" --with-development --demo
```

By default only stable is prepared. Private ingress binds HTTPS to loopback and uses Caddy's internal CA. Configure local DNS and trust the CA on authorized clients only. For a future public deployment, explicitly add --public-https during generation. The public edge publishes only HTTPS on TCP 443 and requires direct DNS and reachability for automatic TLS-ALPN certificate issuance and renewal. No HTTP listener is published. A public pair requires an allowed tester CIDR for development. It uses the direct peer, so do not place a CDN or another forwarding proxy in front of this template. Verify access from allowed and denied clients, including IPv6. Unknown hosts must fail.

Each project's secrets directory is owner-only. Individual read-only files are mounted into non-root containers. Preserve the parent permissions, never copy loose files into public folders and protect the bundle as a secret. Store independent encrypted recovery copies of the keys and configuration. Do not regenerate keys for an existing database. The Django key is needed for authenticator access. The generator refuses to replace existing directories.

Review the redacted summary and validate each generated compose.yaml with `docker compose --profile maintenance config --quiet` inside its directory. Check the edge Caddyfile with the approved Caddy binary using `caddy adapt --config Caddyfile --adapter caddyfile --validate` before launch. The edge uses automatic certificate management, a request body limit, header and body timeouts, and separate Unix sockets. Configure host connection limits before public use. If the host already has ingress, adapt its configuration to the same socket, host and trusted peer contract instead of starting another listener.

## 3. Initialize only after approval on the future host

1. Confirm this is an empty deployment or a known interrupted initialization. Verify the environment name, image digests, volumes and secrets. For development the dedicated backups directory must be owned by UID 1000 and remain private so the helper can lock it. Use a dedicated operator with that UID for demo backups.
2. In stable, run `bash initialize.sh` interactively. It validates configuration, starts that database, runs migrations in a temporary maintenance container, provisions the runtime grants, prompts for the initial administrator password, starts the private web service and checks its socket. It does not start ingress. An existing active administrator is preserved. If a step fails, inspect the cause and retry with the same bundle. Never delete volumes to fix initialization.
3. Repeat in development only if requested. That profile alone includes the isolated backup reset helper, demo banner and reset tools. Verify unique secrets and volumes, then verify web and database health independently. Do not copy real data into development.
4. Only after network approval, start the reviewed edge project from edge with `docker compose up -d`. Verify certificate renewal, host rejection, direct-backend denial, demo restrictions, cookie separation, TOTP enrollment and recovery codes. Test individual item deletion on disposable records. Do not trigger a reset on a live installation.
5. Configure the hourly job from the main README independently in each directory. It is not installed automatically. Verify encrypted off-host backups and a full isolated restore before admitting real data.

To add development later, generate a fresh pair in a different directory using the existing stable hostname and approved stable image. Keep the original stable directory and all its credentials untouched. Use only the new development directory and the reviewed replacement edge configuration. The edge references the existing stable socket volume by name. Retire the unused generated stable secrets securely.

## 4. Upgrades and rollback

Record the current digest, database version and configuration before each change. Take a verified backup and test migrations on isolated data. Update the application digest consistently for web, migrate and the optional helper in the selected project. Stop writes in that environment, run initialization again and check health before resuming. Keep the other environment unchanged. Revert to the previous digest only for compatible schemas. Otherwise restore into separate storage or apply a reviewed forward fix. Keep DNS and the previous installation available for recovery until cutover is accepted. Never leave two writable copies active.
