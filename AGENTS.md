# Escopo do repositório

- Este repositório contém somente o fluxo de planejamento e skills do MeuPet. Não há `package.json`, código-fonte, CI, nem comandos de build/teste para executar.
- `backend/` é uma entrega planejada, ainda inexistente, definida em `tasks/prd-backend-local-nodejs/`. Não invente comandos, dependências ou arquivos de implementação antes de criar a task correspondente.

# Artefatos de planejamento

- Cada feature fica em `tasks/prd-[slug]/`: `prd.md` define o quê/por quê; `techspec.md` define a abordagem técnica; `tasks.md` ordena as entregas; `[num]_task.md` detalha uma entrega.
- Para criar novos artefatos, parta de `templates/{prd,techspec,tasks,task}-template.md`; os documentos já em `tasks/` são exemplos legados e não seguem integralmente os templates atuais.
- As instruções específicas dos fluxos estão em `.agents/commands/`: `create_prd.md`, `create_techspec.md`, `create_tasks.md`, `execute_task.md` e `orquestrar-tasks.md`. Leia a instrução do fluxo antes de alterá-lo.
- `orquestrar-tasks.md` exige frontmatter de status nos `[num]_task.md` e uma tabela de status em `tasks.md`; os artefatos legados não satisfazem esse contrato. Não orquestre-os sem primeiro alinhá-los ao template ou obter orientação do usuário.
- `tasks/`, `templates/` e o `memory.md` de uma orquestração são artefatos de planejamento: não os inclua em staging, commit ou PR durante a execução de tasks.

# Skills

- Antes de implementar ou revisar, carregue apenas as skills aplicáveis em `.agents/skills/<nome>/SKILL.md`.
- Para backend HTTP Node/TypeScript, use `express-rest-http`, `repo-folder-structure`, `nodejs-typescript-conventions` e `code-standards-en`; para Vitest, use `vitest-testing`.
- Para uso de bibliotecas, frameworks ou APIs externas, siga `context7`; resolva primeiro o ID com `ctx7 library`, depois consulte com `ctx7 docs`.
- Para interfaces React/Tailwind, use `react-frontend-conventions`; para decisões de UI/UX, use `ui-ux-pro-max`.

# Planos aceitos

- Após o usuário aceitar um plano, registre-o em `.codex/plans/[timestamp]-[plan-slug].md`. Atualize esse arquivo se o plano aceito mudar.
