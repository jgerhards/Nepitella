# Nepitella backlog

## Priority issues

- [ ] [#47 Redesign category selection in the recipe editor](https://github.com/jgerhards/Nepitella/issues/47). Near-term priority. Make choosing multiple nested paths easier on desktop and mobile.

- [ ] [#27 Local translation service for recipes and selected dictionary terms](https://github.com/jgerhards/Nepitella/issues/27). Preserve original content, review translations by language and release model memory when idle.
- [ ] [#20 Support variations, shared steps and simultaneous cooking](https://github.com/jgerhards/Nepitella/issues/20)
- [ ] [#21 Preserve recipe content when switching templates](https://github.com/jgerhards/Nepitella/issues/21)
- [ ] [#22 Strengthen sign-in and temporary password handling](https://github.com/jgerhards/Nepitella/issues/22)
- [ ] [#23 Configure backups and verify restores](https://github.com/jgerhards/Nepitella/issues/23)
- [ ] [#32 Control recipe visibility with user groups](https://github.com/jgerhards/Nepitella/issues/32). Enforce access consistently for search, direct links, photos and exports.

## Recipe authoring and discovery

- [ ] Let each user mark and unmark favorite recipes and browse their favorites.

- [ ] [#50 Compare two recipe versions](https://github.com/jgerhards/Nepitella/issues/50)

- [ ] Support named subsections within a single Instructions field. Preserve step order and subsection headings in the editor, recipe view and guided cooking.

## Other open work

- [ ] Review the available color schemes and select at most three to keep.
- [ ] Design a mobile recipe description preview in the category tree. Preserve tap to open and long press for actions.

- [ ] Evaluate Tailscale Serve or equivalent network access controls before extending access beyond the current VPN. Verify allowed devices, HTTPS trust and denied access from outside the private network.
- [ ] Bring back ingredient groups with heading-like syntax and combined totals.
- [ ] Localize template names, section names and descriptions independently of recipe text. Fall back to the original wording for missing translations.
- [ ] Improve multiword and fractional ingredient recognition. Add stable allocation IDs, rational scaling, compatible unit conversion, server checks and review for ambiguous mentions.
- [ ] Suggest reusable ingredient notes and separate emphasis suggestions for temperatures.
- [ ] Offer scaled recipe alternatives when whole ingredients prevent scaling.
- [ ] Add shopping lists and print layouts.
- [ ] Add portable recipe import and export with images.
- [ ] Add browser regression coverage for clipboard, undo, timers, touch cooking and real-device preferences. Test keyboard and screen-reader access.
- [ ] Migrate legacy plain-text timers with user review.
- [ ] Review storage for unused pasted photos and history retention.
- [ ] Require passing checks through GitHub branch rules before production. Review the Pillow advisory exception on every dependency update.
