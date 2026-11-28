# Rastreabilidade, Matriz de Eventos e Guia Operacional por Papel (1.3)

Revisão: 28/11/2026. Consolida **NOT-01** (matriz completa de eventos e avisos internos), **DOC-02** (rastreabilidade requisito → rota → API → permissão → teste) e **DOC-03** (guia operacional diário por papel e contratos).

---

## 1. Matriz de Eventos e Notificações Internas (NOT-01)

Todos os avisos internos persistem na tabela `notifications`, são lidos via `GET /api/notifications` (`Cache-Control: private, no-store`), nunca expõem diagnóstico ou texto clínico sigiloso e respeitam isolamento por `userId` (`404` em tentativa de leitura cruzada).

| Evento (`type`) | Gatilho na API | Destinatário(s) | Mensagem / Privacidade | Destino no Portal |
| --- | --- | --- | --- | --- |
| `cadastro_boas_vindas` | `POST /api/auth/register` e `POST /api/auth/register-guardian` | Novo `PATIENT` ou `GUARDIAN` | Confirma ativação da conta presencial ou do portal do responsável | `/patient/dashboard` ou `/guardian/dashboard` |
| `solicitacao_aprovada` | `PATCH /api/schedule-requests/:id/approve` | `PATIENT`, `GUARDIAN` solicitante (`requestedByUserId`) e `DOCTOR` | Confirma data/hora presencial aprovada pela recepção | `/patient/appointments`, `/guardian/appointments` ou `/doctor/calendar` |
| `solicitacao_recusada` | `PATCH /api/schedule-requests/:id/reject` | `PATIENT` e `GUARDIAN` solicitante | Informa recusa e motivo registrado pela recepção | `/patient/appointments` ou `/guardian/appointments` |
| `consulta_cancelada` | `PATCH /api/appointments/:id/cancel`, `PATCH /api/cancellation-requests/:id/approve` e `POST /api/portal/appointments/:id/cancel` | Contrapartes da consulta (`PATIENT`, `GUARDIAN` ativo e `DOCTOR`) | Avisa que a consulta foi cancelada | Agenda do respectivo papel |
| `consulta_remarcada` | `PATCH /api/appointments/:id/reschedule` | `PATIENT` e `DOCTOR` | Avisa que o horário foi remarcado pela recepção | Nova consulta na agenda |
| `paciente_aguardando` | `PATCH /api/appointments/:id/status` (`status: "WAITING"`) | `DOCTOR` responsável pela consulta | Informa que o paciente chegou na recepção e aguarda atendimento | `/doctor/session/[appointmentId]` |
| `orientacao_profissional` | `POST /api/guidance-messages` | `PATIENT` destinatário | Alerta genérico de nova orientação disponível (o corpo cifrado só é lido em `/patient/messages`) | `/patient/messages` |
| `vaga_liberada` | Cancelamento ou remarcação que libera horário futuro (`notifyWaitlistOnFreedSlot`) | Até 3 pacientes ativos na lista de espera (`waiting` → `notified`) compatíveis com profissional/turno | Informa abertura de horário com o profissional | `/patient/request-appointment` |

---

## 2. Rastreabilidade de Requisitos e Prioridades (DOC-02)

