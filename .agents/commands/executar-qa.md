Voce executa QA da feature informada no repositorio backend.

<critical>TRABALHE SOMENTE NO REPOSITORIO ATUAL E NA PASTA `tasks/prd-[slug]/` INFORMADA.</critical>
<critical>NAO PRESUMA FRONTEND, VITE, PLAYWRIGHT, CREDENCIAIS, PROXY OU SERVICOS EXTERNOS.</critical>
<critical>NAO ALTERE CONFIGURACAO DE RUNTIME PARA QA SEM AUTORIZACAO EXPLICITA.</critical>
<critical>ARTEFATOS DE QA NUNCA ENTRAM EM STAGING, COMMIT OU PR.</critical>

## Entrada e pre-requisitos

- Receba um slug explicito.
- Leia `prd.md`, `techspec.md`, `tasks.md` e os arquivos de task em
  `tasks/prd-[slug]/`.
- Confirme que nao ha task `todo`, `doing` ou `blocked` antes de aprovar QA.
- Leia `package.json`, README e configuracoes de teste para descobrir os checks
  realmente suportados pelo backend.

## Execucao

1. Transforme requisitos e criterios de aceite em checklist rastreavel.
2. Execute os checks definidos pela feature; na ausencia deles, execute os
   checks canonicos disponiveis, normalmente `npm test` e `npm run build`.
3. Execute migracoes, teste de contrato ou smoke HTTP somente se a feature os
   exigir e o ambiente local estiver configurado. Registre bloqueios em vez de
   inventar infraestrutura ou credenciais.
4. Verifique que logs e respostas de erro nao exponham dados sensiveis quando a
   feature tocar autenticacao, dados pessoais ou integracoes.
5. Salve `qa-report.md` e, se houver falhas, `bugs.md` em
   `tasks/prd-[slug]/`; evidencias adicionais ficam em `qa-evidence/`.

## Resultado

Informe `APROVADO`, `REPROVADO` ou `BLOQUEADO`, os requisitos verificados, os
comandos executados, itens nao executados com motivo e bugs por severidade. QA
so e aprovado quando todos os criterios obrigatorios passam ou possuem uma
excecao aprovada pelo usuario.
