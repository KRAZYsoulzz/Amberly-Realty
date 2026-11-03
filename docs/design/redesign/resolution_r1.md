# Review round 1: resolution report

Reviewers: comprehension, zoom-out, design critic, codebase details, implementation readiness, Hearth style. Model note: the Goldfish reviewers ran as headless `agy` sessions on `gemini-3.8-flash-medium`, because the default model had no quota left.

| Finding (reviewer) | Severity | Resolution |
|---|---|---|
| `logContact` called with positional args (codebase, comprehension, zoom-out, readiness) | Blocker/Major | Fixed in design §10.1. Code uses the options object. Verified by the Contact test. |
| Stage stepper missing from card spec (zoom-out, readiness, comprehension) | Blocker | Added §10.4. Built as `stepper` option. Pipeline and Clients tests exercise it. |
| Contact chooser missing for kanban and profile (codebase, readiness, comprehension) | Major | §10.5. One Contact button everywhere. Layout test opens it from cards and profile. |
| Incomplete DDL (readiness, comprehension, critic) | Blocker | §10.12. Complete migration file written (file only). |
| Archive dialog cannot use plain `openConfirmModal` (codebase, readiness) | Major | §10.7. Dedicated archive dialog. Archive test covers reason, Lost, Archived. |
| Archived profile header stage select (codebase) | Major | §10.8. Badge plus Restore. |
| Phantom top-bar "More" for Key dates (zoom-out, readiness, critic) | Major | §10.9. Real Key dates icon button in the top bar. |
| `ACTIVE_STAGES` redefined as strings (codebase) | Major | §10.2. |
| `getLikedHouses` missing (codebase) | Major | §10.3. Added to `storage.js`. |
| "(existing scripts re-run)" has no scripts (codebase) | Major | §10.13. New tests only. |
| File operations not categorized (codebase) | Major | §10.14. |
| Stage filter and drag and drop (critic) | Major | §10.11. Documented limit. Fixed a real bug it exposed: with a stage filter on phones the tab strip forced the filtered stage on every render. Now it selects once, on filter change. |
| Overdue missing from tiles (critic) | Major | §10.10. Four tiles. |
| Six profile tabs wrap at 390px (critic) | Major | Tabs scroll horizontally in one row. The Layout test checks 44px targets on every tab at 390px. |
| Hearth style (Hearth reviewer) | Verdict DISTINCT, 4 nits | §10.15. All four nits applied. |
