# Project brief: Amberly Plyler Realty, new site (2026)

Owner/requester: Gage Ewalt (building this for his realtor friend). Pre-approved answers to all clarifying questions are in this file. Nobody is available for chat: run non-interactively, treat the readiness gate as CONFIRMED, and record any assumption you make in the doc.

## Goal
Build a brand-new, from-scratch, stunning, beautiful, unique, eye-catching website for Amberly Plyler, a Realtor. NOT a generic real-estate template (no stock navy-and-gold "luxury" look, no hero-with-search-bar cliche). Strong art direction, distinctive typography, and tasteful motion.

## Real facts (the ONLY facts you may use)
- Amberly Plyler, Realtor, Century 21 Judge Fite Company
- Office: 1880 Santa Fe Drive, Suite 100, Weatherford, TX 76086
- Direct: (682) 803-9296. Office: (817) 596-9446. Email: amberlyplyler@judgefite.com
- Former caregiver turned Realtor. Her philosophy: "trust and heart". She helped raise other people's children before real estate, and says helping a family buy or sell is stepping into their story. (Full original wording is in the old site, see below. You may reuse/adapt her own about-copy from it.)
- Parker County native. Serves Weatherford, Aledo, Benbrook and the greater DFW area.
- Facebook: https://www.facebook.com/amberly.plyler.2025
- Current site: https://amberlyplyler.sites.c21.homes
- Services (from old site): buyer representation, seller listing services, local community expert.
- Listings (REAL, from old data in source-assets/listings.old.json): 7101 Horseshoe Bend Trail, Weatherford TX 76087, $499,900, id 219105104; 112 Del Rio Avenue, Benbrook TX 76126, $299,900, id 221744303. Each has a Moxi image URL and a Century 21 link in that JSON file. Beds/baths/sqft/description are NOT known.

## HARD RULES: no invention
- No invented reviews/testimonials, stats (homes sold, years of experience, volume), awards, listings, beds/baths/sqft, school names, neighborhoods facts, or quotes.
- Where data is missing, leave a clearly visible, clearly marked placeholder in the data/JSON (e.g. "beds": null) and make the UI gracefully hide missing fields, or show a subtle "Details coming soon / ask Amberly" state. Testimonials: ship an EMPTY testimonials.json and have the section hide itself (or show a small "Client stories coming soon" note) when empty. Do NOT use testimonials.json from the old project (it is only a test row).
- Mark every content gap in a file docs/PLACEHOLDERS.md.
- Do not invent a headshot. The old assets (source-assets/hero.png, about.png, house-1.png, house-2.png) are AI-generated images from the old site: hero.png/about.png are mood imagery, house-1/house-2.png are illustrative house art. Do not present AI house art as the real listing photos; real listing photos are the remote Moxi URLs (may hotlink; add a graceful fallback if they fail to load). Use source-assets as optional mood/atmosphere imagery only, and leave a placeholder for a real headshot of Amberly.
- Do NOT modify anything under C:\Users\gagee\.gemini\antigravity\scratch\amberly-plyler-realty (read only reference). You may read its index.html/style.css/main.js for copy and the mortgage calculator logic.

## Pages / sections
Home, Listings grid, Listing detail page, About, Mortgage calculator (KEEP: loan amount/home price, down payment, rate, term, taxes/insurance optional, monthly payment breakdown), Contact (phone/email/office address/Facebook, click-to-call, mailto; a simple contact form that works without a backend e.g. mailto: fallback, clearly noted; no server, no Supabase, no admin panel, no API keys).

## The hero idea (spitball, use if it fits)
When you click into a listing, the detail page opens with a beautiful hero of the house front with subtle 3D / parallax depth motion (pointer-tilt on desktop, gyroscope or gentle auto drift on phones, only if reduced motion is NOT requested; CSS transforms/perspective or layered parallax; keep it subtle and fast). Adapt it as works best with real remote listing photos (a single photo can be given depth with perspective tilt, slow scale, and layered foreground/overlay elements). Possibly a view transition from the grid card to the hero.

## Technical requirements
- Simple static stack: Vite + vanilla JS (or a very light framework) with multi-page or hash/History routing that works on static hosting. Listing data lives in a single JSON file (src/data/listings.json or public/) so she can add listings easily; document how in README.md. Fonts: self-host or minimal Google Fonts with preconnect and font-display swap.
- Fully responsive, GREAT on phones (390px) and desktop (1440px). Test mentally for 320px up to 1920px. Touch targets >= 44px.
- Accessibility: WCAG AA contrast, semantic landmarks, skip link, visible focus, alt text, keyboard-operable everything, aria on calculator output.
- prefers-reduced-motion support: all motion disabled or reduced to simple fades.
- Fast: lean JS, lazy-load images with width/height set (no layout shift), no large dependencies; optimized assets (compress/resize the PNG mood images to webp/jpg if tools available).
- SEO: unique title/description per page, canonical, Open Graph/Twitter cards, JSON-LD schema (RealEstateAgent / LocalBusiness with the real address and phones; RealEstateListing/Offer/Product-like schema on listing pages with only known fields; do NOT include fake geo coordinates, ratings or opening hours), sitemap.xml, robots.txt.
- No console errors. No external tracking. Equal Housing: include an Equal Housing Opportunity note in the footer and "Century 21 Judge Fite Company" brokerage attribution (the footer does not need to claim a license number; leave a "TREC license # placeholder" marked in docs/PLACEHOLDERS.md, and a TREC Information About Brokerage Services / consumer protection notice link placeholder).
- Local only: git repo already initialised in this folder. Do NOT create a GitHub repo, push, or deploy. Commit locally with sensible messages.
