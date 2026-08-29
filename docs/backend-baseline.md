# Baseline do backend — estabilização

Data: 2026-08-14  
Branch: `estable-backend`  
Commit inicial: `989a19d` (`feat: initial commit`)

## Validação reproduzível

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Typecheck/build | `npm run build` | passou |
| Suíte completa | `npm test` | passou após a estabilização; inclui unitária, integração e E2E |
| Geração Prisma | `DATABASE_URL=file:/tmp/meupet-baseline.db npm run db:generate` | passou |
| Migrações | `DATABASE_URL=file:/tmp/meupet-baseline.db npm run db:migrate:deploy` | passou; seis migrações aplicadas em SQLite temporário |
| Lint | não há script `lint` em `package.json` | ausente |
| Typecheck dedicado | não há script `typecheck`; coberto por `npm run build` | ausente como script |
| Integração/e2e dedicados | não há scripts `test:integration`/`test:e2e` | cobertos pela suíte `npm test` |
| OpenAPI validate | não há script | validação histórica via `tests/e2e/local-api.test.ts` |

### Configuração local

Quando `workingDirectory` é informado explicitamente, `createServerConfig` deriva o SQLite de `data/meupet.db` nesse diretório. O `DATABASE_URL` do ambiente continua sendo respeitado para a configuração padrão do processo, permitindo deploys e testes com banco temporário sem contaminar fixtures locais.

## Inventário atual

### Persistência Prisma/SQLite

O schema contém `BackendMetadata`, `Account`, `Pet`, `Reminder`, `NotificationHistory`, `PetPhoto`, `VaccineRecord`, `MedicationRecord`, `WeightRecord`, `SupportContact`, `SupportContactPet`, `Session`, `TelemetryEvent` e `MediaCleanupPending`. `Account` possui sessões, pets, contatos, lembretes e telemetria; exclusões de conta e pet usam `onDelete: Cascade`. Não existem `version`, `deletedAt`, tombstones, `ChangeLog`, `SyncOperation`, `InstallationSequence`, `RoutineActivity`, `RoutineCompletion` ou entitlement/plano.

Migrações presentes: `20260808000000_initial_backend`, `20260808010000_accounts_and_sessions`, `20260808020000_pets_health_contacts`, `20260808030000_reminders`, `20260808040000_demo_telemetry_account_deletion` e `20260808050000_renewable_sessions`.

### Casos de uso e camadas

As interfaces HTTP Fastify (`src/interfaces/http`) chamam serviços de aplicação (`AccountService`, `AccountLifecycleService`, `DemoService`, `PetService`, `ReminderService`, `TelemetryService`), que usam portas em `src/application/*-ports.ts`; adaptadores Prisma ficam em `src/infra/persistence`. A posse é verificada por `accountId` nos repositórios, sem camada de sincronização.

### Rotas e contrato atual

- Saúde: `GET /api/v1/health`.
- Auth/conta: register, demo, login, refresh, logout, me, leitura/edição de account, onboarding complete/viewed e consent.
- Ciclo de vida: `DELETE /api/v1/account` com confirmação `DELETE`.
- Demo/telemetria: reset, eventos e resumo.
- Pets: CRUD, fotos, contatos e CRUD de vacinas, medicamentos e pesos.
- Lembretes: prepare, CRUD, activate/deactivate e histórico.

O OpenAPI é gerado pelo `@fastify/swagger` e exposto em `/documentation/json` e `/documentation/`. O envelope atual usa `AUTHENTICATION_ERROR`, `AUTHORIZATION_ERROR`, `CONFLICT_ERROR`, `NOT_FOUND_ERROR`, `OWNERSHIP_ERROR` e `VALIDATION_ERROR`; ainda não há os códigos de sync/limite previstos no plano.

### Autenticação, sessões, limite e exclusões

Access tokens opacos têm validade de 15 minutos; refresh tokens opacos têm validade de 30 dias, são armazenados somente como SHA-256 e rotacionados transacionalmente. Reutilização/expiração revoga a família e a resposta informa `offlineUntil`. O plano de dois pets é persistido por conta, com transação de criação; `PET_LIMIT_REACHED` retorna `maxPets` e `activePetCount` em `data`. Pets removidos são tombstones (`deletedAt`) e deixam de aparecer em listagens, enquanto registros históricos permanecem no banco para preservar a trilha; o arquivo de foto é removido fisicamente.

## Lacunas para as próximas tarefas

Priorizar contrato OpenAPI/fixtures antes de alterar schema; depois introduzir entitlement e campos de versão/tombstone, executor idempotente, sequência por instalação, `ChangeLog`, rotinas e refresh com `offlineUntil`, mantendo as rotas listadas compatíveis.
