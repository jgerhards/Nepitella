# Nepitella tasks

- [ ] Evaluate Tailscale Serve or equivalent network access controls before extending access beyond the current VPN. Verify allowed devices, HTTPS trust and denied access from outside the private network.

- [ ] Preserve and remap all written sections when switching templates, including renamed or removed fields. Offer a review of unmatched text before applying the switch.

- [ ] Review password and login security, including temporary password requirements, forced password changes, recovery and rate limiting.
- [ ] Bring back variations with Markdown-like syntax linking steps and ingredients to each variation.
- [ ] Bring back ingredient groups with heading-like syntax and combined totals.
- [ ] Unload the translation model after an idle period to release RAM and GPU memory. Keep it loaded while any translation job is active and reload it on demand.
- [ ] Localize template names, section names and descriptions independently of recipe text. Fall back to the original wording for missing translations.

## Authoring and operations backlog
- [ ] Recognize multiword ingredients, aliases and fractions reliably, support stable allocation IDs, rational scaling, compatible unit conversion and server-side checks. Review ambiguous mentions instead of inferring ingredients from ordinary prose.
- [ ] Suggest reusable ingredient notes and separate emphasis suggestions for temperatures.
- [ ] Offer scaled recipe alternatives when whole ingredients prevent scaling.
- [ ] Support simultaneous variations, optional shared steps and splitting dough in guided mode.
- [ ] Add shopping lists and print layouts.
- [ ] Add local recipe translation with review and per-language content. Keep transcription manual via prompts for now.
- [ ] Add portable import/export including images, and configurable scheduled/change-triggered backups, retention, off-host copies and tested restores.
- [ ] Add browser regression coverage for clipboard, undo, timers, touch cooking and real-device preferences. Test keyboard and screen-reader access.
- [ ] Migrate legacy plain-text timers with user review.
- [ ] Review storage for unused pasted photos and history retention.

## Delivered
- [x] Run lint, formatting and isolated PostgreSQL and JavaScript tests on pull requests.
- [x] Paste multiline ingredient rows and highlight recognized allocations in pasted instructions.
- [x] Separate ordered Instructions from ordinary lists and restrict automatic totals to instructions.
- [x] Edit transcription prompts per template version and copy from the recipe editor.
- [x] Insert explicit timers or accept a duration suggestion while typing.
- [x] Keep Preferences open after saving. Show save feedback near the bottom, center errors and indicate busy actions.
- [x] Support colon durations, keyboard suggestions, timer insertion dialog, account-persistent timers and per-timer expiry overrides.
- [x] Add browser navigation with library filters and cooking position.
- [x] Advance guided cooking one plain sentence at a time in overlapping pairs.
- [x] Add a seeded amount dictionary with literal and bounded regex entries.
- [x] Add management shortcuts on hover and keyboard focus.
- [x] Replace native in-app confirmations with centered themed dialogs.
- [x] Warn before leaving unsaved Preferences, continue to the destination after saving, and support Ctrl+S or Cmd+S.
- [x] Add literal ingredient names, aliases, defaults and typing suggestions under Management → Dictionaries.
- [x] Add demo-only initial-admin reset with two warnings and typed confirmation. Verify using disposable data only.
- [x] Require test changes in CI, run DOM and security checks, audit dependencies and document contributor obligations.
- [ ] Require passing checks through GitHub branch rules before production. Review the Pillow advisory exception on every dependency update.
- [x] Include local demo backup archives in the confirmed reset with locking and post-commit cleanup.
- [x] Open Dictionaries to the side and support tapping into and back out of the submenu on phones.
- [x] Use single-button, touch and keyboard accessible section menus. Keep Drafts limited to View all and Search.
- [x] Move the theme into Preferences and add header search with grouped results and advanced filters.
- [x] Add menu search fields, creation on recipe and template lists, aligned Preferences selectors and independent session visibility controls.
- [x] Confirm before revealing hidden recipes and keep white labels on filled green buttons across themes.
