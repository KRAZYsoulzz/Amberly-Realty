import { resolve } from 'node:path';
import fs from 'node:fs';
import { defineConfig, loadEnv } from 'vite';

function getHtmlInputs() {
  const inputs = {
    main: resolve(__dirname, 'index.html'),
    about: resolve(__dirname, 'about.html'),
    listings: resolve(__dirname, 'listings.html'),
    calculator: resolve(__dirname, 'calculator.html'),
    contact: resolve(__dirname, 'contact.html'),
    crm: resolve(__dirname, 'crm.html'),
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

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const supabaseUrl = String(env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseKey = String(
    env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
  ).trim();
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const defaultBuildVersion = `1.0.${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
  const appVersion = String(
    process.env.HOMEWARD_OTA_VERSION || env.HOMEWARD_OTA_VERSION || defaultBuildVersion,
  ).trim();

  const fcmEnabled = fs.existsSync(resolve(__dirname, 'android/app/google-services.json'));

  return {
    root: '.',
    publicDir: 'public',
    define: {
      __HOMEWARD_APP_VERSION__: JSON.stringify(appVersion),
      __HOMEWARD_FCM_ENABLED__: JSON.stringify(fcmEnabled),
    },
    plugins: [
      {
        name: 'amberly-crm-supabase-env-guard',
        buildStart() {
          if (command === 'build' && (!supabaseUrl || !supabaseKey)) {
            const msg =
              '[AMBERLY CRM BUILD NOTICE] VITE_SUPABASE_URL and/or VITE_SUPABASE_ANON_KEY are not set in .env or build environment. ' +
              'Production lead forms require Supabase credentials to persist leads remotely (no silent local-only mode). ' +
              'Copy .env.example to .env or configure VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY in your deployment environment.';
            console.warn(`\n⚠️  ${msg}\n`);
            if (process.env.REQUIRE_SUPABASE_ENV === '1') {
              throw new Error(msg);
            }
          }
        },
      },
      {
        name: 'amberly-crm-clean-route',
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (req.url && /^\/crm(?:\/)?(?:\?.*)?$/.test(req.url)) {
              req.url = req.url.replace(/^\/crm(?:\/)?/, '/crm.html');
            }
            next();
          });
        },
        configurePreviewServer(server) {
          server.middlewares.use((req, _res, next) => {
            if (req.url && /^\/crm(?:\/)?(?:\?.*)?$/.test(req.url)) {
              req.url = req.url.replace(/^\/crm(?:\/)?/, '/crm.html');
            }
            next();
          });
        },
      },
    ],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: getHtmlInputs(),
      },
    },
  };
});
