# Design and maintenance
Django, PostgreSQL and a browser client. Docker publishes HTTPS on the configured private address port 443. Network reachability depends on existing LAN and VPN routing. See TODO.md. Gunicorn has two synchronous workers with 30-second silence timeout. Docker restarts stopped processes unless deliberately stopped. Health checks report failures.

book/views.py authenticates passwords and checks encrypted TOTP seeds for staff with a replay counter. User.is_staff represents maintainers. Preferences controls manager and hidden-content grants. accessible() scopes reads. The server strips editorial notes for visitors. Test changes with book/tests.py against a disposable PostgreSQL test database. Use an isolated privileged migration/test connection with DB_USER=postgres and APP_PASSWORD set to the database owner's password. The running web process uses nepitella_app. Run python -m django migrate through that privileged maintenance connection and bash provision.sh after schema changes.

Recipe.data contains editable fields. Working copies point to a published parent and record the parent's version. The save endpoint locks rows, detects stale versions and records compressed reverse JSON patches on updates. History tracks document data only. Media files are re-encoded and served through authorized endpoints. Format versions remain linked by ID. Superseded versions are filtered for new recipes.

client.js calculates totals in the browser. Run node check.js for allocation examples. Scaling currently uses decimal JavaScript arithmetic and one-word matching. Follow-up work should introduce stable allocation IDs, rational quantities and server-side validation. The editor reads legacy ingredient lines and writes structured JSON rows. Groups and variations are deferred. Template fields drive the editor and reading order. Translation processing and full portable archives are pending. No AI providers or credentials.

The repository excludes all runtime configuration, keys, uploads and backups. Never commit live data.

Timer writes lock the user's Preferences row. The overrides JSON retains legacy recipe-step offset keys and reserves _timers for expiry preferences, per-slot choices and active runs. The server records start time in Unix milliseconds, adjusted duration and expiry behavior. Loads filter expired remove-at-zero runs, and the next timer write prunes them. No background worker is required. Step and timer positions identify overrides, so reordering can change which override applies.

Django serves the authenticated app shell only on allowlisted screen paths. Keep PAGE_PATH in book/views.py aligned with client.js routeFor and screenPath. Navigation updates the URL with the History API. On startup, load the current user’s authorized data before resolving the URL. Restore filters and cooking position only from a matching history entry for the same account. Missing or unavailable content falls back to Recipes. History entries contain route names, arguments and view options. Keep editable documents and passwords out of history. Confirmations use modal dialogs and respect the current theme. Tab-close warnings remain browser-controlled.

Migration 0004 seeds the shared unit dictionary. Only managers may write entries. The server limits regex syntax to letters, spaces, hyphens, alternatives and up to six optional letters. Never accept arbitrary browser regex from stored form input. Cooking frames retain original step indices for timer settings.

## Demo isolation and reset
The browser never decides authorization. Management writes require authenticated staff with verified second factor and manager privileges. IngredientLabel enforces a unique casefolded namespace for literal names and aliases inside the same transaction. Recipe rows store labels, units and rounding so dictionary removal does not erase their meaning. Escape all labels before HTML or pattern construction.

Reset checks an explicit demo flag, initial superuser ID, verified session, two successive session challenges (two minutes each) and exact confirmation. Challenges are consumed on use. Related drafts are detached inside the transaction before deletion. Upload cleanup runs after commit only for JPEG files in photos and inline. File cleanup failures are logged separately and do not roll back database changes. The TLS key lives outside those folders.

## CI and deployment
Use the private VPN and HTTPS. Never publish this demo directly to the Internet. The container runs unprivileged with a read-only root, no capabilities, and a temporary writable cache. Keep HSTS_SECONDS at zero for the self-signed IP demo. CI checks the trusted-host profile with HSTS enabled. Use a trusted certificate and review HSTS before production. Pull requests cannot use deployment secrets. The PR test-file check is a minimum safeguard. Reviewers must check coverage and test assertions.

The Python audit excludes CVE-2026-137940 for pinned Pillow 13.0.0 only. The affected ImageMath arithmetic is unused. Uploads are restricted to JPEG, PNG and WebP. Remove the exception on the next Pillow update and reassess before changing upload formats or adding ImageMath. No other advisories are excluded.

