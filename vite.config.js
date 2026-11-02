import { resolve } from 'node:path';
import fs from 'node:fs';
import { defineConfig } from 'vite';

function getHtmlInputs() {
  const inputs = {
    main: resolve(__dirname, 'index.html'),
    about: resolve(__dirname, 'about.html'),
    listings: resolve(__dirname, 'listings.html'),
    calculator: resolve(__dirname, 'calculator.html'),
    contact: resolve(__dirname, 'contact.html'),
  };

  const listingsDir = resolve(__dirname, 'listings');
  if (fs.existsSync(listingsDir)) {
    const subdirs = fs.readdirSync(listingsDir, { withFileTypes: true });
    for (const subdir of subdirs) {
      if (subdir.isDirectory()) {
        const listingIndex = resolve(listingsDir, subdir.name, 'index.html');
        if (fs.existsSync(listingIndex)) {
          inputs[`listing-${subdir.name}`] = listingIndex;
        }
      }
    }
  }

  return inputs;
}

export default defineConfig({
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: getHtmlInputs(),
    },
  },
});
