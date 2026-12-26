import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths, so the build works from any folder or host
  plugins: [
    tailwindcss(),
    {
      // Vite marks its tags crossorigin, which sandboxed hosts can refuse for same-site files.
      name: 'plain-asset-tags',
      enforce: 'post',
      transformIndexHtml: (html) => html.replaceAll(' crossorigin', ''),
    },
  ],
  build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
