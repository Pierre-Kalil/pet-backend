import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Divider,
  Grid,
  H1,
  H2,
  H3,
  Pill,
  Row,
  Stack,
  Stat,
  Table,
  Text,
  useCanvasAction,
  useCanvasState,
} from "cursor/canvas";

type View = "overview" | "blockers" | "capabilities" | "plan";

const blockers = [
  ["P0", "Integração", "Contrato de sync incompatível", "Android envia aggregate/action/payload; backend exige installationId/command e devolve outro formato."],
  ["P0", "Integração", "Sincronização nunca é disparada", "SyncCoordinator.requestSync existe, mas não possui chamador no app."],
  ["P0", "Produto", "Fontes de verdade divididas", "Pets/lembretes/rotinas usam Room; saúde, contatos e Home ainda dependem de APIs remotas e IDs incompatíveis."],
  ["P0", "Produção", "Não há endpoint de produção", "Os únicos flavors apontam para 10.0.2.2 ou IP LAN em HTTP; release bloqueia cleartext e não há host HTTPS."],
  ["P0", "Sessão", "Sessão expira após 15 minutos", "O app ignora refreshToken, e o método de refresh declarado não corresponde nem é chamado."],
  ["P0", "Privacidade", "Discurso contradiz o produto", "Onboarding afirma que os dados ficam apenas no aparelho, mas conta, pets, saúde, fotos e contatos são enviados ao backend."],
  ["P0", "Release", "AAB não é gerado", "bundleEmulatorRelease falha porque my-upload-key.jks não existe; não há flavor production."],
  ["P0", "Play", "Artefatos legais incompletos", "Política e termos apontam para example.com; faltam Data Safety, URL web de exclusão e configuração de acesso do revisor."],
  ["P1", "Backend", "Sync válido de rotina retorna 500", "O endpoint /sync/mutations falha mesmo quando o comando publicado é válido; o CRUD direto retorna 201."],
  ["P1", "Operação", "Backend ainda é local", "Sem TLS, deploy, CI/CD, backup/restore, monitoramento, rate limiting ou encerramento gracioso documentado."],
  ["P1", "QA", "Cobertura E2E não fecha a jornada", "Instrumentados cobrem inicialização/onboarding, mas não validam CRUD + sync + offline/reconexão + sessão renovada em release."],
  ["P2", "Qualidade", "47 avisos de lint", "Sem erros, mas há ícones com dimensões inconsistentes, dependências defasadas e recursos não usados."],
];

const capabilities = [
  ["Backend: build, migrações e OpenAPI", "Funciona", "Build TypeScript, migrações SQLite, Swagger e health check validados."],
  ["Backend: autenticação e isolamento", "Funciona", "Argon2, tokens opacos com hash, refresh rotativo, ownership e exclusão de conta testados."],
  ["Backend: CRUD principal", "Funciona", "Pets, saúde, fotos, contatos, lembretes, rotina, demo e telemetria possuem rotas e testes."],
  ["App: UI e navegação", "Funciona", "Login/cadastro/demo, onboarding, Home, pets, rotina, lembretes, apoio e perfil estão implementados."],
  ["App: persistência local", "Parcial", "Room e outbox existem para pets, lembretes e rotina; espécie/raça/foto/saúde/contatos não estão no mesmo modelo offline."],
  ["App: notificações locais", "Parcial", "Permissão, fallback de alarme inexato e restauração existem; reboot/deep link e OEM ainda precisam de E2E completo."],
  ["App: telemetria opt-in", "Parcial", "Firebase começa desabilitado e depende de consentimento; disclosure e Data Safety estão incompletos."],
  ["App ↔ backend: sessão", "Bloqueado", "Login funciona em debug, mas refresh e revogação remota no logout não funcionam corretamente."],
  ["App ↔ backend: sync", "Bloqueado", "Contrato incompatível, execução não agendada e mutação de rotina falha no backend."],
  ["Publicação Play", "Bloqueado", "Sem AAB assinado, HTTPS de produção, política pública, exclusão web e formulários do Console."],
];

