import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // injectManifest: SW próprio (src/sw.ts) — necessário para o handler POST
      // do Web Share Target (recebe o boleto compartilhado). O plugin injeta a
      // lista de precache em self.__WB_MANIFEST.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false, // registramos manualmente em main.tsx (virtual:pwa-register)
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Meus Gastos',
        short_name: 'Gastos',
        description: 'Controle seus gastos, metas e orçamentos — com um consultor financeiro por IA.',
        lang: 'pt-BR',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b0e17',
        theme_color: '#0b0e17',
        categories: ['finance'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Compartilhar boleto (imagem/PDF) ou texto (linha digitável) PARA o app.
        // O SW intercepta o POST em /compartilhar, guarda o payload e redireciona
        // para a rota GET /compartilhar, que abre "Adicionar gasto".
        share_target: {
          action: '/compartilhar',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              { name: 'arquivo', accept: ['image/*', 'application/pdf'] },
            ],
          },
        },
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
      devOptions: {
        // SW desligado no `npm run dev` (evita cache atrapalhar o HMR). Para testar
        // o PWA/share-target, use `npm run build && npm run preview`.
        enabled: false,
        type: 'module',
      },
    }),
  ],
})
