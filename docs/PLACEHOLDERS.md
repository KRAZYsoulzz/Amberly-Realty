# Content Gaps & Placeholder Registry

**Project:** Amberly Plyler Realty Website (2026)  
**Governing Policy:** Strict Zero-Invention Rule. No fabricated metrics, testimonials, quotes, awards, or property specifications.

| Item | Current State | Missing Information | In-Code Placeholder Strategy | UI Handling Strategy |
| :--- | :--- | :--- | :--- | :--- |
| **Agent Headshot** | Atmosphere mood images only (`source-assets/hero.png`, `about.png`) | High-resolution professional portrait of Amberly Plyler | Image asset placeholder `src/assets/images/amberly-headshot-placeholder.svg` | Renders styled monogram avatar or atmospheric Parker County scenery image until portrait is supplied |
| **Listing 219105104** (7101 Horseshoe Bend Trail) | Address, Price ($499,900), Moxi Image, C21 Link | Beds, Baths, Sqft, Year Built, Property Description, Features | `"beds": null`, `"baths": null`, `"sqft": null`, `"description": null` in `listings.json` | Stat badges hidden entirely; detail card shows "Inquire with Amberly for property specifications and private showing" |
| **Listing 221744303** (112 Del Rio Avenue) | Address, Price ($299,900), Moxi Image, C21 Link | Beds, Baths, Sqft, Year Built, Property Description, Features | `"beds": null`, `"baths": null`, `"sqft": null`, `"description": null` in `listings.json` | Stat badges hidden entirely; detail card shows "Inquire with Amberly for property specifications and private showing" |
| **Client Testimonials** | Old test row discarded | Verified client reviews and quotes | `src/data/testimonials.json` shipped as empty array `[]` | Section completely omitted from navigation and DOM rendering when empty; or renders subtle "Client stories coming soon" note |
| **TREC License Number** | Verified Century 21 Judge Fite affiliation | Amberly's individual TREC sales agent license number | Placeholder comment in footer config: `TREC License #[Pending]` | Displays "Licensed Texas REALTOR® | Century 21 Judge Fite Company" without claiming an unverified number |
| **TREC IABS Form** | Affiliated office known | Direct link to Amberly's pre-filled, signed IABS PDF | `href="https://www.trec.texas.gov/sites/default/files/pdf-forms/IABS%201-0.pdf"` with placeholder comment | Displays mandatory Texas Real Estate Commission Information About Brokerage Services link |
| **Performance Stats** | None verified | Homes sold, transaction volume, career years | None created | Omit stat counter sections entirely. Focus on personal story, caregiving roots, and Parker County local expertise |
| **Remote Photo Fallback** | Remote Moxi CDN URLs | Offline / broken link fallback | Local SVG/CSS fallback texture in `src/assets/images/listing-fallback.svg` | Displayed if remote CDN image fails `onerror` check |