| ID | Requisito | Rotas Web | Endpoints API | Permissão / RBAC | Evidência Automatizada |
| --- | --- | --- | --- | --- | --- |
| **PRI-01** | Somente atendimento presencial | `/patient/request-appointment`, `/reception/appointments/new`, `/reception/new-session` | `POST /api/appointments`, `POST /api/schedule-requests` | `requireInPerson` rejeita `ONLINE` com `400`; histórico antigo preservado como somente leitura | `appointments.service.spec.ts`, `schedule-requests.service.spec.ts` |
| **PRI-02** | Nome social e preferência | `/auth/register`, `/profile`, `/reception/patients/[id]`, `/admin/users` | `PATCH /api/profile/me`, `PATCH /api/patients/:id`, `PATCH /api/users/:id` | Trigger PostgreSQL sincroniza `name` com `socialName`/`civilName` | `social-name.spec.ts`, `verify-remaining-checklist-e2e.cjs` |
| **PRI-03** | CPF mascarado (`***.***.***-XX`) | Listagens, fichas de leitura, prévias e arquivos PDF/CSV | `GET /api/reports`, `GET /api/clinical-documents/:id/pdf` | `privateCpf` e `redactTextCpfs` em tela e exportação | `report-privacy.spec.ts`, `docs/qa/lattes-cpf-web.md` |
| **PRI-04** | CID-11 e DSM-5-TR (histórico CID-10/DSM-5 preservado) | `/doctor/session/[id]` | `PUT /api/clinical-records/by-appointment/:id` | `DOCTOR` titular (`@StrictRoles()`); escrita em `cid10`/`dsm5` bloqueada com `400` | `clinical-records.service.spec.ts` |
| **PRI-05** | Testes psicológicos no estoque | `/admin/inventory`, `/reports` | `POST/PATCH /api/inventory`, `GET /api/reports?kind=inventory` | `ADMIN`/`SUPER_ADMIN`; constraint `inventory_test_specification` exige edição e material | `inventory.dto.spec.ts`, `inventory.service.spec.ts` |
| **PRI-06** | Documentos do psicólogo (9 modelos, Rapor, Diário de campo, v2+, PDF) | `/doctor/documents`, `/doctor/documents/[id]` | `/api/clinical-documents/*` | `DOCTOR` titular (`@StrictRoles()`, `404` entre médicos, `403` demais papéis) | `clinical-documents.service.spec.ts` |
| **PRI-07** | FAQ público | `/#duvidas` | Estático / público | Visitante sem login | `roteiro-manual-web.md` (T01) |
| **PRI-08** | Reserva de salas e consultórios | `/rooms` | `/api/rooms`, `/api/rooms/reservations` | `ADMIN`/`SUPER_ADMIN` gerenciam salas; `DOCTOR`/`RECEPTIONIST`/`ADMIN` reservam (`Serializable`, `409` em conflito) | `rooms.service.spec.ts` |
| **PRI-09** | Orientações ao paciente | `/doctor/messages`, `/patient/messages` | `/api/guidance-messages/*` | Envio por `DOCTOR` vinculado (`@StrictRoles()`); leitura por `PATIENT` titular (`404` cruzado) | `guidance-messages.service.spec.ts` |
| **PRI-10** | Devolutiva de menores | `/guardian/feedback`, `/doctor/documents/[id]` | `GET /api/portal/feedback`, `GET /api/portal/feedback/:id/pdf` | `GUARDIAN` com vínculo `ACTIVE` lê apenas `GUARDIAN_FEEDBACK` assinado e `GUARDIAN_RELEASED` | `guardian-portal.service.spec.ts` |
| **PRI-11** | Currículo Lattes opcional | `/doctor/profile`, `/` (modal da equipe) | `PATCH /api/doctors/me`, `GET /api/public/clinic` | Restrito a domínios oficiais CNPq (`lattes.cnpq.br` / `buscatextual.cnpq.br`) | `lattes.spec.ts` |
| **PRI-12 / ACC-09** | Conta própria do responsável + menor sem login | `/auth/register`, `/guardian/dashboard`, `/guardian/appointments`, `/guardian/feedback` | `POST /api/auth/register-guardian`, `/api/portal/*` | `Role.GUARDIAN` + `GuardianPatient` (`ACTIVE`/`REVOKED`); menor com `loginEnabled = false` | `guardian-portal.service.spec.ts` |
| **PRI-13** | Paciente acessa o próprio prontuário liberado | `/patient/records`, `/doctor/session/[id]` | `PATCH /api/clinical-records/by-appointment/:id/release`, `/api/patient-records/*` | `@Roles('PATIENT')` + `@StrictRoles()` (`403` para admin/recepção/responsável, `404` cruzado) | `patient-records.service.spec.ts` |
| **PRI-14** | Resumo em parágrafo sem IA | `/doctor/clinical-history/[patientId]` | `GET /api/clinical-records/patient-summary/:patientId` | `DOCTOR` vinculado (`@StrictRoles()`); compilação determinística apenas de registros assinados | `clinical-records.service.spec.ts` |
| **AGE-01** | Nova sessão guiada em 4 etapas | `/reception/new-session` | `POST /api/appointments` | `RECEPTIONIST`, `ADMIN`, `SUPER_ADMIN` | `appointments.service.spec.ts` |
| **AGE-03** | Bloqueios pontuais, férias e feriados | `/doctor/availability` | `GET/POST/DELETE /api/availability/blocks` | Oculta vagas livres, recusa agendamento regular (`400`) e preserva consultas existentes | `schedule-blocks.spec.ts` |
| **AGE-05** | Ciclo operacional da consulta (`CONFIRMED` / `WAITING` / `COMPLETED`) | `/reception/appointments`, `/doctor/session/[id]` | `PATCH /api/appointments/:id/status` | Recepção/Admin/Médico titular; chegada (`WAITING`) notifica o psicólogo e audita | `appointments.service.spec.ts`, `verify-remaining-checklist-e2e.cjs` |
| **CLI-01** | Escalas clínicas da sessão | `/doctor/session/[id]/scales` | `GET/PUT /api/clinical-records/by-appointment/:id/scales` | `DOCTOR` titular (`@StrictRoles()`); observação cifrada e bloqueio após assinatura (`409`) | `session-scales.spec.ts` |
| **CLI-02 / REP-04** | Avaliações de consultas e relatório de satisfação | `/patient/reviews/[appointmentId]`, `/reports` | `/api/reviews/*`, `GET /api/reports?kind=satisfaction` | Só `PATIENT` da consulta `COMPLETED` avalia 1 vez (`409` duplicata); relatório exibe só média/contagem | `reviews.service.spec.ts`, `reports.service.spec.ts` |
| **SEC-01 / SEC-02** | Revogação de sessão no logout e rate limit distribuído | Todos os portais | `POST /api/auth/logout`, `RateLimitGuard` (`rate_limit_buckets`) | Incrementa `sessionVersion` (`401` imediato); buckets SHA-256 no PostgreSQL persistem entre instâncias | `rate-limit.guard.spec.ts`, `jwt-auth.guard.spec.ts` |

