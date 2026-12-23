# Cómo funciona Qrew

Qrew es la plataforma de Distillery para el ciclo de gente y entrega: CRM, recruiting, empleados, staffing, proyectos, timesheets y finanzas. Un solo tenant (organización) ve su propia data. La UI es Distillery Pulse.

Este documento describe el producto **como está implementado hoy**, no el starter pack genérico.

## Piezas

| Pieza | Rol |
|---|---|
| Web (`apps/web`) | SPA React. Habla solo con `/api/v1`. |
| API (`apps/api`) | NestJS. Autorización, Prisma, syncs. |
| Postgres (Supabase) | Fuente de verdad. Isolation por `organizationId`. |
| Vercel | Sirve el front y la API serverless (`maxDuration` 60s). |
| Cron Vercel | Cada minuto, un cron por job: Humand employees/time-off y TR accounts/jobs/applicants/placements/hours. |

No hay worker ni Redis en Vercel. Los syncs largos **no caben en un request**: se encolan, el cron sigue el cursor, y la UI hace poll de progreso.

## Identidad y acceso

1. Login global: email/password, Google SSO o Microsoft/Entra.
2. Después del login, el usuario entra a una **organización** por membership + roles (Admin, Manager, Recruiter, Employee, etc.).
3. Los módulos se habilitan por tenant. Esconder un menú no es autorización: cada API chequea permiso.

**Users** (login) y **Talent** (ficha de persona) son cosas distintas. Un empleado de Humand suele tener ambos. Un candidato de Salesforce no debe tener User.

## De dónde sale la data

Hay tres caminos. No se pisan a propósito: se **unen por email**.

```
Humand  ── empleados, salary, time-off ──► Talent + User + timesheet leave
Salesforce (Avature / TargetRecruit)
        ── accounts, jobs, applicants, placements, hours ──► CRM, Jobs, Candidates, Allocations, Timesheets
Qrew UI ── alta manual, timesheets, recruiting del día a día
```

| Fuente | Qué trae | Qué no hace |
|---|---|---|
| **Humand** | Empleados internos (nombre, país, depto, job title, seniority, salary, email personal). Time-off aprobado → días de licencia en timesheets. Crea **User** para SSO. | No trae clientes, jobs ni candidatos. |
| **Target Recruit / Salesforce** | Cuentas, jobs/proyectos, applicants → candidates + submissions, placements → allocations, horas → timesheets. | **No crea Users.** Si el email ya es de un empleado (work o personal), no crea un candidate duplicado. |
| **Qrew** | Todo lo operativo que no viene de afuera. | — |

El email de trabajo es la clave. El **personal / secondary** de Humand (`Talent.personalEmail`) también se usa para matchear filas de Salesforce (gmail, etc.).

## Humand (empleados)

Settings → Tenant integrations → Humand. API key Basic. Jobs: empleados y/o time-off.

**Sync now** solo encola. El cron hace tandas cortas (Vercel). La UI muestra `migrados / total` en Employees y Approved time-off.

Cada empleado se upserta en `TalentProfile` por email (o personal email). Si no tenía User, Humand lo crea y le da membership (employee / manager según el campo de Humand).

Time-off: `GET /time-off/requests?states=APPROVED` y se aplica como leave en timesheets de las últimas ~90 días.

Para **cortar** un sync trabado y volver a empezar:

```powershell
pnpm --filter @qrew/api humand:stop -- --all
```

Después Sync now.

## Target Recruit (Salesforce)

En Distillery el paquete vivo es **Avature Recruiter** (`AVTRRT__*`) más **TMS** timesheets. `TR1__*` (Bullhorn TargetRecruit) queda como fallback si el org no tiene Avature.

La API es Salesforce REST SOQL (`/services/data/v61.0/query`). No hay Apex inventado. OAS TR1 es opcional.

### Conexión

Settings → Salesforce recruiting:

- Instance URL (`https://xxx.my.salesforce.com`)
- API key (consumer key) y API secret (consumer secret)

**Test connection** valida OAuth / OAS. **Sync selected** (o Sync all) elige qué objetos correr.

### Cómo corre el sync

