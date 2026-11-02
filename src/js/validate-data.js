import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../');

const listingsPath = path.join(rootDir, 'src/data/listings.json');
const testimonialsPath = path.join(rootDir, 'src/data/testimonials.json');

console.log('🔍 Validating data integrity...');

if (!fs.existsSync(listingsPath)) {
  console.error(`❌ listings.json not found at: ${listingsPath}`);
  process.exit(1);
}

try {
  const listingsRaw = fs.readFileSync(listingsPath, 'utf8');
  const listings = JSON.parse(listingsRaw);

  if (!Array.isArray(listings)) {
    throw new Error('listings.json must contain a JSON array.');
  }

  const slugSet = new Set();

  listings.forEach((listing, index) => {
    const requiredFields = ['id', 'slug', 'address', 'city', 'state', 'zip', 'price'];
    for (const field of requiredFields) {
      if (listing[field] === undefined || listing[field] === null || listing[field] === '') {
        throw new Error(`Listing at index ${index} missing required field: ${field}`);
      }
    }

    if (!/^[a-z0-9-]+$/.test(listing.slug)) {
      throw new Error(`Listing at index ${index} has invalid slug: "${listing.slug}". Must be lowercase alphanumeric with hyphens.`);
    }

    if (slugSet.has(listing.slug)) {
      throw new Error(`Duplicate slug found: "${listing.slug}"`);
    }
    slugSet.add(listing.slug);

    if (typeof listing.price !== 'number' || listing.price <= 0) {
      throw new Error(`Listing at index ${index} price must be a positive number.`);
    }

    // Validate photos
    if (!Array.isArray(listing.photos) || listing.photos.length < 1) {
      throw new Error(`Listing at index ${index} must have photos array with length >= 1.`);
    }

    for (let pIdx = 0; pIdx < listing.photos.length; pIdx++) {
      const p = listing.photos[pIdx];
      if (!p.fullUrl || !p.galleryUrl || !p.thumbUrl) {
        throw new Error(`Listing at index ${index} photo ${pIdx} missing fullUrl, galleryUrl, or thumbUrl.`);
      }
    }

    // Validate backward compatibility aliases
    const aliasFields = ['image', 'c21Link', 'c21Url'];
    for (const field of aliasFields) {
      if (!listing[field]) {
        throw new Error(`Listing at index ${index} missing backward compatibility alias: ${field}`);
      }
    }

    // Check beds and baths aliases
    if (listing.beds !== undefined && listing.beds !== null && typeof listing.beds !== 'number') {
      throw new Error(`Listing at index ${index} field beds must be null or number.`);
    }
    if (listing.baths !== undefined && listing.baths !== null && typeof listing.baths !== 'number') {
      throw new Error(`Listing at index ${index} field baths must be null or number.`);
    }

    // Check other nullable attributes
    ['sqft', 'description', 'status'].forEach((field) => {
      if (listing[field] !== null && listing[field] !== undefined && typeof listing[field] !== 'number' && typeof listing[field] !== 'string') {
        throw new Error(`Listing at index ${index} field ${field} must be null or valid value.`);
      }
    });
  });

  console.log(`✅ listings.json valid: ${listings.length} listings checked.`);
} catch (err) {
  console.error('❌ listings.json validation failed:', err.message);
  process.exit(1);
}

if (fs.existsSync(testimonialsPath)) {
  try {
    const testimonialsRaw = fs.readFileSync(testimonialsPath, 'utf8');
    const testimonials = JSON.parse(testimonialsRaw);
    if (!Array.isArray(testimonials)) {
      throw new Error('testimonials.json must be an array.');
    }

    if (testimonials.length > 0) {
      testimonials.forEach((testimonial, index) => {
        if (!testimonial.name || typeof testimonial.name !== 'string' || testimonial.name.trim() === '') {
          throw new Error(`Testimonial at index ${index} missing required field: name.`);
        }
        if (!testimonial.text || typeof testimonial.text !== 'string' || testimonial.text.trim() === '') {
          throw new Error(`Testimonial at index ${index} missing required field: text.`);
        }
        if (
          typeof testimonial.stars !== 'number' ||
          !Number.isInteger(testimonial.stars) ||
          testimonial.stars < 1 ||
          testimonial.stars > 5
        ) {
          throw new Error(`Testimonial at index ${index} field stars must be an integer between 1 and 5.`);
        }
      });
    }

    console.log(`✅ testimonials.json valid: ${testimonials.length} testimonials checked.`);
  } catch (err) {
    console.error('❌ testimonials.json validation failed:', err.message);
    process.exit(1);
  }
} else {
  console.log('ℹ️ testimonials.json not found, creating empty array.');
  fs.writeFileSync(testimonialsPath, '[]\n');
}

console.log('✨ Data validation complete and passed.');
