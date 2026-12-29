Read README.md and DESIGN.md first. Keep PostgreSQL tests isolated. Check permission scopes, revision conflicts, keyboard editing and quantity calculations after changes. Run node check.js, Django tests and Ruff. Keep runtime data outside Git. Never print .env, seeds or backup keys.

Use a dedicated branch and open a pull request for each change. Keep main free of direct pushes and merge the PR only after CI passes on its latest commit.

Review TODO.md for every change. Record new plans, limitations and unfinished requests there. Check off completed work with a short description and update the documentation when behavior changes.

## Required tests and security review
Every added or changed behavior needs automated tests in the same PR. Reproduce fixes with a regression test. Cover the successful path, invalid input, boundary cases and failure recovery. For endpoints test authentication, authorization, CSRF, object visibility and persistence as relevant. For UI behavior exercise interactions and state with ui.test.js, and put pure calculations in check.js. Include migrations and clean database setup when models change. Never satisfy the test gate with unrelated edits. Verify a meaningful failure before the fix where practical.

Run npm ci --ignore-scripts, npm run lint, npm run format:check, npm test and npm audit --audit-level=high. Use the isolated compose.ci.yaml workflow for Django, security lint, deployment checks, dependency auditing and migrations. Check the latest PR head SHA and all job conclusions before merging. Treat a red or missing check as a blocker. Do not weaken tests or suppress new security alerts to get a green build. See DESIGN.md for the reviewed advisory exception.

Keep Actions read-only and pin actions by commit. Never use live credentials or data in CI. Review permission checks on the server, escaping of all user-controlled values, stored media and dependency changes. Never exercise demo reset against a real instance. Run destructive tests only on an isolated test database and temporary media root. Leave demo reset disabled by default.