---

## 3. Guia Operacional Diário por Papel (DOC-03)

### 3.1. Paciente (`PATIENT`)
- **Agendamento:** consulte horários livres em `/patient/calendar` e envie pedido exato ou encaixe em `/patient/request-appointment` (sempre presencial).
- **Cancelamento:** permitido pelo próprio paciente em `/patient/appointments` até **24 horas antes** do início. Com menos de 24h, contate a recepção.
- **Prontuário e Orientações:** leia orientações enviadas pelo psicólogo em `/patient/messages`, acesse evoluções/documentos formalmente liberados em `/patient/records` e avalie consultas concluídas em `/patient/reviews/[appointmentId]`.

### 3.2. Responsável Legal (`GUARDIAN`)
- **Dependentes:** cadastre menores de 18 anos (com CPF próprio e sem login individual) em `/guardian/dashboard`.
- **Consultas e Devolutivas:** solicite e acompanhe consultas presenciais dos dependentes em `/guardian/appointments` e baixe as **Devolutivas para responsáveis** liberadas em `/guardian/feedback`.

### 3.3. Recepção (`RECEPTIONIST`)
- **Solicitações e Agenda:** aprove ou recuse pedidos em `/reception/requests`, agende diretamente em `/reception/appointments/new` ou pelo assistente de 4 etapas `/reception/new-session`, e reserve consultórios em `/rooms`.
- **Fluxo do Dia (Check-in):** em `/reception/appointments`, clique em **Confirmar presença** (`CONFIRMED`) e, quando o paciente chegar à clínica, clique em **Registrar chegada** (`WAITING` — o psicólogo recebe aviso imediato no sino).
- **Remarcação e Recebimentos:** remarque consultas futuras sem prontuário e sem cobrança ativa; registre e quite receitas de consultas em `/reception/payments`.

### 3.4. Psicólogo (`DOCTOR`)
- **Disponibilidade e Bloqueios:** configure faixas semanais e registre férias/congressos/bloqueios pontuais em `/doctor/availability` e reserve salas em `/rooms`.
- **Atendimento, Escalas e Documentos:** preencha o prontuário cifrado em `/doctor/session/[id]`, registre escalas em `/doctor/session/[id]/scales`, assine para concluir o atendimento e controle a liberação ao paciente. Elabore laudos, relatórios, Rapor, diário de campo e devolutivas em `/doctor/documents`, envie orientações em `/doctor/messages` e consulte o resumo determinístico em parágrafo em `/doctor/clinical-history/[patientId]`.

### 3.5. Administração (`ADMIN` e `SUPER_ADMIN`)
- **Gestão e Operação:** gerencie usuários e desativações em `/admin/users` (`SUPER_ADMIN` gerencia contas `ADMIN`), salas em `/rooms`, receitas/despesas em `/admin/financial`, materiais e testes psicológicos em `/admin/inventory` e exporte os 9 relatórios (PDF/CSV com CPF mascarado e proteção contra CSV injection) em `/reports`.
- **Isolamento Clínico:** `ADMIN` e `SUPER_ADMIN` não possuem acesso ao conteúdo decifrado de prontuários, documentos clínicos, escalas ou orientações.
