# Integracao Da API Mobile

Esta referencia resume o contrato para o aplicativo mobile. O documento OpenAPI e a fonte de verdade para schemas e respostas atualizadas:

- Swagger UI: `http://<host>:<port>/documentation/`
- OpenAPI JSON: `http://<host>:<port>/documentation/json`
- Health check: `GET http://<host>:<port>/api/v1/health`

A resposta do health é `{ "status": "ok", "version": "<versão>" }`. Em homologação e produção, `version` corresponde ao SHA da imagem implantada; em desenvolvimento local, o fallback é `local-development`. `APP_VERSION` é obrigatório nos ambientes implantados.

Com a configuracao padrao, o servidor local usa `http://127.0.0.1:3000`. Um emulador Android nao acessa o `localhost` da maquina hospedeira: use `http://10.0.2.2:3000` no emulador oficial. Em dispositivo fisico, use o IP LAN da maquina e configure `HOST=0.0.0.0` ao iniciar o backend.

## Ambiente Local E Release

1. Para expor o servidor na rede local de desenvolvimento, configure `.env` com `HOST=0.0.0.0` e `PORT=3000`, depois execute `npm run dev`.
2. No emulador Android oficial, configure a base URL como `http://10.0.2.2:3000/api/v1`.
3. Em dispositivo fisico, mantenha celular e maquina na mesma LAN e use `http://<ip-lan-da-maquina>:3000/api/v1`. Firewall e isolamento de clientes da rede podem bloquear o acesso.
4. HTTP local e permitido somente em desenvolvimento. Builds de release devem usar uma origem HTTPS confiavel; este backend local nao fornece certificados nem termino TLS de producao.

## Convencoes

- Todas as rotas usam o prefixo `/api/v1`. As requisicoes usam JSON, exceto envio ou substituicao de foto, que usa `multipart/form-data`.
- Datas usam ISO 8601 em UTC, por exemplo: `2026-08-08T15:30:00.000Z`.
- Rotas protegidas exigem `Authorization: Bearer <accessToken>`, ou `Bearer <token>` quando a sessao veio de `POST /auth/demo`.
- Guarde os tokens apenas em armazenamento seguro do dispositivo. Eles sao retornados somente no registro, login, renovacao e criacao de sessao demo.
- Recursos de outra conta retornam `404`; o app nao deve interpretar esse status como permissao para tentar outro identificador.
- `204 No Content` nao possui corpo de resposta.
- Operacoes sem corpo (`POST /demo/reset`, `POST /reminders/:id/activate`, `POST /reminders/:id/deactivate`, `DELETE` de contatos, saude, lembretes e foto) aceitam requisicao sem payload mesmo quando o cliente envia `Content-Type: application/json`.

## Erros

Erros usam o mesmo envelope, sem stack trace ou dados sensiveis:

```json
{
  "code": "VALIDATION_ERROR",
  "message": "Informe uma data e hora futuras.",
  "details": [
    { "field": "triggerAt", "message": "deve seguir o formato date-time" }
  ]
}
```

Os codigos esperados sao `400` para requisição malformada ou cursor inválido; um cursor expirado é uma resposta `200` com `rebuildRequired`, `401` para sessao ausente/invalida, `403` para acao nao autorizada, `404` para recurso inexistente ou de outra conta, `409` para conflito ou limite global (`PET_LIMIT_REACHED`) e `422` para validacao de dados ou regra de negocio. Erros de limite incluem `data.maxPets` e `data.activePetCount`; não use texto livre para implementar regras no cliente.

## Sincronizacao Canonica

O contrato de sincronização possui um único formato, publicado em `/documentation/json`. As rotas protegidas usam `Authorization: Bearer`:

- `POST /api/v1/sync/mutations` recebe `{ "mutations": [...] }`, com `installationId`, `sequence` consecutiva, `operationId` único por instalação e um comando discriminado por `type`.
- `GET /api/v1/sync/changes?cursor=<cursor>&limit=<limit>` retorna a página incremental da conta autenticada; `limit` varia de 1 a 100.