1. La UI manda `enqueue + reset` con los pasos tildados.
2. El POST **no** importa 20k filas: marca `trSyncRunning=true` y un cursor.
3. Un segundo request o el cron minuto a minuto lee SOQL paginado (~200 filas), upsert, guarda `trCursorAfterId`, y corta antes de los 60s de Vercel.
4. La UI poll `GET /integrations/TARGET_RECRUIT/progress` (barras `N / total`).
5. Si un objeto no cambió hoy, se salta salvo que arranques un ciclo nuevo.

Orden fijo de un ciclo completo:

1. **Accounts**
2. **Jobs / delivery projects**
3. **Applicants / submissions**
4. **Placements / allocations**
5. **Timesheet hours**

Podés destildar accounts/jobs y correr solo applicants, placements u hours.

### Mapeo Salesforce → Qrew

| Paso | sObject típico (Avature) | En Qrew | Cómo se pega |
|---|---|---|---|
| Accounts | `Account` | CRM **Account** | `externalId` = Salesforce Id |
| Jobs | `AVTRRT__Job__c` (fallback `TR1__Job__c`) | **Job** de recruiting **y** **Delivery project** | Mismo Id externo; el job se liga a la account si viene `AccountId` |
| Applicants | `AVTRRT__Job_Applicant__c` | **Candidate** + **Submission** al job | Email del applicant. Si ese email ya es talent (work o `personalEmail`), **no** crea candidate: es un empleado. |
| Placements | `AVTRRT__Placement__c` (fallback `TR1__Closing_Report__c`) | **Allocation** (persona × proyecto) | Email del talent. Primero busca empleado por work/personal. Si no hay, crea **Talent sin User**. |
| Hours | `TMS__Timesheet__c` | Horas en **Timesheet** | Igual: match empleado por email; si no, talent sin login. |

Ids de Salesforce se guardan en `externalId` para que el próximo sync **actualice** en vez de duplicar.

### Users vs candidates

- Target Recruit **nunca crea Users** (no hay login ni membership).
- Sí crea **Candidates** (pipeline de recruiting).
- Un applicant cuyo email coincide con un empleado de Humand (incluido personal email) se trata como empleado: no entra a recruiting como candidate.
- Placements/hours de esa persona van al `TalentProfile` existente.

Eso es la normalización: Humand es la verdad de “quién es empleado”; Salesforce nutre clientes, búsquedas, placements y horas.

### Qué no se pudo migrar

Cada fila que no entra (sin email, job no encontrado, error de upsert, etc.) se guarda en `error_logs` con sección `migration.target-recruit.<paso>`.

En Settings: **Download skipped** → CSV `target-recruit-not-migrated-YYYY-MM-DD.csv` con cuándo, paso, email, Id de Salesforce y el motivo.

Lo mismo existe para Humand (`migration.humand.*`).

Un applicant “ya es empleado” **no** va al CSV: se vinculó bien, no falló.

## Modelo mental del ciclo

```
Lead/Account (SF o CRM)
    → Job (SF AVTRRT__Job__c)
        → Candidate / Submission (applicants, si no son empleados)
        → Interview / Offer (en Qrew)
    → Placement (allocation al delivery project)
    → Talent (Humand si es empleado; SF solo si no matcheó)
    → Timesheet (horas TMS + licencia Humand)
    → Finance (tasas × horas aprobadas)
```

## Operación diaria

| Acción | Dónde |
|---|---|
| Conectar Humand / Salesforce | Settings → Tenant integrations |
| Ver progreso del sync | Barras en la misma card |
| Bajar lo no migrado | Download skipped |
| Cortar Humand trabado | `pnpm --filter @qrew/api humand:stop -- --all` |
| Empleados y salary | Talent (salary solo Admin/Manager/Recruiter) |
| Candidatos y jobs | Recruiting |
| Clientes | CRM → Accounts |
| Horas y vacaciones | Timesheets |

## Código de referencia

| Tema | Dónde |
|---|---|
| Sync Salesforce | `apps/api/src/modules/integrations/integrations.service.ts` (`syncTargetRecruit`) |
| sObjects y SOQL | `apps/api/src/modules/integrations/target-recruit-inventory.ts` |
| Mapeo de campos | `apps/api/src/modules/integrations/target-recruit-map.ts` |
| Upserts | `apps/api/src/modules/integrations/target-recruit-sync.ts` |
| Humand | `humand-client.ts`, `humand-map.ts` |
| Cron | `vercel.json` + `cron.controller.ts` |
| Visión de producto (genérica) | `workforce-platform-starter-pack/00-product-vision.md` |
