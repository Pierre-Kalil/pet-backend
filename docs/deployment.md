# Deploy na VPS

Este runbook prepara uma VPS única para os ambientes `staging` e `production`.
O Caddy é o único serviço com portas publicadas no host; as APIs ficam somente
nas redes Docker privadas de seus respectivos projetos.

## Pré-requisitos

- Docker Engine e o plugin Docker Compose instalados e atualizados.
- DNS `staging.<domínio>` e `api.<domínio>` apontando para o IP da VPS.
- Portas TCP 80 e 443 liberadas; SSH permitido somente às redes administrativas.
- Acesso ao GHCR com token de leitura restrito ao pacote do MeuPet.

## Preparar usuário e diretórios

Execute como `root` (substitua `deploy` se necessário):

```sh
adduser --disabled-password --gecos '' deploy
usermod --append --groups docker deploy
install -d -o deploy -g deploy -m 0750 /opt/meupet
install -d -o deploy -g deploy -m 0750 /opt/meupet/caddy
install -d -o root -g deploy -m 0750 /etc/meupet
```

Instale no host apenas os arquivos versionados `compose*.yaml`,
`infra/caddy/Caddyfile` e `infra/caddy/compose.yaml`. Não copie `.env`, tokens,
chaves SSH ou arquivos de banco para o repositório.

## Configuração fora do Git

Crie os arquivos como `root`, com modo `0640` e grupo `deploy`:

```sh
install -o root -g deploy -m 0640 /dev/null /etc/meupet/staging.env
install -o root -g deploy -m 0640 /dev/null /etc/meupet/production.env
install -o root -g deploy -m 0640 /dev/null /etc/meupet/caddy.env
```

Cada arquivo contém somente o seu ambiente. `staging.env` e `production.env`
devem definir `APP_VERSION` durante o deploy e podem conter `DATABASE_URL`,
`MEDIA_DIRECTORY` e demais configurações privadas. `caddy.env` define
`MEUPET_STAGING_DOMAIN` e `MEUPET_PRODUCTION_DOMAIN`. O token de leitura do GHCR
deve ficar no mecanismo de segredos do host usado pelo deploy, nunca em arquivo
rastreável.

Valide permissões e ausência de segredos no checkout:

```sh
find /etc/meupet -maxdepth 1 -type f -printf '%M %u:%g %p\n'
git status --short
```

## Ordem de inicialização

No diretório `/opt/meupet`, para cada ambiente:

```sh
IMAGE_REFERENCE=ghcr.io/OWNER/REPOSITORY:sha-<40-char-sha> \
APP_VERSION=<40-char-sha> \
MEUPET_STAGING_ENV_FILE=/etc/meupet/staging.env \
  docker compose -p meupet-staging -f compose.yaml -f compose.staging.yaml up -d

IMAGE_REFERENCE=ghcr.io/OWNER/REPOSITORY:sha-<40-char-sha> \
APP_VERSION=<40-char-sha> \
MEUPET_PRODUCTION_ENV_FILE=/etc/meupet/production.env \
  docker compose -p meupet-production -f compose.yaml -f compose.production.yaml up -d
```

Depois que as duas redes existirem, inicie o proxy:

```sh
MEUPET_CADDY_ENV_FILE=/etc/meupet/caddy.env \
docker compose --env-file /etc/meupet/caddy.env \
  -f infra/caddy/compose.yaml up -d
docker compose -f infra/caddy/compose.yaml config
```

Caddy emitirá e renovará certificados automaticamente. Confirme externamente
`https://<domínio>/api/v1/health` e a versão esperada. HTTP deve redirecionar
para HTTPS.

## Proteções do GitHub e deploy manual

Configure antes de habilitar qualquer execução de produção:

- `main` está protegido no repositório GitHub com o check obrigatório
  `Validate API and image`, revisão de pull request, resolução de conversas e
  sem bypass de force-push/deleção.
- Os environments `staging` e `production` estão criados. Os segredos devem
  ser cadastrados separadamente (`*_SSH_HOST`, `*_SSH_USER`, `*_SSH_PORT`,
  `*_SSH_PRIVATE_KEY` e `*_SSH_KNOWN_HOSTS`); esta configuração não cria nem
  altera segredos.
- `production` permite somente a branch `main`, exige revisão de
  `Pierre-Kalil` e não permite bypass administrativo.

Exceção operacional autorizada: **Prevent self-review** está desabilitado em
`production`, pois `Pierre-Kalil` é o único revisor configurado. Assim, a
mesma conta que inicia um dispatch pode aprová-lo; isso reduz a independência
da aprovação e deve ser substituído por um segundo revisor quando disponível.