Os comandos publicados são `CREATE_PET`, `UPDATE_PET`, `DELETE_PET`, `CREATE_REMINDER`, `UPDATE_REMINDER`, `DELETE_REMINDER`, `CREATE_ROUTINE_ACTIVITY`, `UPDATE_ROUTINE_ACTIVITY`, `DELETE_ROUTINE_ACTIVITY` e `COMPLETE_ROUTINE_ACTIVITY`. Cada comando exige os campos definidos no schema discriminado do documento OpenAPI; alterações e exclusões exigem `resourceId` e `baseVersion`. Uma criação válida retorna `200` com resultado `APPLIED` e também publica a alteração no feed. Reenvio do mesmo `operationId` e conteúdo retorna `DUPLICATE`; uma sequência não contígua retorna resultado `REJECTED` com `MUTATION_INVALID`.

O pull é incremental e seguro para repetição: envie o `nextCursor` recebido na página seguinte. O cursor é opaco e vinculado à conta autenticada; repetir a mesma consulta retorna a mesma página enquanto o histórico estiver disponível. Se a retenção futura tornar o cursor irrecuperável, o servidor responde `200` com `changes: []`, `nextCursor: null` e `rebuildRequired: true`; descarte o cursor, reconstrua o estado pelos recursos da conta e só então inicie um novo pull. Mudanças de exclusão permanecem no feed como tombstones por no mínimo 90 dias.

Erros de regra de domínio permanecem no resultado individual do lote (`NOT_FOUND_ERROR`, `VERSION_CONFLICT`, `VALIDATION_ERROR` ou `PET_LIMIT_REACHED`). Falhas inesperadas do servidor interrompem o lote e retornam somente `500` com `INTERNAL_ERROR`; detalhes internos nunca fazem parte da resposta.

## Autenticacao E Conta

| Metodo e rota | Autenticacao | Corpo | Resposta principal |
| --- | --- | --- | --- |
| `POST /auth/register` | Nao | `{ "email", "name", "password" }` | `201` com conta e tokens |
| `POST /auth/login` | Nao | `{ "email", "password" }` | `200` com conta e tokens |
| `POST /auth/demo` | Nao | - | `201` com conta demo e `token` |
| `POST /auth/refresh` | Nao | `{ "refreshToken" }` | `200` com novo par de tokens |
| `POST /auth/logout` | Bearer | - | `200` com mensagem |
| `GET /auth/me` | Bearer | - | `200` com conta |
| `GET /account` | Bearer | - | `200` com conta |
| `PATCH /account` | Bearer | campos alterados de perfil | `200` com conta |
| `POST /account/onboarding/complete` | Bearer | - | `200` com conta |
| `POST /account/onboarding/viewed` | Bearer | - | `204` |
| `PATCH /account/consent` | Bearer | `{ "telemetryConsent": true }` | `200` com conta |
| `DELETE /account` | Bearer | `{ "confirmation": "DELETE" }` | `200` com mensagem |

`password` possui entre 8 e 128 caracteres. No cadastro, `name` e obrigatorio. Em `PATCH /account`, envie pelo menos um dos campos opcionais: `email`, `name`, `darkMode` ou `notificationsEnabled`.

Uma resposta de sessao tem este formato:

```json
{
  "accessToken": "token-opaco-de-curta-duracao",
  "refreshToken": "token-opaco-rotativo",
  "accessTokenExpiresAt": "2026-08-08T10:15:00.000Z",
  "refreshTokenExpiresAt": "2026-09-07T10:00:00.000Z",
  "offlineUntil": "2026-09-07T10:00:00.000Z",
  "account": {
    "id": "uuid",
    "email": "tutor@example.com",
    "name": "Ana",
    "photoPath": null,
    "darkMode": false,
    "notificationsEnabled": true,
    "telemetryConsent": false,
    "onboardingCompleted": false,
    "isDemo": false
  }
}
```

`offlineUntil` é calculado pelo servidor e representa a janela de política local de 30 dias; ele não autoriza mutações offline. Quando o refresh expira, é revogado ou é reutilizado, `POST /auth/refresh` responde `401` com `SESSION_EXPIRED` e a mensagem `A sessão expirou; faça login novamente.`.

