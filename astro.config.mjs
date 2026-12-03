// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import svelte from '@astrojs/svelte';

// https://astro.build/config
export default defineConfig({
  // Todo se renderiza en el servidor (SSR) salvo que una página diga lo contrario.
  output: 'server',
  adapter: cloudflare(),
  integrations: [svelte()],
  vite: {
    build: {
      cssMinify: 'esbuild',
    },
  },
});
