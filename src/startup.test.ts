import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = (f: string) => readFileSync(resolve(__dirname, '..', f), 'utf8');

describe('abertura rápida do app', () => {
  const html = root('index.html');

  it('não depende de arquivos do Google para desenhar a primeira tela', () => {
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).not.toContain('fonts.gstatic.com');
    expect(root('netlify.toml')).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });

  it('mostra uma tela de abertura imediata, antes do JavaScript carregar', () => {
    expect(html).toContain('id="splash"');
    expect(html).toMatch(/<div id="root">\s*<div id="splash"/);
    // sem JavaScript embutido (a CSP não permite): só estilo
    expect(html).not.toMatch(/<script(?![^>]*src=)[^>]*>/);
  });

  it('conecta ao Supabase antecipadamente (o endereço entra na hora do build)', () => {
    expect(html).toContain('rel="preconnect" href="__SUPABASE_URL__"');
  });

  it('a fonte vem do próprio site', () => {
    expect(root('src/main.tsx')).toContain("@fontsource-variable/manrope");
    expect(root('tailwind.config.js')).toContain('Manrope Variable');
  });
});