`POST /auth/demo` usa um contrato separado e nao implementa refresh: retorna `account`, `token` e `tokenExpiresAt`. Se qualquer rota protegida responder `401`, descarte esse token e exija novo login demo.

## Pets, Saude E Contatos

Todas as rotas deste grupo exigem Bearer token.

| Recurso | Rotas |
| --- | --- |
| Pets | `GET/POST /pets`, `GET/PATCH/DELETE /pets/:petId` |
| Foto | `POST/PUT/GET/DELETE /pets/:petId/photo` |
| Vacinas | `GET/POST /pets/:petId/health/vaccines`, `PATCH/DELETE /pets/:petId/health/vaccines/:recordId` |
| Medicamentos | `GET/POST /pets/:petId/health/medications`, `PATCH/DELETE /pets/:petId/health/medications/:recordId` |
| Pesagens | `GET/POST /pets/:petId/health/weights`, `PATCH/DELETE /pets/:petId/health/weights/:recordId` |
| Contatos | `GET/POST /contacts`, `PATCH/DELETE /contacts/:contactId` |

### Corpos De Criacao

```json
// POST /pets
{ "name": "Luna", "species": "DOG", "breed": "SRD", "birthDate": "2022-01-01T00:00:00.000Z" }

// POST /pets/:petId/health/vaccines
{ "name": "Antirrabica", "appliedAt": "2026-08-01T10:00:00.000Z", "nextAppliedAt": null, "notes": null }

// POST /pets/:petId/health/medications
{ "name": "Medicamento", "startedAt": "2026-08-01T10:00:00.000Z", "time": "08:30", "recurrence": "DAILY", "dosage": "1 comprimido" }

// POST /pets/:petId/health/weights
{ "value": 8.4, "unit": "kg", "measuredAt": "2026-08-01T10:00:00.000Z" }

// POST /contacts
{ "name": "Clinica Central", "category": "CLINIC", "phone": "+55 11 99999-9999", "petIds": ["pet-uuid"] }
```

Valores permitidos: `species` e `DOG` ou `CAT`; `recurrence` e `ONCE`, `DAILY` ou `WEEKDAYS`; `category` e `VETERINARIAN`, `CLINIC` ou `PET_SHOP`. A conta pode criar no maximo dois pets. Para excluir um pet, envie `{ "confirmation": "DELETE" }`.

Para foto, envie `multipart/form-data` com os campos obrigatorios `file` (binario) e `altText` (texto). O arquivo deve ser uma imagem `image/jpeg`, `image/png` ou `image/webp` valida e tem limite de 5 MiB (5 * 1024 * 1024 bytes). `GET /pets/:petId/photo` devolve o binario com o `Content-Type` original. A exclusão de pet é lógica para sincronização (`deletedAt`); o pet deixa de ser retornado como ativo, seus registros históricos não são apagados e a mídia privada é removida.

### Fixture De Conta Isolada

Os testes de contrato criam uma conta nova em um banco SQLite temporario para cada cenario. O cadastro e o token retornado sao usados somente naquele cenario; nenhuma credencial fixa ou conta compartilhada e usada. Para reproduzir a jornada mobile, execute `npm test -- tests/integration/pet-routes.test.ts tests/integration/http-app.test.ts`.

### Reproducao Local Da Atividade De Rotina

Use dados sintéticos e uma conta isolada para reproduzir a jornada que antes falhava com HTTP 500:

1. Execute `npm run db:migrate:deploy` e `npm run dev` (ou `npm test -- tests/integration/routine-sync.test.ts` para a reprodução automatizada).
2. Crie uma conta demo em `POST /api/v1/auth/demo` e use o `token` retornado como Bearer.
3. Crie um pet sintético com `POST /api/v1/pets`, depois envie `CREATE_ROUTINE_ACTIVITY` em `POST /api/v1/sync/mutations` usando `operationId` e `sequence` novos.
4. Confirme `200` e `results[0].outcome = APPLIED`; repita a mesma operação para verificar `DUPLICATE`.
5. Consulte `GET /api/v1/sync/changes` e avance usando `nextCursor`. Não use tokens, e-mails ou dados reais nas fixtures ou nos registros de suporte.