const plan = [
  ["1", "Escolher uma fonte de verdade", "Unificar o app em offline-first real ou remoto-first. Para o desenho atual, completar Room + outbox + hidratação via pull e remover os caminhos híbridos."],
  ["2", "Fechar o contrato de sync", "Gerar DTOs a partir do OpenAPI, incluir installationId/command/outcome/rebuildRequired, corrigir o 500 e adicionar testes de contrato Android ↔ backend."],
  ["3", "Conectar o motor", "Disparar sync após writes/login/reconexão, programar trabalho periódico, aplicar payloads do pull e resolver IDs local/remoto."],
  ["4", "Corrigir sessão", "Persistir refresh token cifrado, renovar access token, restaurar sessão offline corretamente e enviar logout antes de limpar o bearer local."],
  ["5", "Preparar produção", "Publicar backend em HTTPS, criar flavor production, definir migração/backup/monitoramento/rate limit e validar o ambiente com dados sintéticos."],
  ["6", "Regularizar privacidade", "Publicar política e termos reais, corrigir textos locais-vs-remotos, completar Data Safety/Health declaration e criar página externa de exclusão."],
  ["7", "Gerar candidata", "Provisionar upload key e google-services de produção, definir versionamento, revisar ícones/lint e produzir AAB assinado."],
  ["8", "Fechar a barreira de QA", "Rodar jornada completa em release: conta, 2 pets, saúde, foto, contato, lembrete, rotina, offline/reconexão, refresh, logout, exclusão e notificação em dois aparelhos."],
];

const priorityTone = (priority: string): "danger" | "warning" | "neutral" =>
  priority === "P0" ? "danger" : priority === "P1" ? "warning" : "neutral";

const capabilityTone = (status: string): "success" | "warning" | "danger" =>
  status === "Funciona" ? "success" : status === "Parcial" ? "warning" : "danger";

function StatusStrip() {
  return (
    <Card size="lg">
      <CardHeader trailing={<Pill size="sm" active>no-go</Pill>}>Veredito de publicação</CardHeader>
      <CardBody>
        <Grid columns="minmax(180px, 0.8fr) minmax(260px, 2fr)" gap={20} align="center">
          <Text style={{ fontSize: 22 }} weight="bold">Ainda não publicável</Text>
          <Text>
            O produto já tem boa base funcional e automatizada, mas os fluxos combinados app–backend,
            a sessão, a infraestrutura de produção e os requisitos legais ainda têm bloqueadores P0.
          </Text>
        </Grid>
      </CardBody>
    </Card>
  );
}

