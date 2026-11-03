# Resolution, review round 2 (implementation review)

Reviewers: comprehension, codebase_details, design_critic, hearth_style (Goldfish, no prior context). Model note: run with `gemini-3.8-flash-medium` through headless `agy`, because the default model had no quota.

| # | Reviewer | Severity | Finding | Resolution |
|---|---|---|---|---|
| 1 | comprehension, codebase_details | Major | Archived profile header has no read-only stage badge | FIXED. Header shows a Lost / Archived badge plus Restore. Test checks it. |
| 2 | comprehension, codebase_details | Major | Restore would not clear archive columns remotely (null keys stripped) | FIXED. `restore` enqueues the client with `_clear_archive: true`; `sanitizeClientForDb` keeps the explicit nulls then. A later edit that replaces the queued op keeps the marker. Test checks the queued payload. |
| 3 | comprehension | Major | Today test did not prove bucket precedence or key date chip | FIXED. Test asserts Sarah is in Overdue with a birthday chip and absent from Key dates, and a never-contacted lead is in New leads, not Due today. |
| 4 | comprehension | Major | Contact test did not check `last_contacted_at`, unread reset, missing phone | FIXED. Asserted. Missing phone disables Call and Text with "No phone". |
| 5 | comprehension | Nit | Whitespace-only email gave an active `mailto:` | FIXED (trim in `contactHref`). |
| 6 | comprehension | Nit | Hero said "all caught up" while key dates were pending | FIXED in `todaySummary`. |
| 7 | comprehension | Nit | Cards exceeded the chip limit | FIXED. Beds/baths are one chip; at most one tag. design.md updated (price, area, bd/ba, one tag). |
| 8 | codebase_details | Nit | Confetti assertion was a no-op (`count() >= 0`) | FIXED. Asserts `#crm-confetti-canvas` exists. |
| 9 | design_critic | Major | Key date chip always showed the birthday icon | FIXED. Icon comes from the key date type. |
| 10 | design_critic | Nit | Mobile stage tab scroll reset after re-render | FIXED. Active tab is centered after render. |
| 11 | design_critic | Nit | Closed column reused the Today icon | FIXED. Closed uses the heart icon. |
| 12 | hearth_style | Nit x3 | Overdue stripe stays terra; nav badge keeps terra with outline; greeting italic stays terra on teal tint | Nav badge outline applied. Others kept on purpose (no Hearth look-alike risk, verdict DISTINCT). |

Added tests: snooze from the card menu. Suite is now 12 tests x 2 viewports = 24, all pass.
