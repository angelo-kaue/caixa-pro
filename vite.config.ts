import { defineConfig, type Plugin } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/** Preenche o endereço do site nas tags de prévia (precisa ser absoluto). Na Netlify vem de URL; ou defina VITE_SITE_URL. */
function siteUrl(): Plugin {
  return {
    name: 'site-url',
    transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', (process.env.VITE_SITE_URL ?? process.env.URL ?? '').replace(/\/$/, '')),
  };
}

/** Conecta ao Supabase já no início do carregamento (economiza o tempo do primeiro contato). Sem a variável, remove a linha. */
function supabasePreconnect(supabaseUrl: string): Plugin {
  return {
    name: 'supabase-preconnect',
    transformIndexHtml: (html) => {
      const origin = /^https:\/\/[^/\s]+$/.test(supabaseUrl.replace(/\/$/, '')) ? supabaseUrl.replace(/\/$/, '') : '';
      return origin ? html.replaceAll('__SUPABASE_URL__', origin) : html.replace(/\s*<link rel="preconnect" href="__SUPABASE_URL__"[^>]*>/, '');
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), siteUrl(), supabasePreconnect(process.env.VITE_SUPABASE_URL ?? loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL ?? '')],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}', 'supabase/functions/**/*.test.ts'] },
}));
