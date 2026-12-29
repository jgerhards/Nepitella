Read README.md and DESIGN.md first. Keep PostgreSQL tests isolated. Check permission scopes, revision conflicts, keyboard editing and quantity calculations after changes. Run node check.js, Django tests and Ruff. Keep runtime data outside Git. Never print .env, seeds or backup keys.

Use a dedicated branch and open a pull request for each change. Keep main free of direct pushes and merge the PR only after CI passes on its latest commit.

Review TODO.md for every change. Record new plans, limitations and unfinished requests there. Check off completed work with a short description and update the documentation when behavior changes.
