# Content Gaps & Verified Data Registry

**Project:** Amberly Plyler Realty Website (2026)  
**Governing Policy:** Strict Zero-Invention Rule. No fabricated metrics, testimonials, quotes, awards, or property specifications. Real verified data mined from Amberly's official Century 21 agent portal (`amberlyplyler.sites.c21.homes`) per `docs/sources.md`.

---

## Status Matrix: Verified Real Data vs. Still Unavailable

| Item | Status | Verified Real Source / Resolution | UI / Data Implementation Strategy |
| :--- | :---: | :--- | :--- |
| **Agent Headshot** | ✅ **REAL** | Official high-resolution olive blazer portrait mined from C21 portal (`0_7_full.jpg`). | Resized to 800px WebP at `src/assets/images/amberly-plyler.webp` and committed to git. Replaces all placeholder avatar svgs. |
| **Agent Texas License** | ✅ **REAL** | Verified from C21 agent bio and state registry: `0844490 TX`. | Rendered as **"Licensed in TX: 0844490"** across site footers, about page, contact cards, and JSON-LD `hasCredential`. |
| **Agent Professional Title** | ✅ **REAL** | MoxiWorks / C21 listing agent specification: **Real Estate Salesperson** (REALTOR®). | Styled in header navigation, hero subtext, and metadata as "Real Estate Salesperson · Century 21 Judge Fite Company". |
| **TREC IABS Form** | ✅ **REAL** | Official pre-filled brokerage document hosted on Google Drive: `https://drive.google.com/file/d/1KpQQNBFUzA9-Snl8BdVpEzfHjuEf2i9V/view?usp=sharing` | Linked in footer of all pages as "Texas Real Estate Commission Information About Brokerage Services". |
| **TREC Consumer Protection Notice** | ✅ **REAL** | Official statutory PDF: `https://www.trec.texas.gov/sites/default/files/pdf-forms/CN%201-5_0.pdf` | Linked in footer of all pages as "TREC Consumer Protection Notice". |
| **Listing 219105104** (7101 Horseshoe Bend Trl) | ✅ **REAL** | Live MLS sync: $399,900 (reduced from $575,000), 4 beds, 2 baths, 2,500 sq ft, 1 acre riverfront, 1972 year built, 40 photos, full description paragraphs. | Full static detail page generated at `/listings/7101-horseshoe-bend-trail/` with accessible modal lightbox and price reduction badge. |
| **Listing 227294824** (2856 Fox Trail Ln) | ✅ **REAL** | Live MLS sync: $339,000, 3 beds, 2 baths, 1,770 sq ft, 0.25 acres, 2020 year built, 25 photos, full description paragraphs. | Full static detail page generated at `/listings/2856-fox-trail-lane/` with accessible modal lightbox. |
| **Listing 229137409** (605 28th Ave) | ✅ **REAL** | Live MLS sync: $265,000, 3 beds, 2 baths, 1,600 sq ft, solar panels, 33 photos, listed by Jennifer Grimes with Amberly as co-agent. | Full static detail page generated at `/listings/605-28th-avenue/` showing verbatim attribution credit to Jennifer Grimes & Amberly Plyler. |
| **Listing 221744303** (112 Del Rio Ave) | 🗑️ **DELISTED** | Property no longer active on Amberly's C21 inventory. | Automatically excluded from `listings.json`; disk directory `listings/112-del-rio-avenue/` permanently deleted by build pruning. |
| **Hero Image Curation** | ✅ **REAL** | Verified exterior photo indices in `src/data/overrides.json`: 7101 Horseshoe Bend (idx 7), 2856 Fox Trail (idx 16), 605 28th Ave (idx 9). | `scripts/sync-listings.mjs` maps overrides without writing to the overrides file; clamped defensively to photo boundaries. |
| **Client Testimonials** | ✅ **REAL** | 5 authentic 5.0-star client reviews published on Amberly's official Century 21 agent profile (`century21.com/agent/detail/.../amberly-plyler/...`). Mined via `scripts/sync-reviews.mjs`. | Synced to `src/data/testimonials.json` and `reviews-meta.json`. Rendered at build time in `index.html` and `about.html` with verbatim quotes, Buyer/Seller/Tenant chips, UTC dates, and Century 21 source attribution. |
| **Sales Performance Stats** | ⏳ **UNAVAILABLE** | No lifetime transaction volume, homes sold, or career transaction stats published. | Omitted from UI. Zero invention. Home page renders live portfolio stats derived strictly from active inventory (count: 3, price range: $265,000 – $399,900). |
| **Mortgage Tax & Insurance Baseline** | ℹ️ **ESTIMATE** | Parker County tax and insurance assumptions (1.80% tax, 0.50% insurance, 6.50% rate). | Explicitly marked and labeled as editable baseline estimates with statutory credit disclosures. |
