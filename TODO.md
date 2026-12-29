# Nepitella backlog

## Priority issues

- [ ] [#18 Browse recipes by category](https://github.com/jgerhards/Nepitella/issues/18)
- [ ] [#19 Manage tags and suggest existing tags](https://github.com/jgerhards/Nepitella/issues/19)
- [ ] [#20 Support variations, shared steps and simultaneous cooking](https://github.com/jgerhards/Nepitella/issues/20)
- [ ] [#21 Preserve recipe content when switching templates](https://github.com/jgerhards/Nepitella/issues/21)
- [ ] [#22 Strengthen sign-in and temporary password handling](https://github.com/jgerhards/Nepitella/issues/22)
- [ ] [#23 Configure backups and verify restores](https://github.com/jgerhards/Nepitella/issues/23)

## Other open work

- [ ] Evaluate Tailscale Serve or equivalent network access controls before extending access beyond the current VPN. Verify allowed devices, HTTPS trust and denied access from outside the private network.
- [ ] Bring back ingredient groups with heading-like syntax and combined totals.
- [ ] Unload the translation model after an idle period to release RAM and GPU memory. Keep it loaded while any translation job is active and reload it on demand.
- [ ] Localize template names, section names and descriptions independently of recipe text. Fall back to the original wording for missing translations.
- [ ] Improve multiword and fractional ingredient recognition. Add stable allocation IDs, rational scaling, compatible unit conversion, server checks and review for ambiguous mentions.
- [ ] Suggest reusable ingredient notes and separate emphasis suggestions for temperatures.
- [ ] Offer scaled recipe alternatives when whole ingredients prevent scaling.
- [ ] Add shopping lists and print layouts.
- [ ] Add local recipe translation with review and per-language content. Keep transcription manual via prompts for now.
- [ ] Add portable recipe import and export with images.
- [ ] Add browser regression coverage for clipboard, undo, timers, touch cooking and real-device preferences. Test keyboard and screen-reader access.
- [ ] Migrate legacy plain-text timers with user review.
- [ ] Review storage for unused pasted photos and history retention.
- [ ] Require passing checks through GitHub branch rules before production. Review the Pillow advisory exception on every dependency update.
