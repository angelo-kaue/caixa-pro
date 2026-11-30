import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LandingPage } from '@/pages/LandingPage';

function render(): string {
  return renderToString(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe('landing page', () => {
  const html = render();

  it('renderiza as seções principais', () => {
    for (const text of ['Controle seu dinheiro', 'Funcionalidades', 'Planos', 'Perguntas frequentes', 'Começar grátis']) {
      expect(html).toContain(text);
    }
  });

  it('apresenta os recursos atuais do app', () => {
    expect(html).toContain('Importe o extrato do banco');
    expect(html).toContain('Projetos: obra, viagem, evento');
    expect(html).toContain('Lembretes para registrar');
  });

  it('as respostas das perguntas frequentes batem com o produto', () => {
    // Não existe conexão automática com o banco, mas existe importação de extrato.
    expect(html).toContain('Não há conexão automática com o banco');
    expect(html).toContain('CSV ou OFX');
    // Limite do Free para projetos citado na resposta vem do catálogo de planos.
    expect(html).toContain('O plano Free permite 2 projetos em andamento');
  });

  it('não repete textos antigos', () => {
    expect(html).not.toContain('chegam por etapas');
    expect(html).not.toContain('Ele se conecta ao meu banco?</summary><p');
  });
});