function Overview() {
  const action = useCanvasAction();
  return (
    <Stack gap={20}>
      <StatusStrip />
      <Grid columns={4} gap={16}>
        <Stat value="71/71" label="testes do backend" tone="success" />
        <Stat value="160" label="testes JVM Android, 0 falhas" tone="success" />
        <Stat value="0" label="erros de Android Lint" tone="success" />
        <Stat value="0" label="AABs release gerados" tone="danger" />
      </Grid>

      <Grid columns="1.15fr 0.85fr" gap={16}>
        <Stack gap={10}>
          <H2>O que já está sólido</H2>
          <Text>O backend é a parte mais madura: compila, migra o banco, publica OpenAPI e passou unidades, integração e E2E. Autenticação, isolamento por conta, limite de dois pets, CRUD, demo, telemetria e exclusão estão cobertos.</Text>
          <Text>O Android tem arquitetura modular, telas Compose, Room, armazenamento cifrado, notificações locais, recursos pt-BR e uma suíte JVM ampla. APKs debug para emulador e LAN são gerados.</Text>
          <Text>A telemetria começa desabilitada, backup está desligado e as permissões são relativamente contidas.</Text>
        </Stack>
        <Card size="lg">
          <CardHeader trailing={<Pill size="sm">evidência atual</Pill>}>Barreira técnica executada em 15/08/2026</CardHeader>
          <CardBody>
            <Stack gap={10}>
              <Text><Text weight="semibold">Backend:</Text> build verde, 22 arquivos / 71 testes verdes, npm audit sem vulnerabilidades de produção.</Text>
              <Text><Text weight="semibold">Android:</Text> test + assembleEmulatorDebug verdes; lint release verde com 47 warnings.</Text>
              <Text><Text weight="semibold">Release:</Text> compilação chega à assinatura e falha pela ausência do keystore.</Text>
              <Row gap={8} wrap>
                <Button onClick={() => action({ type: "openFile", path: "/home/pierre/Documentos/projects/personal/system-pet/app-pet/.scratch/play_policy_insights_f29535aa-7955-409a-a4db-444039474ba9/compliance_report.md" })}>Abrir relatório Play</Button>
                <Button variant="secondary" onClick={() => action({ type: "openFile", path: "/home/pierre/Documentos/projects/personal/system-pet/app-pet/tasks/prd-estabilizacao-mvp-publicacao/tasks.md" })}>Abrir tarefas do app</Button>
              </Row>
            </Stack>
          </CardBody>
        </Card>
      </Grid>

      <Callout tone="warning" title="O principal risco não é falta de telas">
        O app mistura dados locais e remotos sem uma sincronização interoperável. Isso permite testes isolados verdes enquanto a jornada real apresenta listas divergentes, IDs que não existem no servidor e alterações que nunca saem da outbox.
      </Callout>

      <H2>Leitura executiva por frente</H2>
      <Table
        headers={["Frente", "Estado", "Leitura"]}
        rows={[
          ["Backend local", "Forte", "Pronto para integração local; ainda não é uma operação de produção."],
          ["Android isolado", "Intermediário", "UI e persistência existem; release e fluxos híbridos impedem a candidata."],
          ["Integração app–backend", "Crítica", "Sync, sessão e fontes de verdade precisam ser alinhados."],
          ["Play / privacidade", "Pendente", "Target API 36 está correto, mas documentos, disclosures e Console faltam."],
          ["Distribuição", "Bloqueada", "Sem flavor production, HTTPS e assinatura não existe AAB publicável."],
        ]}
        rowTone={["success", "warning", "danger", "warning", "danger"]}
        striped
      />
    </Stack>
  );
}

function Blockers() {
  return (
    <Stack gap={14}>
      <Callout tone="danger" title="Critério de go/no-go">
        Todos os itens P0 abaixo devem estar resolvidos e cobertos por uma jornada E2E em build release antes de enviar para revisão.
      </Callout>
      <Table
        headers={["Prioridade", "Área", "Bloqueio", "Impacto observado"]}
        rows={blockers}
        rowTone={blockers.map((row) => priorityTone(row[0]))}
        striped
        stickyHeader
      />
    </Stack>
  );
}

function Capabilities() {
  return (
    <Stack gap={14}>
      <Text>“Funciona” significa que existe implementação exercitada pelos testes atuais. “Parcial” indica que o componente isolado funciona, mas a jornada integrada ainda não está fechada.</Text>
      <Table
        headers={["Capacidade", "Estado", "Evidência / ressalva"]}
        rows={capabilities}
        rowTone={capabilities.map((row) => capabilityTone(row[1]))}
        striped
      />
      <Divider />
      <H3>Riscos de produto que merecem decisão explícita</H3>
      <Grid columns={2} gap={16}>
        <Card>
          <CardHeader>Offline-first</CardHeader>
          <CardBody><Text>Hoje ele existe apenas para pets simplificados, lembretes personalizados e rotina. Saúde, fotos, contatos e parte da Home continuam remotos. O MVP precisa assumir um modelo único.</Text></CardBody>
        </Card>
        <Card>
          <CardHeader>Retenção e recuperação</CardHeader>
          <CardBody><Text>O backend usa SQLite e mídia local sem estratégia operacional de backup. Se os dados passam a ser “protegidos na conta”, a expectativa do usuário passa a incluir durabilidade e recuperação.</Text></CardBody>
        </Card>
      </Grid>
    </Stack>
  );
}