## Lembretes E Notificacoes

| Metodo e rota | Finalidade |
| --- | --- |
| `POST /reminders/prepare` | Carrega dados de uma vacina ou medicamento antes da confirmacao |
| `GET /reminders?active=true&sourceType=VACCINE` | Lista lembretes; ambos os filtros sao opcionais |
| `POST /reminders` | Confirma a criacao de um lembrete |
| `GET/PATCH/DELETE /reminders/:reminderId` | Consulta, altera ou exclui um lembrete |
| `POST /reminders/:reminderId/activate` | Ativa o lembrete |
| `POST /reminders/:reminderId/deactivate` | Desativa o lembrete |
| `GET /reminders/:reminderId/history` | Lista o historico local de ocorrencias |

Exemplo de lembrete personalizado:

```json
{
  "petId": "pet-uuid",
  "sourceType": "CUSTOM",
  "subject": "Dar banho",
  "triggerAt": "2026-08-10T14:00:00.000Z",
  "recurrence": "WEEKDAYS"
}
```

Para origem de vacina ou medicamento, use `sourceType` igual a `VACCINE` ou `MEDICATION` e envie tambem `sourceId`. A preparacao recebe `{ "sourceType": "VACCINE", "sourceId": "registro-uuid" }`.

Respostas de lembrete possuem `state` e `scheduleGuidance`. Estados: `EXACT`, `INEXACT`, `NOTIFICATION_DENIED` e `FAILED`. Mostre `scheduleGuidance` diretamente para explicar o estado ao tutor.

## Demo E Telemetria

| Metodo e rota | Regra |
| --- | --- |
| `POST /demo/reset` | Disponivel somente para uma conta demo autenticada; restaura apenas seus dados sinteticos e retorna `account` e `scenarioRevision: "1"` |
| `POST /telemetry/events` | Exige consentimento ativo e aceita somente `type` e `operation` allowlisted; retorna `204` |
| `GET /telemetry/summary` | Exige consentimento de telemetria ativo; retorna `completionRate`, `completedSteps` e `totalSteps` |

O app registra a visualizacao do onboarding com `POST /account/onboarding/viewed`. Para eventos explicitos, envie um par allowlisted, por exemplo `{ "type": "ONBOARDING_VIEWED", "operation": "ACCOUNT_ONBOARDING" }`. Nenhum endpoint de telemetria aceita conteudo livre do tutor, PII, tokens, IDs de pets, fotos ou dados de saude.

## Fluxo Recomendado

1. Verifique `GET /health` no inicio do ambiente local.
2. Crie uma conta com `POST /auth/register` ou use `POST /auth/demo` durante desenvolvimento.
3. Envie o token da sessao como Bearer nas rotas protegidas. Para register/login, quando o `accessToken` expirar, troque o `refreshToken` uma unica vez em `POST /auth/refresh`; para demo, nao tente refresh e exija novo login ao receber `401`.
4. Consulte `GET /account`; envie `POST /account/onboarding/viewed` e, ao concluir, `POST /account/onboarding/complete`.
5. Cadastre o primeiro pet com `POST /pets` e crie os dados de saude necessarios.
6. Crie lembretes manualmente ou use `POST /reminders/prepare` antes de confirmar uma origem de saude.
7. Limpe os tokens locais quando `POST /auth/logout` ou `DELETE /account` retornarem sucesso.

## Responsabilidades Do Android

- O backend confirma a persistencia do lembrete e devolve `scheduleGuidance`; somente apos essa confirmacao o Android agenda a notificacao local.
- Permissao de notificacao, `AlarmManager`, reagendamento apos reinicializacao e falhas locais de agendamento pertencem ao Android e nao alteram a autoridade do backend sobre o lembrete.
- Ao receber `401`, o app pode tentar uma unica renovacao com `POST /auth/refresh`. Se ela falhar, deve descartar a sessao local e exigir novo login.
- O logout deve limpar os tokens do armazenamento seguro. Nao envie tokens, PII, IDs de pets, fotos, dados de saude ou texto livre em telemetria.
