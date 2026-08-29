# MeuPet Backend Local

Serviço HTTP local do MeuPet. Requer Node.js 20.19 ou superior e um diretório gravável para SQLite e mídias.

```bash
npm install
npm run db:generate
npm run dev
```

`npm run dev` aplica a migração inicial antes de iniciar o servidor. Copie `.env.example` para `.env` apenas para personalizar banco, diretório de mídias, host ou porta.

O health check está em `http://127.0.0.1:3000/api/v1/health`, o documento OpenAPI em `http://127.0.0.1:3000/documentation/json` e a Swagger UI em `http://127.0.0.1:3000/documentation/`.

Comandos disponíveis: `npm run build`, `npm test`, `npm run db:migrate` e `npm run db:migrate:deploy`.

Para integrar clientes mobile, consulte `docs/mobile-api-integration.md`. A fonte contratual navegável é a Swagger UI em `/documentation/`, e o OpenAPI JSON está em `/documentation/json`.

## Validação local

```bash
npm run build
npm test
```

`npm test` executa unidades, integração contra SQLite temporário e uma jornada E2E que inicia um processo Node.js local. A jornada valida OpenAPI/Swagger UI, demo/reset, telemetria consentida, onboarding, pet, lembrete, histórico, exclusão e redação de logs.