function Plan() {
  const action = useCanvasAction();
  return (
    <Stack gap={16}>
      <Callout tone="info" title="Sequência recomendada">
        A ordem reduz retrabalho: primeiro alinhar modelo e contrato, depois infraestrutura/legal, e só então congelar a candidata release.
      </Callout>
      <Table headers={["Ordem", "Entrega", "Condição de saída"]} rows={plan} striped />
      <Card collapsible defaultOpen={false}>
        <CardHeader>Arquivos que concentram os bloqueios</CardHeader>
        <CardBody>
          <Stack gap={10}>
            <Text>`app/build.gradle.kts` — flavors locais e assinatura.</Text>
            <Text>`core/data/.../ApiService.kt` e `sync/SyncEngine.kt` — DTO e resposta incompatíveis.</Text>
            <Text>`RemoteSessionRepository.kt` — refresh ausente e ordem do logout.</Text>
            <Text>`PetsRoutineViewModel.kt` / `HomeViewModel.kt` — mistura de Room e APIs remotas.</Text>
            <Text>`ProfileSettingsScreens.kt` e strings de onboarding — URLs placeholder e disclosure incorreto.</Text>
            <Text>`backend/src/application/mutation-executor.ts` — investigar a mutação válida que termina em 500.</Text>
            <Row gap={8} wrap>
              <Button onClick={() => action({ type: "openFile", path: "/home/pierre/Documentos/projects/personal/system-pet/app-pet/core/data/src/main/java/com/example/data/sync/SyncEngine.kt" })}>Abrir SyncEngine</Button>
              <Button variant="secondary" onClick={() => action({ type: "openFile", path: "/home/pierre/Documentos/projects/personal/system-pet/backend/src/interfaces/http/schemas/api-schemas.ts" })}>Abrir schema backend</Button>
              <Button variant="secondary" onClick={() => action({ type: "openFile", path: "/home/pierre/Documentos/projects/personal/system-pet/app-pet/docs/release-checklist.md" })}>Abrir checklist release</Button>
            </Row>
          </Stack>
        </CardBody>
      </Card>
      <Callout tone="success" title="Definição prática de MVP fechado">
        Um AAB assinado conecta por HTTPS ao ambiente de produção e conclui, em release, a jornada cadastro → pet → saúde → lembrete → rotina → offline/reconexão → refresh → logout → login → exclusão, com dados consistentes e declarações Play coerentes.
      </Callout>
    </Stack>
  );
}

export default function MeuPetMvpReadiness() {
  const [view, setView] = useCanvasState<View>("meupet-readiness-view", "overview");
  const views: Array<[View, string]> = [
    ["overview", "Visão geral"],
    ["blockers", "Bloqueadores"],
    ["capabilities", "O que funciona"],
    ["plan", "Plano de fechamento"],
  ];

  return (
    <Stack gap={20} style={{ padding: 24, maxWidth: 1180, margin: "0 auto" }}>
      <Stack gap={6}>
        <H1>MeuPet — prontidão do MVP</H1>
        <Text tone="secondary">Auditoria do app Android e backend Node/Fastify · estado observado em 15 de agosto de 2026</Text>
      </Stack>
      <Row gap={8} wrap>
        <Pill active={view === views[0][0]} onClick={() => setView(views[0][0])}>{views[0][1]}</Pill>
        <Pill active={view === views[1][0]} onClick={() => setView(views[1][0])}>{views[1][1]}</Pill>
        <Pill active={view === views[2][0]} onClick={() => setView(views[2][0])}>{views[2][1]}</Pill>
        <Pill active={view === views[3][0]} onClick={() => setView(views[3][0])}>{views[3][1]}</Pill>
      </Row>
      {view === "overview" && <Overview />}
      {view === "blockers" && <Blockers />}
      {view === "capabilities" && <Capabilities />}
      {view === "plan" && <Plan />}
      <Divider />
      <Text size="small" tone="tertiary">Base: inspeção estática, Git, Gradle, Android Lint, Vitest, npm audit, evidências instrumentadas existentes e auditoria Play Policy Insights. Não houve alteração nos projetos.</Text>
    </Stack>
  );
}
