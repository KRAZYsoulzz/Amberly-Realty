Verdict: DISTINCT

Distinct axes:
- Base background and gradients: Distinct. Hearth uses a peach paper background with pink/yellow radial glows (`index.css:7, 16-19`), whereas Amberly uses a flat, untextured warm-white surface with zero glow or gradient (`design.md §5.1, §5.3`).
- Accent and primary colors: Distinct. Hearth centers on warm apricot (`#e07a4c`), sun yellow (`#ffcf70`), leaf green (`#6eae78`), and cocoa-brown ink (`#3c2a22`) (`index.css:4-12`), whereas Amberly is anchored by a deep slate teal primary (`#0F5E5C`), deep teal-slate ink (`#16302F`), terracotta (`#B04A28`), and honey (`#F0B13E`), with pink and sage explicitly banned (`design.md §5.1`).
- Fonts (body typography & pairing): Distinct. While both use Fraunces for headings per brief mandate, Hearth pairs it with rounded, casual Nunito (`index.css:20`), while Amberly pairs Fraunces with neutral, crisp Inter Variable with tabular figures (`design.md §5.2`).
- Corner radius, borders, and shadows: Distinct. Hearth relies on heavy 18–28px radii (`index.css:79, 119, 155`) with diffuse warm shadows (`index.css:14`), while Amberly uses disciplined 14px card radii, 1px crisp `--line` borders, and tight neutral micro-shadows (`design.md §5.3`).
- Iconography and visual art: Distinct. Hearth uses flat 20px monochrome SVG line icons and animated bobbing/blinking SVG faces (`index.css:134-149, 611`), whereas Amberly specifies custom 192px 3D cartoon icons rendered as WebP images and architectural house/cottage art without mascots or faces (`design.md §5.5`).
- Overall first-glance impression: Distinct. Hearth reads as a playful, pastel family organizer; Amberly reads as a structured, professional, characterful real estate CRM.

---

### Findings

Severity: Nit
Affected Scope: Card Overdue Indicator / Left Stripe Accent (Axis: Corner radius, borders, shadows & colors)
Hearth value: `index.css:178` (`.reminder.is-overdue { box-shadow: inset 4px 0 0 var(--apricot), var(--shadow); }`) uses a 4px left-side accent stripe in apricot (`#e07a4c`) on reminder cards.
Amberly value: `design.md §5.3` specifies "Cards radius 14px, 1px `--line` border, 4px colored left stripe by bucket (terracotta overdue, honey due today, teal new, gold key date)".
Finding: The 4px left stripe on overdue cards shares the exact structural mechanic and warm alert positioning as Hearth's overdue reminder cards. While Amberly generalizes this stripe to all four buckets (teal, honey, gold) and pairs it with an explicit 1px border on 14px corners, the overdue stripe hue sits close to the warm family if rendered too lightly.
Recommendation: Enforce `--terra` strictly at `#B04A28` (a deep, brick-red earth tone) and verify it does not shift toward Hearth's soft apricot (`#e07a4c` / `#e8895a`), ensuring the 4px stripe is perceived as part of Amberly's quad-color bucket system rather than Hearth's overdue callout.

Severity: Nit
Affected Scope: Hero Banner and Stage Art (Axis: Banner/hero treatment & illustration style)
Hearth value: `index.css:75-87, 121-124` (`.hilltop-banner` with 18px radius and `.stage` featuring pastel radial gradients `#c5e7f6` to `#fff6ea` to `#f3d2be`).
Amberly value: `design.md §5.4, §5.5` specifies a 150px hero banner on Today (`hero-house.webp`) multiplied onto a light tint panel (`mix-blend-mode: multiply`).
Finding: Placing an illustrated scenic element at the top of the mobile home view mirrors the position of Hearth's hilltop banner. If the tint panel under `hero-house.webp` uses warm peachy or apricot tones, it risks echoing Hearth's warm sky gradients.
Recommendation: Specify in `design.md §5.5` that the tint panel backing `hero-house.webp` must use `--teal-tint` (`#E5F1F0`) or neutral light slate rather than a warm peach or yellow tint, anchoring the hero firmly in Amberly's teal palette.

Severity: Nit
Affected Scope: Heading Typography Differentiation (Axis: Fonts)
Hearth value: `index.css:63-64` (`h1 { font-family: Fraunces, Georgia, serif; font-size: 1.8rem; font-weight: 650; letter-spacing: -0.03em; }`).
Amberly value: `design.md §5.2` specifies `Fraunces Variable` with `font-variation-settings: "SOFT" 100, "opsz" auto`, weight 600, with one italic word allowed in the greeting.
Finding: Because Fraunces is shared between both products by client instruction, any heading rendered without the variable SOFT axis could visually slip into Hearth's display style.
Recommendation: Ensure the `@fontsource-variable/fraunces` font-face declaration and heading rule in `crm.css` apply `font-variation-settings: "SOFT" 100` universally to all `h1`-`h3` elements to maintain the soft curvature that distinguishes Amberly from Hearth's standard optical cut.

Severity: Nit
Affected Scope: Mobile Bottom Navigation Active Indicator (Axis: Navigation pattern)
Hearth value: `index.css:586-620` (`.tabs` fixed bar with monochrome SVG icons, text labels, and apricot badges).
Amberly value: `design.md §5.4, §5.8` specifies a 5-slot bottom bar with full-color 3D icons, small text labels, and a teal top indicator on the active slot.
Finding: The mockup (`crm-mockup-middle.png`) featured a hand-drawn squiggly red/terracotta wave above the active tab. `design.md §5.8` correctly replaced this with a crisp teal top indicator, which prevents a casual, hand-drawn family feel.
Recommendation: Retain the strict prohibition against hand-drawn squiggly lines or doodles in `crm.css`, ensuring the active tab indicator is a clean 2px or 3px geometric teal bar (`--teal: #0F5E5C`).

---

### Target Standard Review Summary

- Requirements in `concepts_brief.md` (Goals): Satisfied. The design delivers single-instance Today deduplication (Overdue > Due today > New leads > Key dates), single Contact chooser bottom sheet/popover, collapsible profile sections via `<details>`, 5-stage pipeline with accurate card counts, dedicated Lost/Archived view with reason/date/restore, offline-safe Liked Houses tab, short verb copy, and complete visual divergence from Hearth.
- Preservation of `docs/feature-inventory.md`: Satisfied. All baseline features across sections A through I (including all 15 QA fixes, URL parameters, stage transition confetti/anniversaries, voice dictation notes, demo reset/wipe, and Supabase RLS isolation) are preserved or systematically upgraded without loss of functionality.
