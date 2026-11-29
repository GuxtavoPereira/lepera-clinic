# Segurança, Rotação de Chave, Operação e Compatibilidade Mobile (1.3)

Revisão: 28/11/2026. Documenta as evidências técnicas e procedimentos operacionais de **SEC-05**, **SEC-06**, **AGE-07**, **QA-02/03/04**, **UX-02 a UX-10**, **OPS-02/03/04/07** e **MOB-16**.

---

## 1. Rotação e Recuperação da Chave Clínica AES-256-GCM (`SEC-05`)

Todos os campos clínicos sensíveis são armazenados no formato autenticado:
`v1:<iv_base64>:<auth_tag_base64>:<ciphertext_base64>` com **AAD (Additional Authenticated Data)** vinculado à tabela, ao `id` do registro e ao nome da coluna (`clinical_record:<id>:<field>`, `clinical_document:<id>:<field>`, `guidance_message:<id>:body`, `session_scale:<id>:observation`).

### Procedimento Validado de Rotação de Chave
1. Colocar a API em janela de manutenção (somente leitura ou pausa de tráfego).
2. Executar backup lógico completo (`pg_dump --format=custom --no-owner`).
3. Percorrer em transação atômica as tabelas `clinical_records`, `clinical_documents`, `patient_guidance_messages` e `session_scales`:
   - Decifrar cada campo com `OLD_ENCRYPTION_KEY` validando o respectivo `AAD`;
   - Recifrar com `NEW_ENCRYPTION_KEY` (32 bytes / 64 hex) gerando novo IV aleatório de 12 bytes e novo Auth Tag GCM;
   - Atualizar a linha preservando `id` e metadados.
4. Atualizar `ENCRYPTION_KEY` no cofre de variáveis da hospedagem e reiniciar a API.

**Evidência executada em 28/11/2026 (PostgreSQL 17 isolado):**
- Todos os prontuários cifrados (12 do seed + registros de sessão criados no teste) foram decifrados com a chave anterior, recifrados com uma nova chave de 256 bits e lidos com sucesso via `GET /api/clinical-records/by-appointment/:id` após reinício da API com a nova `ENCRYPTION_KEY`.

---

## 2. Higiene de Logs, Auditoria e Monitoramento (`SEC-06`, `OPS-03`)

- **Cabeçalhos de Cache:**
  - `GET /api/audit-logs`: `Cache-Control: private, no-store` (restrito a `ADMIN`/`SUPER_ADMIN`).
  - `GET /api/health`: `Cache-Control: no-store` (executa `SELECT 1` no PostgreSQL e retorna `200 {"status":"ok"}`).
- **Inspeção Automatizada de `audit_logs`:**
  - Verificado em bateria E2E que nenhuma entrada de `audit_logs` contém senha em texto claro, token JWT/recuperação, CPF ou texto clínico decifrado (`mainComplaint`, `clinicalNotes`, `sections`, `body`).
  - Falhas SMTP em `PasswordRecoveryService.forgot` invalidam o token recém-criado sem expor o endereço de destino, credenciais SMTP ou o link de reset no erro ou nos logs (`NOT-05`).

---

## 3. Backup, Deploy, Rollback e Proteção de Branch (`OPS-02`, `OPS-04`, `OPS-07`)

### 3.1. Rotina de Deploy e Compatibilidade de Migrations (`OPS-04`)
- **Regra Canônica:** Todas as migrations de produção são estritamente **aditivas** (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, novas tabelas e índices), nunca destrutivas e nunca executam `prisma migrate reset` ou `db:seed` em produção.
- **Ordem de Deploy:**
  1. Validar `prisma migrate deploy` em banco PostgreSQL 17 isolado;
  2. Aplicar `prisma migrate deploy` na base publicada;
  3. Publicar API e Web via push na `main` (monitorando GitHub Actions CI + Vercel).
- **Retorno (Rollback):** Como as migrations de 1.3 são aditivas e retrocompatíveis, um rollback de código da API/Web na Vercel preserva 100% dos dados gravados.