O `workflow_dispatch` aceita somente `staging` ou `production` e um SHA de 40
caracteres. O workflow consulta o commit, exige um check de CI concluído com
sucesso e, para dispatch, confirma que a tag imutável `sha-<SHA>` já existe no
GHCR. O job de produção só é liberado depois da aprovação do environment e
registra ambiente, ator, SHA e execução no summary do Actions.

```sh
docker compose -f infra/caddy/compose.yaml logs --since=15m caddy
docker compose -p meupet-staging -f compose.yaml -f compose.staging.yaml logs --since=15m api
docker compose -p meupet-production -f compose.yaml -f compose.production.yaml logs --since=15m api
```

Não remova volumes em uma atualização. Para trocar uma versão, altere somente
`IMAGE_REFERENCE` para um SHA validado e reaplique o Compose do ambiente alvo.

## Estados operacionais

Os estados abaixo são exibidos textualmente no Actions e orientam a ação da
equipe:

| Estado | Significado | Próxima ação |
| --- | --- | --- |
| Validação pendente | O CI ainda não terminou para o pull request ou `main`. | Aguardar a conclusão; não iniciar publicação. |
| Validação aprovada | Build, testes e imagem foram validados. | Permitir a publicação do SHA exibido. |
| Validação falha | Uma verificação obrigatória falhou. | Corrigir a causa e enviar nova alteração; não promover esse SHA. |
| Homologação concluída | O deploy em `staging` terminou e o health confirmou o SHA. | Validar o comportamento em `https://staging.<domínio>`. |
| Aguardando aprovação | O job de `production` está parado no environment protegido. | Revisor autorizado deve conferir SHA, resumo e evidências antes de aprovar. |
| Publicação em andamento | O job obteve autorização e o script está executando por SSH. | Acompanhar logs; não iniciar outro deploy para o mesmo ambiente. |
| Publicação concluída | Compose, migração e health terminaram com sucesso. | Registrar o SHA ativo e encerrar a operação. |
| Publicação falha | Pull, migração, Compose ou health falhou. | Consultar logs, preservar volumes e corrigir/reimplantar um SHA validado. |

### Diagnóstico inicial

1. No resumo da execução, confirme `environment`, SHA, imagem e etapa que
   falhou. Nunca cole chaves, tokens ou conteúdo de arquivos `.env` nos logs.
2. Confirme a disponibilidade do serviço e o SHA publicado:

   ```sh
   curl --fail --silent --show-error https://staging.<domínio>/api/v1/health
   curl --fail --silent --show-error https://api.<domínio>/api/v1/health
   ```

   A resposta esperada é `{"status":"ok","version":"<SHA>"}`.
3. Se o health falhar, consulte os logs do Caddy e da API acima e verifique
   `docker compose ... ps` no projeto afetado. Não remova volumes nem execute
   comandos de migração manualmente sem registrar a decisão.
4. Se o erro ocorrer antes do SSH, confira o environment, a chave, o
   `known_hosts`, o host, a porta e a permissão do usuário de deploy. Segredos
   ausentes devem bloquear a execução, nunca ser substituídos por valores de
   exemplo.

### Validação final e limitações deste ambiente

As validações locais reproduzíveis são:

```sh
npm run build
npm test
IMAGE_REFERENCE=ghcr.io/example/meupet:sha-0123456789abcdef0123456789abcdef01234567 \
APP_VERSION=0123456789abcdef0123456789abcdef01234567 \
MEUPET_STAGING_ENV_FILE=/etc/meupet/staging.env \
  docker compose -f compose.yaml -f compose.staging.yaml config
IMAGE_REFERENCE=ghcr.io/example/meupet:sha-0123456789abcdef0123456789abcdef01234567 \
APP_VERSION=0123456789abcdef0123456789abcdef01234567 \
MEUPET_PRODUCTION_ENV_FILE=/etc/meupet/production.env \
  docker compose -f compose.yaml -f compose.production.yaml config
MEUPET_CADDY_ENV_FILE=infra/caddy/caddy.env.example \
  docker compose --env-file infra/caddy/caddy.env.example \
  -f infra/caddy/compose.yaml config
```

O primeiro deploy monitorado não é executado neste checkout: ele exige os
secrets SSH reais de `staging`/`production`, uma VPS acessível, DNS e workflows
publicados no GitHub. Os secrets não foram configurados por não haver valores
fornecidos. Depois de configurar esses pré-requisitos, executar primeiro
`staging`, conferir o health e só então iniciar o dispatch de `production`; o
job deverá permanecer `Aguardando aprovação` até a revisão autorizada.
