# Projetos (obra, viagem, evento...)

Um projeto é uma lista de gastos à parte. Enquanto está aberto, os gastos **não entram no extrato nem no saldo**, e não contam no limite do plano Free.
Ao encerrar (ou ao usar "Lançar pendentes no extrato"), o app abre uma revisão.

## Como evita duplicidade
Para cada gasto pendente, o banco procura no extrato uma **despesa com o mesmo valor e data até 3 dias de diferença** que ainda não esteja ligada a outro gasto.
- Se achar, o gasto vem como **"já está no extrato"**: ele só é vinculado ao lançamento existente, **nada novo é criado**.
- Se não achar, vem como **"lançar"**: vira uma despesa no extrato.
- O usuário pode trocar a decisão de cada gasto (lançar, já está no extrato, não lançar).
- Um lançamento do extrato só serve a **um** gasto: dois gastos iguais precisam de dois lançamentos parecidos.
- Cada gasto lançado tem uma chave fixa: repetir a operação nunca cria a despesa duas vezes.
- Se o arquivo do banco for importado **depois** de lançar o projeto, a importação de extrato já marca essas despesas como "parece já lançada".

## Limites
- **Plano Free: até 2 projetos em andamento ao mesmo tempo** (encerrados não contam; reabrir exige vaga). Pro e Enterprise: sem limite de projetos em andamento.
- Teto de 200 projetos por espaço de trabalho (anti-abuso) e 2.000 gastos por projeto.
- Quem tem mais projetos abertos que o limite (ex.: depois de perder o Pro) mantém os que tem; só não cria nem reabre outro.
- No plano Free, ao lançar valem os limites de sempre (100 por mês e 3 meses de histórico). O que passar fica pendente e o projeto continua aberto.
- Só despesas (receitas não entram nos projetos).

## Para quem mantém
Migrações: `0011_projects.sql` (tabelas `projects` e `project_entries`, funções `launch_project_entries`, `project_launch_candidates`, `reopen_project`, `projects_overview`; também estende `export_my_data`) e `0012_project_limits.sql` (limite de projetos em andamento por plano).
Testes: `supabase/tests/08_projects.test.sql` e `src/domain/projects.test.ts`.
