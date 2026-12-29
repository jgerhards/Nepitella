Read README.md and DESIGN.md first. Keep PostgreSQL tests isolated. Check permission scopes, revision conflicts, keyboard editing and quantity calculations after changes. Run node check.js, Django tests and Ruff. Keep runtime data outside Git. Never print .env, seeds or backup keys.

Use a dedicated branch and open a pull request for each change. Keep main free of direct pushes and merge the PR only after CI passes on its latest commit.

Review TODO.md for every change. Record new plans, limitations and unfinished requests there. Keep only unfinished work in TODO.md. Remove delivered items in the implementing PR and update documentation when behavior changes. Use Git history and merged PRs for completed work.

## Issue lifecycle

- Before starting, check open and closed GitHub issues for the feature. Reuse an existing issue where appropriate. For important new work, open an issue with scope, acceptance criteria and tests, then link it from TODO.md. Keep private data and deployment secrets out of issues.
- For partial work, mention the issue with `Refs #123` in the PR body, describe remaining tasks and keep the issue and TODO entry open.
- When the acceptance criteria are met and tested, include `Closes #123` in the PR body for each finished issue targeting main. Remove only matching completed items from TODO.md. Never close an issue just because a branch or PR exists.
- After merge, verify each issue closed. If automatic closure failed, confirm the merged implementation and checks, then close it with the PR link. Reopen or restore the TODO entry if work remains.

## Required tests and security review
Every added or changed behavior needs automated tests in the same PR. Reproduce fixes with a regression test. Cover the successful path, invalid input, boundary cases and failure recovery. For endpoints test authentication, authorization, CSRF, object visibility and persistence as relevant. For UI behavior exercise interactions and state with ui.test.js, and put pure calculations in check.js. Include migrations and clean database setup when models change. Never satisfy the test gate with unrelated edits. Verify a meaningful failure before the fix where practical.

Run npm ci --ignore-scripts, npm run lint, npm run format:check, npm test and npm audit --audit-level=high. Use the isolated compose.ci.yaml workflow for Django, security lint, deployment checks, dependency auditing and migrations. Check the latest PR head SHA and all job conclusions before merging. Treat a red or missing check as a blocker. Do not weaken tests or suppress new security alerts to get a green build. See DESIGN.md for the reviewed advisory exception.

Keep Actions read-only and pin actions by commit. Never use live credentials or data in CI. Review permission checks on the server, escaping of all user-controlled values, stored media and dependency changes. Never exercise demo reset against a real instance. Run destructive tests only on an isolated test database and temporary media root. Leave demo reset disabled by default.