### 3.2. Proteção da Branch `main` no GitHub (`OPS-07`)
- Consulta via GitHub API (`GET /repos/GuxtavoPereira/lepera-clinic/branches/main`) realizada em 28/11/2026:
  - `default_branch`: `"main"`
  - `private`: `false`
  - `protected`: `false` (`required_status_checks.enforcement_level: "off"`)
- **Estado Documentado:** A branch `main` atualmente permite push direto dos mantenedores para agilizar entregas acadêmicas e correções durante a bateria de aceite. Para operação com dados reais, recomenda-se ativar *Branch Protection Rules* exigindo aprovação do workflow `CI` (`Build, lint, types and unit tests`) antes do merge.

---

## 4. Compatibilidade de Contratos com o Aplicativo Mobile (`MOB-16`)

O APK Android `0.2.0-online.1` consome os endpoints abaixo na API publicada (`https://lepera-clinic-backend.vercel.app/api`). Todas as evoluções de 23–28/11 preservaram retrocompatibilidade integral com o APK instalado:

| Endpoint Consumido pelo APK `0.2.0` | Garantias de Compatibilidade Mantidas na API |
| --- | --- |
| `POST /api/auth/login` | Mantém resposta `{ accessToken, user: { id, name, email, role } }`. Contas sem login (`loginEnabled = false`) retornam `401` uniforme. |
| `POST /api/auth/forgot-password` e `POST /api/auth/reset-password` | Mantêm payload `{ email }` e `{ token, password }` com resposta `200` e mensagem uniforme `RECOVERY_MESSAGE`. |
| `GET /api/profile/me` e `PATCH /api/profile/me` | `expectedUpdatedAt` (ACC-06) e `socialName`/`useSocialName` (PRI-02) são **opcionais** no DTO; o APK `0.2.0` continua salvando perfil sem enviar `expectedUpdatedAt`. |
| `GET /api/appointments/mine` e `PATCH /api/appointments/:id/cancel` | Mantêm estrutura da lista e regra de cancelamento do paciente com 24h de antecedência. |
| `GET /api/appointments/available-slots` e `POST /api/schedule-requests` | Vagas bloqueadas por `ScheduleBlock` (AGE-03) já são filtradas no servidor antes de chegar ao APK; `modality` padrão é `IN_PERSON`. |
| `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/:id/read` | Novos tipos de aviso (`cadastro_boas_vindas`, `orientacao_profissional`) usam os mesmos campos `{ id, type, title, message, isRead, createdAt, appointmentId }`. |

---

## 5. Validação Automatizada de Concorrência, Falhas HTTP e Usabilidade (`AGE-07`, `QA-02/03/04`, `UX-03/04/05/08/10`)

Comprovado em PostgreSQL 17 isolado + Playwright Headless Chromium em 28/11/2026:
- **Concorrência (`AGE-07`):** Duas aprovações simultâneas de pedidos exatos para a mesma vaga do Dr. Roberto resultam deterministicamente em `[200, 409]`, criando uma única consulta. Tentativa de remarcação após abertura de prontuário é recusada com `409`.
- **Matriz de Falhas (`QA-04`):** Verificadas respostas limpas e sem efeitos colaterais duplicados para `400` (validação/modalidade online), `401` (token inválido/revogado/usuário desativado), `403` (papel sem permissão), `404` (recurso inexistente ou de outro paciente/profissional), `409` (conflito de horário/versão/assinatura) e `429` (rate limit distribuído no PostgreSQL com `Retry-After`).
- **Responsividade e Acessibilidade (`UX-03/04/05/08/10`, `AGE-08`):**
  - Larguras `320px`, `390px`, `768px`, `1024px` e `1440px` verificadas na landing page e em `/explore/calendar` sem estouro horizontal (`scrollWidth <= clientWidth`).
  - Todas as imagens públicas possuem atributo `alt` descritivo não vazio (`UX-10`).
  - Seção de contato (`/#contato`) oferece link `mailto:leperapiaoficial@gmail.com` com assunto preenchido **e** botão **Copiar e-mail** para dispositivos sem cliente de e-mail configurado (`UX-08`).
  - Acesso direto não autenticado a rotas privadas (`/admin/users`) redireciona imediatamente para `/auth/login` (`UX-03`).