## Local demo backup cleanup
The demo-only backup-reset service owns the only archive mount. It runs without a network or encryption key and accepts no filenames. The web service connects via a private Unix socket after verifying all reset confirmations. The helper takes backup.sh's exclusive lock, snapshots regular UTC timestamp archives and waits for a commit signal. No signal means no deletion. Django sends the signal after the transaction commits. The lock prevents a pre-reset backup from being written during cleanup. Unrelated files, symlinks, backup.key, the lock and the cron schedule survive. An I/O error after commit cannot roll back the database. The UI warns when cleanup cannot be verified. Test only with disposable archives.

Header search uses the account-scoped load endpoint. The same server-side visibility filters apply to menu searches, direct recipe access and photos. Review requires permission on every request. Both visibility flags last for the signed-in session and clear on logout. Staff see current templates and accessible drafts. Recipe and template filters use separate fields and browser history retains search state. The shared base template applies the browser’s scheme and appearance before rendering content. The existing theme key preserves manual light and dark choices. Missing or unknown appearance values follow the system, and the separate scheme key defaults to Botanical. The SVG logo is public so sign-in can use it.

## Dictionary semantics

Use immutable sequence IDs for addition order and locale-aware browser collation for names. Sort a copy for display so dictionary matching keeps a stable order. Literal amount terms and their optional plurals share a case-insensitive namespace. The PostgreSQL transaction serializes dictionary writes to prevent simultaneous singular/plural collisions. Look up both forms before checking allocations and choose the displayed form after rounding or totaling. Never interpret a pattern as a display form. The translatable flag is independent of pluralization. Migration 0006 combines known defaults and preserves existing recipe text.

The Compose web listener uses a Gunicorn sync worker subclass. In LAN mode it validates the private binding and subnet, then rejects out-of-subnet peers before TLS. Container loopback is reserved for health checks. In local-only mode Docker restricts publication to host loopback. Keep the network private, prohibit forwarding and recheck the worker hook on Gunicorn upgrades.

The transcription dialog edits a temporary copy. Only a custom override is stored on the Ingredients field of the saved template version. Generated prompts follow the current fields. Saving replaces the selected version in browser history and keeps the editor nodes mounted to preserve scroll and focus.


## Catalog

Recipe.data stores description separately from sections, comma-separated tags and newline-separated category paths with slash-delimited components. A single legacy path is still valid. Format.description belongs to the saved template version. CatalogEntry records explicit shared entries. Automatically suggested tags and legacy paths derive from accessible documents on load so private terms do not become globally visible. A learned tag disappears when its last visible use is removed unless explicitly registered. Uncategorized is computed from missing memberships and never stored as a removable node.

book/catalog.py serializes saves and catalog changes with a transaction-scoped lock. The server verifies manager access, visible affected rows, membership and expected versions before applying a batch. Folder removal clears matching paths on drafts and retained recipes while keeping unrelated placements. Hidden dependencies block the operation. Permanent deletion removes recipe records and their revisions. Media cleanup and backup retention are separate operations. The client collects all choices before sending a single request.

Category moves and renames share the catalog move operation. Validate the destination parent, depth, conflicts and versions of all affected visible recipes and drafts before replacing path prefixes. Rewrite explicit entries including empty folders and preserve unrelated memberships. Quick title edits use the same manager permission, visibility scope, revision and conflict checks. A title change leaves pending working copies subject to the normal publication conflict check.

## Copy and publication semantics

Copying from the reader or tree opens a detached editor snapshot with no target ID or parent. Never place recipe data in history state. On first save the server verifies the source visibility and version, reuses the immutable photo reference and allows the source template version even if retired. A replacement upload overrides the inherited photo. Future media cleanup must check every remaining reference. Revisions and running timers are independent.

Recipe.title_key is nullable for drafts. For published names the unique database key is a digest of the NFC-normalized, case-folded title with whitespace collapsed. Publication and tree renames check under the catalog lock and return the same conflict for visible and hidden titles. The key is for indexing, not confidentiality. Recipe.save updates the key and edited timestamp for content writes, including catalog edits. Avoid bulk updates of data or publication state. Migration 0008 uses the newest revision timestamp where available and leaves unknown dates null.


Search sorts filtered results within each type before rendering. The order lives in the same browser history entry as the filters. Missing timestamps sort last, with IDs breaking ties. Migration 0009 leaves pre-existing template dates unknown. New versions carry the original creation timestamp and receive their own edit timestamp.

