# Nepitella backlog

## Priority issues

- [ ] Prepare isolated stable and demo deployments, trusted public HTTPS, external security review and a setup wizard. Keep the existing deployment private.
- [ ] Collect localized homepage release notes automatically for each development-to-stable merge and enforce coverage for all interface languages.

- [ ] [#47 Redesign category selection in the recipe editor](https://github.com/jgerhards/Nepitella/issues/47). Near-term priority. Make choosing multiple nested paths easier on desktop and mobile.

- [ ] [#27 Local translation service for recipes and selected dictionary terms](https://github.com/jgerhards/Nepitella/issues/27). Include ingredient names and their shopping aliases, falling back to the original name when a translation is missing. Preserve original content, review translations by language and release model memory when idle.
- [ ] [#20 Support variations, shared steps and simultaneous cooking](https://github.com/jgerhards/Nepitella/issues/20)
- [ ] [#21 Preserve recipe content when switching templates](https://github.com/jgerhards/Nepitella/issues/21)
- [ ] [#22 Strengthen sign-in and temporary password handling](https://github.com/jgerhards/Nepitella/issues/22)
- [ ] [#23 Configure backups and verify restores](https://github.com/jgerhards/Nepitella/issues/23). Extend administrator settings under Management → Backups.
  - [ ] Configure frequency and time, backups after changes, or both. Combine rapid edits into one backup.
  - [ ] Configure retention and encrypted off-host copies using destinations approved on the server. Keep credentials outside the web app.
  - [ ] Show the last result, next scheduled run and failures, including a missing scheduler.
  - [ ] Test recovery of recipes, media and authenticator access in isolated storage, including failed restores without overwriting live data.
- [ ] [#32 Control recipe visibility with user groups](https://github.com/jgerhards/Nepitella/issues/32). Enforce access consistently for search, direct links, photos and exports.

## Personal collections

- [ ] Before implementing personal recipe groups, ask whether to combine groups and lists. Let users create their own named recipe groups, such as “Spanish night” with sangria and paella. Allow an optional group description. Explore adding extra ingredients directly to a group, such as ice for the drinks. Decide separately whether users can share or publish groups. Keep these separate from shared categories.

## Recipe authoring and discovery

- [ ] Add Cancel beside Resume in the dashboard’s Continue cooking card so users can clear saved cooking progress without reopening the recipe.

- [ ] Let readers toggle between a short recipe description preview and the full description.

- [ ] Add a special ingredients-only recipe type for marinades and similar recipes. Allow blank or descriptive amounts such as “many” or “a little”, skip numeric scaling for those entries and require no instructions.
- [ ] Search and filter visible recipes by author.
- [ ] [#56 Copy and track](https://github.com/jgerhards/Nepitella/issues/56). Notify users of changes to the original so they can decide what to incorporate without losing their own edits.

- [ ] [#50 Compare two recipe versions](https://github.com/jgerhards/Nepitella/issues/50)

- [ ] Support named subsections within a single Instructions field. Preserve step order and subsection headings in the editor, recipe view and guided cooking.

## Accounts and operations

- [ ] Design account creation and first-login setup. Ask for the starting language before populating default lists and other localized starter content. Preserve existing choices and avoid creating duplicate lists on subsequent logins.

- [ ] Require every user to choose, configure and verify a second factor on first login before accessing cookbook data. Preserve existing enrollments.
- [ ] Add recovery codes, lost-device recovery, source-based throttling, breached-password screening, session controls and fresh verification for sensitive administrative actions.

- [ ] Distinguish full visitors from restricted visitors who can only see recipes explicitly shared with them. Cover all access paths in [#32](https://github.com/jgerhards/Nepitella/issues/32). Decide separately whether to support share links.
- [ ] Deactivate and reactivate accounts. Block sign-in and existing sessions while inactive, then restore access with favorites, lists and preferences intact.
- [ ] Keep recipe author attribution after account deletion. Preserve the display credit independently of login details.
- [ ] Support hardware security keys for sign-in alongside the work in [#22](https://github.com/jgerhards/Nepitella/issues/22).
- [ ] Add a rolling event log for sign-in failures, account and permission changes, destructive actions and backup failures. Proposed limits are 14 days and 10 MiB total, whichever is reached first. Restrict access to administrators, omit credentials, recipe content and browsing activity, and test expiry and rotation.

## Other open work

- [ ] Review the available color schemes and select at most three to keep.
- [ ] Design a mobile recipe description preview in the category tree. Preserve tap to open and long press for actions.

- [ ] Evaluate Tailscale Serve or equivalent network access controls before extending access beyond the current VPN. Verify allowed devices, HTTPS trust and denied access from outside the private network.
- [ ] Bring back ingredient groups with heading-like syntax and combined totals.
- [ ] Localize template names, section names and descriptions independently of recipe text. Fall back to the original wording for missing translations.
- [ ] Improve multiword and fractional ingredient recognition. Add stable allocation IDs, rational scaling, compatible unit conversion, server checks and review for ambiguous mentions.
- [ ] Suggest reusable ingredient notes and separate emphasis suggestions for temperatures.
- [ ] Offer scaled recipe alternatives when whole ingredients prevent scaling.
- [ ] Use ingredient dictionary aliases on shopping lists. Treat “saure Sahne” and “Sauerrahm” as the same ingredient when combining compatible quantities, and show both names to help shoppers recognize either label.
- [ ] Add print-friendly recipe layouts and generate one shopping list from multiple recipes, using selected portions and combining compatible amounts.
- [ ] Add portable recipe import and export with images.
- [ ] Add browser regression coverage for clipboard, undo, timers, touch cooking and real-device preferences. Test keyboard and screen-reader access.
- [ ] Migrate legacy plain-text timers with user review.
- [ ] Review storage for unused pasted photos and history retention.
- [ ] Review the Pillow advisory exception on every dependency update.
