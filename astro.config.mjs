import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

const rawSite = process.env.SITE_URL?.trim();
const site = rawSite && /^https?:\/\//i.test(rawSite) ? rawSite.replace(/\/+$/, '') : undefined;

export default defineConfig({
  ...(site ? { site } : {}),
  output: 'static',
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
});
