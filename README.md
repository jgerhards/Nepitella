# Nepitella

Nepitella is a self-hosted household cookbook built with Django and PostgreSQL. Maintainers write recipes using templates, scale ingredients and guide cooks through timed steps. Visitors can search and read published recipes.

This project was implemented with a coding agent. It is experimental and comes **without guarantees** of correctness, security or data recovery. Check quantities and timers yourself, keep independent backups and use a private network.

## Getting started

Already have an installation? Open its configured HTTPS address. The steps below are for a **fresh installation only** on a Linux host with port 443 free. Run them in order in one Bash session. They use loopback so only the host can connect directly.

### 1. Install Docker and get the project

On Ubuntu, install Git, OpenSSL and curl with `sudo apt update && sudo apt install -y git openssl curl`. Follow [Docker’s Ubuntu installation guide](https://docs.docker.com/engine/install/ubuntu/) under **Install using the apt repository**, including the Compose plugin. For other distributions use the [Docker Engine guide](https://docs.docker.com/engine/install/). Use an account authorized to run Docker. See [Docker’s Linux permissions guide](https://docs.docker.com/engine/install/linux-postinstall/) before granting anyone Docker access.

```bash
docker version
docker compose version
docker run --rm hello-world
git clone https://github.com/jgerhards/Nepitella.git
cd Nepitella
```

Check that Docker reports a server version and the test container prints a greeting. If Git asks for authentication, use a GitHub account with repository access.

### 2. Create secrets and storage

Stop if either volume already exists or any command fails. Never regenerate credentials for existing data. The database and media volumes persist across container rebuilds.

```bash
(
  set -eu
  umask 077
  for volume in nepitella_database nepitella_media; do
    if docker volume inspect "$volume" >/dev/null 2>&1; then
      echo "Existing volume $volume. Stop and check your installation." >&2
      exit 1
    fi
  done
  mkdir cert
  set -C
  {
    echo COOKBOOK_HOST=127.0.0.1
    echo "SECRET_KEY=$(openssl rand -hex 48)"
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
    echo "APP_PASSWORD=$(openssl rand -hex 32)"
  } > .env
  openssl rand -hex 32 > backup.key
  openssl req -x509 -newkey rsa:3072 -nodes -days 365 \
    -subj /CN=localhost -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
    -keyout cert/server.key -out cert/server.crt
  chmod 755 cert
  chmod 644 cert/server.crt
  docker volume create nepitella_database
  docker volume create nepitella_media
)
```

Keep `.env`, `backup.key` and `cert/server.key` private. Save secure copies off the host. The authenticator secrets depend on the original `SECRET_KEY`.

### 3. Start PostgreSQL and initialize the application

The one-off migration uses the database owner. The normal web service runs with limited database permissions. The key is copied into the media volume as the web user.

```bash
docker compose build web
docker compose up -d --wait db
(
  set -eu
  source .env
  export APP_PASSWORD="$POSTGRES_PASSWORD"
  docker compose run --rm -T --no-deps -e DB_USER=postgres -e APP_PASSWORD web python -m django migrate
)
bash provision.sh
docker compose run --rm -T --no-deps web sh -c 'umask 077; cat > /data/server.key' < cert/server.key
docker compose up -d --wait web
docker compose ps
curl --fail --cacert cert/server.crt https://127.0.0.1/login/ -o /dev/null
```

Both services should be healthy and curl should finish without errors. If startup fails, check `docker compose logs --tail 50 web db` and confirm port 443 is available. Redact secrets before sharing logs.

### 4. Sign in and create a recipe

```bash
bash connect.sh
openssl x509 -in cert/server.crt -noout -fingerprint -sha256
```

Follow the prompts to create the first administrator. Open [Nepitella locally](https://127.0.0.1/) and compare the browser certificate fingerprint with the one printed above before entering credentials. For a remote machine, run `ssh -N -L 8443:127.0.0.1:443 user@host` on your computer, replacing `user@host` with your SSH login. Keep that session open and use [the forwarded address](https://127.0.0.1:8443/).

Enter your username and password, scan the first-login QR code with an authenticator app and submit your credentials with the current code. Choose **Templates → Create**, add one Ingredients field and one Instructions field with cooking order 1, and save. Choose **Recipes → Create** to use it.

Run `bash backup.sh` to make your first local backup. Fresh installations have no automatic schedule. Configure a scheduled job separately and test a restore before relying on it.

## Finding content

In the main category tree, open a recipe’s context menu and hover over **Lists** or tap it. Select a list to add or remove the recipe. Checkmarks show membership. Use the left arrow or Escape to return. Trees inside personal lists remain read-only.

Open a published recipe and select **☆ Favorite** to save it. Use the adjacent arrow to toggle membership in your other lists. Select the same option again to remove it. Both lists are private to your account. The home page shows Favorites, your featured list and a **My lists** menu. In the header, **Lists → View** opens all your lists with search and sorting.

Use **Lists → Add new** to create a private list, then use the arrow beside Favorite in a recipe to add or remove it. Names must be unique within your account regardless of capitalization or extra spaces. **Lists → Manage** lets you rename, copy or delete custom lists. Favorites is permanent. Every account starts with **To try**, which you can rename or delete. Each list has a read-only category tree showing just its recipes and their folders. A copy starts with the recipes you can currently see and has independent membership. Deleting a list leaves the recipes intact.

Publishing opens the recipe for reading if it is visible under your current preferences. **More** contains Export and, for maintainers, Edit, Copy and History. The gear opens Preferences, password changes, active sessions, recovery codes and Sign out.

Bookmark a screen such as `/preferences/`, `/management/accounts/` or `/recipes/12/` to open it again. Reload restores the current screen. Search filters, portions and cooking position stay in the tab’s history entry and are omitted from copied links. Save edits before refreshing. Access still depends on the signed-in account.
Use **Sort by** in any search to order each result group by name, date added or last edit, in either direction. Unknown dates appear last. The category tree sits at the left edge on the landing page and recipe list. On small screens, tap Categories above the list to expand it.

Submit a search in the header to search accessible recipes, drafts and current templates. Open Advanced search to filter by type, title and description. For recipes and drafts, use tags, category and dates. For templates, filter by field name or description. Visitors can search published recipes available to them.

Recipes and Templates each offer View all, Search and Create new for maintainers. Drafts offers View all and Search. Use Only my drafts to narrow the results. In Preferences, choose Botanical, Alpine Blue or Cornflower under Color scheme. Appearance independently selects Light, Dark or Automatic. Automatic follows the system as it changes. Both choices apply immediately in this browser, including on the sign-in page. New browsers start with Botanical and Automatic.

### Search and visibility

Type in a section menu and press Enter to search that section. View all also offers creation for recipes and templates to maintainers.

In Preferences, maintainers can hide their own private recipes and drafts. Authorized reviewers can independently show other users’ hidden recipes. Showing other users’ hidden recipes requires confirmation. Each change applies immediately until unchecked or signed out. Before lending the screen, close other tabs with previously opened recipes. Anyone using the signed-in account can change these settings.

## Writing
Use the ingredient rows to enter names, quantities, units, optional aliases and rounding. Omit an amount to use step totals. One step per line. Type flour (250 g) or flour **(250 g)**. Use the same unit throughout. Unqualified mentions add nothing. The parser recognizes dictionary names and aliases before decimal amounts. Unknown ingredients fall back to one-word matching. Press Enter to add a bullet or numbered step. Use an Images field to paste or select photos. Quantities are based on the default portion count. Check totals before cooking.

Ctrl+S saves a draft. Publish updates the shared version. Open Management → Accounts to create users or Templates to copy a template prompt. Export results downloads JSON for the current search. This omits photo bytes, revisions and accounts.

## Recipe authoring
Use exactly one Ingredients field and at least one Instructions field per template. Give each Instructions section a unique positive cooking order. Guided cooking follows that order. Ordinary numbered lists stay in the document and do not affect quantities. Older numbered sections are interpreted as instructions when no explicit Instructions fields exist.

Paste multiple lines into an ingredient name box, for example “250 g flour”, “2 eggs” or “Milk (100 ml)”. Check unusual units and fractions manually. Paste preparation steps into Instructions to highlight allocations like flour (250 g).

Use Insert timer or type 10 min and accept with Enter. Escape or further typing leaves plain text. Only explicit markers like [timer:10 min] create timer buttons, so edit old plain-text durations to enable them.

In Templates, select Show prompt at the bottom of the editor. The dialog shows the saved prompt or generates one from the current fields. Save creates a template version including pending field edits. Exit asks whether to save changed text. Choose No to discard the prompt edits. Clear the text and save to resume automatic generation. Copy transcription prompt in the recipe editor uses the selected template version.

## Editing shortcuts
Ctrl+Z undoes changes across the recipe. Ctrl+Y or Ctrl+Shift+Z redoes them. The toolbar also works on touch devices. The most recent 500 operations are held in memory during the editing session, including through draft saves.

When a parenthesized amount is complete, press Enter to apply bold formatting. Press Escape or continue typing to dismiss the suggestion. Use a second Enter for a new bullet or step.

Use the compact toolbar or Ctrl+B, Ctrl+I, Ctrl+U and Ctrl+Shift+X for bold, italic, underline and strikethrough. The editor stores these as `**bold**`, `__italic__`, `++underline++` and `~~strikethrough~~`. Single asterisks stay literal. Hover over the small i beside a section heading or focus it with the keyboard to read its type and description.

Amounts recognized in Instructions fields create ingredient rows automatically. They follow the sum of step allocations until the quantity is edited manually.

## Timers
In an Instructions step type 8:30min (eight minutes and thirty seconds) or 1:30h (one hour and thirty minutes). Enter accepts the suggestion, Escape or more typing dismisses it. Alternatively, select text and choose Insert timer. The second component must have two digits between 00 and 59.

Click a timer in cooking mode to start it. Preferences sets your default adjustment and expiry behavior. The start dialog remembers separate overrides per timer within each step. Blank adjustment uses your default. Timers continue below zero until stopped unless you choose Remove at zero. Changing preferences affects future starts only.

New timers are saved to your account. Reopen or refresh to see elapsed time, including on another device. A closed tab cannot sound an alarm. Old browser-only timers are not imported.

## Navigation, cooking and amounts
Use the browser history buttons to move between pages. Search filters, portions and the current cooking frame are restored during navigation. Guided cooking shows overlapping pairs of plain sentences. A lone sentence or a step with formatting, a link, a photo or a timer stays on its own.

Hover over Management or use the arrow beside it for shortcuts. Click Management for the full page. Dictionaries opens to the right if space permits and switches to the left near the edge. On phones tap the arrow, then Dictionaries. Tap Back to return or tap outside to close. Account managers can open Amount dictionary to add or remove units. Common German and English units are prefilled. Literal terms match regardless of case, including Eier ( 3 Stück). Regex entries match whole units and support alternatives and optional letters, for example scoops?|spoons?. Existing free-form short units remain supported.

Preferences accepts Ctrl+S or Cmd+S to save without leaving. When navigating away with unsaved timer changes, choose Save to continue after saving, Leave anyway to discard them, or Cancel to stay. Interface language still saves immediately.

## Management
Management appears before Recipes for maintainers with management or language permissions. Visitors do not see it.

Use Management → Languages to register recipe languages by name and two-letter code. The Manage languages permission can be assigned to maintainers under Accounts. Language changes in Preferences apply immediately. Added languages fall back to English interface labels until a catalog is installed.

Create a template under Templates before writing a new recipe. Deleting a template retires it for new recipes and preserves existing versions. Delete a draft from its card in Drafts after confirming the title. Published recipes stay available.

## Dictionaries

Sort Ingredients and Amounts independently by name in either direction or by newest or oldest addition. Each browser remembers the choices. Editing a term keeps its position in creation order.

For an amount such as **cup**, enter **cups** in the optional plural field. Leave it empty for **g**. Both forms match when pasting or writing recipes. Scaling uses the rounded quantity for each step and the combined quantity for the ingredient list. Two steps with 1 cup each give 2 cups in total. Fractions up to 1 use the singular. Regex entries only recognize text.

The translation checkbox marks terms for a future service. It has no effect on the displayed language yet.

### Ingredient dictionary
Managers can use Management → Dictionaries → Ingredients or Amounts. Enter a literal ingredient name, up to 20 comma-separated aliases, a default unit and rounding behavior. Names and aliases must be unique regardless of case. Type into an ingredient row for suggestions, or type two letters in Instructions and click a suggestion or press Tab. Manual units and rounding take priority. Use the browser Back and Forward controls to navigate.

## Resources and language

The web container has two synchronous workers and a 768 MiB memory limit with one CPU. Each image upload is limited to 20 megapixels. Decoding at four bytes per pixel takes about 76 MiB before resizing buffers. PostgreSQL gets 512 MiB and 0.75 CPU with 64 MiB shared buffers and 30 connections for the small household workload, migrations and backups. These are starting limits. Recheck peak use after adding new processing jobs.

Choose English or German under Preferences. The interface language belongs to the account. Recipe text and authored template names retain their own language. Manual translations are a text field. Each template needs exactly one Ingredients field. Its label and position are editable. Stacked mode follows the template order and split mode places the ingredient list on the left.

## Operations
Run commands in the Nepitella checkout. Use docker compose ps, docker compose logs --tail 50 web and docker compose up -d --build web. The certificate expires after one year. Replace cert/server.crt and cert/server.key, copy the key into the media volume at /data/server.key owned by UID 10001 with mode 600, and restart web.

Under **Management → Backups**, staff superusers choose the daily UTC hour (default 03, fixed minute 12). Install one host cron entry using `12 * * * * /absolute/path/to/backup.sh --scheduled` in place of any previous daily job. Verify a fresh archive after the selected time. A manual run without the flag still runs immediately. The schedule survives demo resets. Backups are local and retained until a confirmed demo reset. Store backup.key and .env separately and securely off-host along with copies of backups. SECRET_KEY is needed to decrypt authenticator seeds. To extract into an empty restricted directory, use openssl enc -d -aes-256-cbc -pbkdf2 -iter 300000 -pass file:backup.key -in ARCHIVE | tar -xf - -C DIRECTORY. Restore db.dump with pg_restore into an empty database as postgres, run bash provision.sh for grants, restore media.tar under /data and verify before switching. Never overwrite live volumes during a restore drill.

See [DESIGN.md](DESIGN.md) for boundaries and limitations.

## Demo controls
Rebuild when switching profiles. The default stable build omits both reset modules. Reset all is disabled unless NEPITELLA_DEMO_RESET=1 is explicitly configured. It appears on Management for the original verified superuser (ID 1). Two warnings and an exact lowercase reset confirmation are required. It clears local timestamped backup archives, cookbook data, uploads, dictionaries, custom languages, personal settings and other accounts. The original login and authenticator, built-in English and German, deployment configuration, TLS keys and external backups survive. Use only in an idle demo with no concurrent editors. Off-host copies and data on other devices are outside the reset. The scheduled job continues to create fresh backups.

For the demo, configure COMPOSE_PROFILES=demo together with NEPITELLA_DEMO_RESET=1 in .env and run docker compose up -d --build backup-reset web. The backups directory must exist and be owned by UID 1000. The helper has no network access. If the backup lock is held or the helper is unavailable, the reset stops before modifying data. Disable both settings outside the demo and stop the helper.

## Checks
See [AGENTS.md](AGENTS.md) for required tests and the issue workflow. [TODO.md](TODO.md) lists outstanding work. GitHub Actions runs on PRs, weekly and on demand. The workflow checks corresponding test-file changes, lints, dependency advisories, deployment settings, database migrations, Django tests, calculations and DOM interactions. Review test quality in each PR. Configure repository rules on main to require all three jobs if server-side merge enforcement is desired.

### Private network access

The fresh install above binds to loopback only. Before upgrading a host configured for LAN access, set COOKBOOK_HOST to the machine’s private IPv4 address and COOKBOOK_CIDR to its exact local subnet in the untracked .env. Issue a certificate covering that address and localhost. A LAN configuration without a matching private subnet will fail to start. Never publish real network details in GitHub.

Keep port forwarding, public tunnels and reverse proxies off. The server checks the direct peer before HTTPS. A relay on the allowed network can hide the original source. Maintain separate network firewall rules and use only trusted devices.


## Organizing recipes

Open the logo to browse folders. Expand a category and double-click a recipe, tap it on a touchscreen or use Enter. Each recipe can appear in several folders. Select its categories below the title and optional description. Leave all unchecked for Uncategorized. Descriptions appear in result previews. Templates have their own optional description in the template editor.

Enter tags separated by commas. Use the arrow keys and Enter to accept a suggestion or Escape to dismiss it. Management → Dictionaries → Tags previews the affected recipes and drafts before a rename, merge or removal. Rename to another existing tag to merge.

In Management → Categories, select a parent to create a subcategory. Select recipes within a folder using checkboxes, Ctrl/Command or Shift. Drop recipes on another folder and choose **Move** to replace only the starting placement or **Add to category** to keep both. Uncategorized is automatic, so only Add is offered there. The toolbar also adds placements directly. Deleting a folder includes its descendants. Decide separately for each recipe whether to remove its placement or delete it everywhere. Apply to all remaining repeats the current choice. Cancel discards the entire batch. Recipes without other placements appear in the permanent Uncategorized folder. Working drafts must be resolved before deleting a recipe permanently.

Drag a category heading onto another folder in Management → Categories to move its entire branch. Drop it on **Move to top level** to make it a root category. **Rename or move** also lets you choose a parent with a keyboard or touchscreen. Recipes retain their placements outside that branch.

In either folder tree, right-click a recipe, long-press it or focus it and press Shift+F10. Visitors can open it, maintainers can also edit it, and managers can rename or delete it. Renaming changes the title everywhere. Delete opens the usual placement and permanent deletion choices.

Managers can also right-click, long-press or press Shift+F10 on a category heading in either tree. Choose **Add subcategory**, **Rename**, **Move** or **Delete**. Uncategorized is permanent. Maintainers can choose **New recipe** from the menu on any category to preselect that folder. Starting from Uncategorized leaves all categories unchecked. Right-click or long-press opens the compact menu beside the item. Use arrow keys to navigate, then Enter to select or Escape to dismiss.

## Copying and naming recipes

Maintainers can choose **Copy recipe** from the recipe's tree menu or **More → Copy** while viewing a recipe. The new editor starts with an empty title and the same fields, categories, template, photos and privacy setting. Give the copy a new title and save it independently. Opening the copy alone creates no database entry.

Published titles must be unique across the cookbook, including private recipes. Case differences and extra whitespace do not distinguish titles. Drafts may be untitled or reuse a name until publication. Search cards show the last edit in your local time when available. Older entries without revision history retain their creation date.

Before upgrading to migration 0008, resolve any conflicting published titles using the current editor. The migration stops on duplicates and leaves the names unchanged.

Maintainers can open History while viewing or editing a saved recipe. Select an earlier version to preview it, then choose Use in editor to load its fields or Close to leave edits unchanged. Working copies include their published parent's history. In guided cooking, use Exit cooking view to return to the full recipe. Click Management directly for its overview or tap the overview entry on touchscreens.


## Cookbook home

Click the sprig for your lists, the three latest recipes and update notes. Choose a featured list in Preferences. It defaults to To try and follows renames. Deleting a featured list falls back to To try if available, otherwise the dashboard links to Preferences. Set an optional display name in Preferences for the greeting and recipe bylines. Leave it empty to omit your name. Guided cooking remembers the latest step and portions for your account in this browser. Return home to resume. Finishing, exiting cooking or changing the recipe ends that shortcut.

Folders and recipes are sorted alphabetically, with recipes above subfolders. Hover over a recipe to preview its description. Managers can add a top-level category from the folder menu. In category management, press Delete after selecting recipes to open the confirmation flow.

## Account security

Open the settings gear and choose **Change password**. Enter your current password and confirm the new one. With two-factor authentication, use a fresh authenticator code and at least 8 characters. Otherwise use at least 15 characters, including for temporary passwords. Up to 256 characters are allowed, including spaces. Common passwords are rejected. Existing passwords remain valid.

Every account needs an authenticator app. At first sign-in choose your app, scan the QR code or enter its key and confirm within five minutes. New temporary passwords expire in 24 hours and must be changed during setup. Managers can reissue them under Accounts before enrollment. Existing passwords are preserved.

Store the eight recovery codes offline. Existing users should select **Settings → Replace recovery codes** now. If you lose your phone, select **Lost your device?** at login, enter your password and a recovery code, then enroll a replacement. Completing recovery invalidates all old codes, the previous authenticator and other sessions. Without a code and password, self-service recovery is unavailable.

**Settings → Active sessions** lets you sign out another session. Sessions expire after an hour without server requests or twelve hours total. Administrative changes and remote sign-out require verification within five minutes.

Password checks run locally. For additional known-compromised passwords, mount a restricted read-only index and set BREACHED_PASSWORD_FILE in the web container to its path. Supply a curated list of SHA-256 digests of UTF-8 passwords, one hexadecimal digest per line. Restart to refresh it. Size the list for available memory. No password is sent to external services.

## Application security

After database migrations, run `bash provision.sh` before starting the web service. Run it again when switching deployment profiles. The script applies runtime-grants.sql to the dedicated application database and verifies critical permissions before committing. Keep database administration credentials outside the web container.

Use the bundled same-origin scripts and stylesheet. Serve the assets path through the application with its original content types. The browser policy disallows inline scripts, HTML event handlers, inline styles and third-party scripts.

Uploads accept one static JPEG, PNG or WebP up to 8 MB and 20 megapixels per request. Images are orientation-corrected and re-encoded as JPEG at up to 1800 pixels. Limits include 30 image submissions per minute per user, 100 sections, 500 ingredients, 100 distinct inline photos, 300 title characters and 500,000 characters per submitted field. History requests are limited to 500 versions and approximately 8 MB of serialized documents.

## Future deployment kit

Use [the deployment guide](deploy/README.md) for a separate installation. The existing private quick start above remains unchanged. From the repository root, `python3 -m deploy.setup --help` describes the offline wizard. The wizard generates files only and defaults to private stable access. It cannot start a server or change routing.
