import { ChevronDown } from 'lucide-react';

const items = [
  {
    q: 'O CaixaPro é um software contábil?',
    a: 'Não. Ele organiza suas receitas e despesas para você ter clareza financeira. Não substitui contador nem faz apuração de impostos.',
  },
  {
    q: 'Ele se conecta ao meu banco?',
    a: 'Não há conexão automática com o banco. Você pode importar o extrato (arquivo CSV ou OFX que o seu banco gera), revisar e confirmar; o CaixaPro avisa o que parece já estar registrado para não duplicar. O saldo exibido é o saldo registrado nos lançamentos e pode diferir do saldo real da sua conta.',
  },
  {
    q: 'Posso acompanhar os gastos de uma obra ou de uma viagem?',
    a: 'Sim, em Projetos. Você registra os gastos à parte, vê o total e a média por dia (e o orçamento, se definir um) e, ao encerrar, escolhe o que lançar no extrato. O que já estiver no extrato é vinculado, não duplicado. O plano Free permite 2 projetos em andamento ao mesmo tempo.',
  },
  {
    q: 'Como funcionam os lembretes?',
    a: 'São opcionais: você ativa em Minha conta, em cada aparelho. O CaixaPro envia até 3 avisos por dia para registrar seus gastos e só avisa se você ainda não lançou nada no dia. No iPhone, é preciso instalar o CaixaPro na tela de início antes.',
  },
  {
    q: 'Posso separar finanças pessoais e do negócio?',
    a: 'Sim. Ao começar, você escolhe o tipo do espaço de trabalho. Movimentações pessoais e empresariais não se misturam.',
  },
  {
    q: 'O registro inteligente usa inteligência artificial?',
    a: 'Hoje ele usa regras e palavras-chave em português para sugerir valor, tipo e categoria. Você pode corrigir a sugestão e o CaixaPro lembra sua preferência.',
  },
  {
    q: 'Meus dados ficam isolados dos de outras pessoas?',
    a: 'Cada conta acessa apenas os dados do seu próprio espaço de trabalho, e essa regra é aplicada no banco de dados, não só na interface.',
  },
  {
    q: 'Posso usar no celular como um aplicativo?',
    a: 'Sim. O CaixaPro funciona no navegador do celular e pode ser adicionado à tela inicial: no iPhone, pelo Safari (Compartilhar, Adicionar à Tela de Início); no Android, pelo Chrome (três pontinhos, Instalar app). Ele abre em tela cheia, mas não é baixado de uma loja de aplicativos.',
  },
  {
    q: 'Preciso de cartão de crédito para usar o Free?',
    a: 'Não. O cadastro pede apenas e-mail e senha.',
  },
];

export function Faq() {
  return (
    <section id="faq" className="py-20">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-[0.8fr_1.2fr]">
        <h2 className="text-h1">Perguntas frequentes</h2>
        <div className="divide-y divide-line border-y border-line">
          {items.map((i) => (
            <details key={i.q} className="group py-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                {i.q}
                <ChevronDown size={18} className="shrink-0 text-mute transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="pb-4 pr-8 text-sm leading-relaxed text-mute">{i.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