Only the management tree binds drag handlers. An assignment can include a source path for a move. The server validates every selected version and source membership before replacing that path and adding the destination in one transaction. Other memberships survive. No source path means an additive assignment.

## Personal lists

Favorites and To try are independent many-to-many relations between Preferences and published recipes. The membership endpoint sets an explicit desired state for the authenticated account. It locks the visible recipe and rejects drafts. Loading intersects both lists with the current visibility policy. Hiding a recipe preserves membership, deletion removes it. No list state belongs in recipe exports, versions or copies.

Custom lists use RecipeList with an owner referencing Preferences and a separate membership table. Routes use stable list IDs so renaming keeps bookmarks valid. Only the authenticated owner's lists are resolved. Serialize list edits on that account's Preferences row and enforce unique normalized names per account in PostgreSQL. Reserve Favorites in both languages and the localized To try names while the default is unnamed. Preferences.to_try_name uses an empty string for localization, a specific name after renaming, and null after deletion. Preferences.featured_list stores a stable list key and is checked against the current account. Deleting a list updates the featured selection in the same transaction. Filter reads and copies to visible published recipes. The demo reset must clear custom lists even for the retained administrator.

## Build profiles and scheduling

Compose selects profile0 by default. Only profile1 includes the reset implementation and archive helper. The checks stage adds tests. Keep ordinary authorized item deletion in the shared application. Use separate projects, volumes, credentials and backup destinations. Never share a demo helper with stable. The server cron job reads only a validated UTC hour from PostgreSQL. Web users cannot supply commands or paths or access backup keys.

## Release notes

For every development-to-stable release, include user-facing changes in the homepage changelog in every supported interface language. Add new interface languages to changelog coverage from their first release onward. Test the rendered translations. Recipe language records alone do not add interface translations.

## Self-service authentication

Use the signed-in identity and verify current credentials under a row lock. PostgreSQL transaction advisory locks serialize per-name attempt updates across workers sharing the same cache. Enrollment holds an encrypted pending key in the session for five minutes. Store the verified time step to reject replay. Re-salt the password on activation and rotate the current session with Django's update_session_auth_hash. Other sessions fail their next authentication check.

All roles must verify TOTP. A recovery code and password authorize a five-minute pending replacement bound to the session, password hash and previous authenticator. Completion rotates all recovery codes and invalidates old sessions. Only keyed digests persist. Temporary credentials expire after 24 hours. Account changes revoke sessions and preserve data. Session identifiers shown to the browser are keyed digests. Source throttling uses the socket peer and fixed five-minute buckets of 60 authentication actions. Review trusted proxy handling before public deployment. The local password screen extends Django's common list to predictable suffixes and accepts an optional offline breach digest index.

## Phase 2 boundaries

The web process serves four allowlisted local assets. Commands from generated markup use a closed dispatch table. Keep untrusted strings in textContent or escaped text and attributes. API validation surrounds the atomic operation so malformed inputs and database conflicts roll back before the response. Referenced inline photos must already belong to a visible recipe or the current upload session. The session grant expires on save. Authenticated API responses are not cacheable.

New database objects require explicit grants in runtime-grants.sql. Only the demo role profile can delete user records. Preserve normal item deletion in both profiles. PostgreSQL statement, lock and idle transaction limits bound individual database operations. Before a public release, also enforce request and connection limits at the reverse proxy.

## Prepared deployments

The generator in deploy/setup.py produces independent Compose projects. A third, optional ingress project reaches each web service through a dedicated named volume holding only a Unix socket. The edge has no connection to either database network. The host and Docker administrators remain trusted. The web process checks the socket, exact host and HTTPS metadata before Django handles a proxied request. The private legacy worker remains the default outside this mode. Cookies have deployment-specific host-only names.

Build target profile0 keeps book/edition.py with empty extensions. Only profile1 installs demo_edition.py in its place and adds demo.js, the reset handlers and helper IPC directory. The checks image inherits the demo extensions so isolated tests can exercise them. Never publish the checks target. The deployment generator requires distinct, digest-pinned images. Only a short-lived migration service gets the database administrator secret. The ordinary web process has the application-role secret. Re-provision grants after migrations.

Run the offline generator tests from the project root with python3 -m unittest book.test_deployment. Check Docker Compose rendering without starting services. The setup wizard and host initialization are intentionally separate so generating a deployment plan cannot deploy or migrate anything.
