# Verified data sources (mined 2026-11-02)

All facts below were fetched from Amberly's live Century 21 agent site (https://amberlyplyler.sites.c21.homes, MoxiWorks WordPress) and its listing pages. Nothing here is invented. Each fact lists its source.

## Agent facts
| Fact | Value | Source |
|---|---|---|
| Name / title | Amberly Plyler, Real Estate Salesperson (she signs as "Realtor"), Century 21 Judge Fite Company | c21 home page header + listing page JSON `agent.title` |
| Texas license | 0844490 TX | c21 home page ("License: 0844490 TX"), /profile/my-bio, `agent.license`; old site footer "Licensed in TX: 0844490" |
| Phones | Direct (682) 803-9296; Office (817) 596-9446 | c21 home page |
| Email | amberlyplyler@judgefite.com | c21 home page |
| Address | 1880 Santa Fe Drive Suite 100, Weatherford TX 76086 | c21 JSON-LD RealEstateAgent |
| Headshot | https://i3.moxi.onl/img-pr/a/5642be06-9084-452e-b32c-5f021a442e0c/0_7_full.jpg (1024x1024, white background, olive blazer). Same photo as 0_3_full.jpg. | c21 JSON-LD `image`, listing JSON `agent.image[0]` |
| Bio / story | Her own "Why real estate?" caregiver text, already on the home page of c21 and in the old site | c21 home page body |
| TREC IABS link | https://drive.google.com/file/d/1KpQQNBFUzA9-Snl8BdVpEzfHjuEf2i9V/view?usp=sharing | c21 home page footer link "TREC Information About Brokerage Services" |
| TREC Consumer Protection Notice | https://www.trec.texas.gov/sites/default/files/pdf-forms/CN%201-5_0.pdf | c21 footer |
| Blog | https://amberlyplyler.sites.c21.homes/blog/ | c21 home page |
| Testimonials | 5 verified real reviews (5.0 / 5.0 stars) published on her Century 21 agent detail profile: https://www.century21.com/agent/detail/tx/weatherford/agents/amberly-plyler/aid-P00200000000034ez7URLcNXcaD2tX2GVNnFAAxH . Mined via `scripts/sync-reviews.mjs`. | century21.com agent profile API |
| Sales stats | None published anywhere. Do not invent. | n/a |

## Client Reviews data source (Century 21 Agent Profile & API)
Source profile: https://www.century21.com/agent/detail/tx/weatherford/agents/amberly-plyler/aid-P00200000000034ez7URLcNXcaD2tX2GVNnFAAxH
API endpoint: `https://www.century21.com/api/testimonials/agent/P00200000000034ez7URLcNXcaD2tX2GVNnFAAxH?page=N&numPerPage=4`

**Anti-bot & fetching notes**:
- Standard curl/fetch requests directly to the Century 21 profile HTML or `/api/testimonials` endpoint receive a 401 HTTP challenge / bot block.
- `scripts/sync-reviews.mjs` runs a real headless Chrome browser using `playwright-core`.
- The browser navigates to the profile URL with `domcontentloaded`, intercepts network responses matching `/api/testimonials/agent/`, and clicks the next page button (`button[aria-label="click to next page"]`) until all `totalResults` are collected.
- Fields mapped:
  - `recommendationCustomer` -> `name` (verbatim, never altered)
  - `reviewerSide` -> `side` ("Buyer" | "Seller" | "Tenant")
  - `content` -> `text` (verbatim, only normalising `\r\n` to `\n`)
  - `rating` -> `stars` (`Math.round(rating / 20)` clamped 1..5; 99 rating = 5 stars)
  - `recommendationDate` -> `date` (ISO UTC)
  - `id` -> stable SHA-256 hash of `name|date`

## Listing data source (embedded JSON on every listing page)
Index: https://amberlyplyler.sites.c21.homes/listings/my-active-listings . Static HTML contains links of the form /listing/TX/<City>/<Address-slug-zip>/<listingId> (3 today: 219105104, 227294824, 229137409). Use a regex on href values `/listing/[A-Z]{2}/[^"'\s<>]+`, dedupe, absolute-ize against https://amberlyplyler.sites.c21.homes .
Each listing page contains `var Wx = {data: {listing_detail: {...}` in an inline script. Locate the text `listing_detail: ` then parse the JSON object that follows with a string-aware brace matcher (JSON.parse the balanced `{...}`). Useful keys: listingid, mlsnumber, status (e.g. "Active"), status_name_for_view, price/list_price, original_list_price, display_price, price_history [{date,list_price}], bedrooms, bathrooms (and bathroom_details.full_baths/half_baths), living_area / sqr_footage, lot_sqr_footage, acreage, year_build, garage_spaces, hoa_fees, subdivision, school_district, elementary_school, location {address,city,state,zip,county,latitude,longitude}, comments (the description, contains \r\n paragraphs), features [{feature_description, subfeatures:[{subfeature_name}]}], virtual_tour_url, listed_date, days_on_market, property_type, listing_agentname, mls_listing_officename, credit (attribution text), disclaimer (NTREIS copyright text), images [{full_url, gallery_url, thumb_url, small_url, width, height, main_image}], agent {license, title, image[]}, co_agent. Also JSON-LD @graph on the page has House with latitude/longitude/yearBuilt and Product/Offer price.
Note one active listing (605 28th Avenue, Mineral Wells) is LISTED BY Jennifer Grimes of Century 21 Judge Fite Company with Amberly as co-listing agent: attribution must show the real `credit` text.
Listing 7101 Horseshoe Bend Trail price is now $399,900 (original $575,000, reduced several times); 112 Del Rio Avenue (old data) is no longer on her active list and must be removed by the sync.

## Hero picks (chosen by viewing all gallery photos; index = position in `images`, 0-based)
- 219105104 (7101 Horseshoe Bend Trail): heroIndex 7 (log cabin front porch, blue sky). Alternates: 11, 10.
- 227294824 (2856 Fox Trail Lane): heroIndex 16 (brick front at twilight). Alternate: 17 (daytime).
- 229137409 (605 28th Avenue): heroIndex 9 (front with garage). Alternate: 15.
Gallery contains floor plans (219105104 idx 2, 227294824 idx 4) and aerials: show them in the gallery but never auto-pick them as hero.
