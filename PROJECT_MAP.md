# PROJECT_MAP — TaskQuest
_Última actualización: 2026-12-09_

## Qué es
Gestor de tareas personal con gamificación (XP, niveles, misiones diarias, logros, rachas). Proyecto de portafolio.

## Stack
Next.js 16.2.9 full-stack (App Router, React Compiler activo) · React 19.2.4 · TypeScript `strict` ·
Tailwind v4 (config CSS-first en `globals.css`) · shadcn/ui estilo `base-lyra` (Base UI) · Lucide como única librería de iconos (`components.json` iconLibrary: lucide) ·
Prisma 7.8 + `@prisma/adapter-pg` · NextAuth v4 (Credentials + JWT) · bcryptjs · zod 4 · nodemailer 10 · Motion (`motion/react`) · Sonner · PostgreSQL (local).
Tests: Vitest 3 (Vitest 5 exige Node 22; aquí se usa Node 20.19).

> Excepción al stack base global: NO hay `frontend/` + `backend/` Laravel. Todo vive en Next.js (decisión del usuario, 2026-10-23).

## Comandos
| Comando | Para qué |
|---|---|
| `pnpm install` | Instala y ejecuta `prisma generate` (postinstall) |
| `pnpm dev` | Servidor de desarrollo |
| `pnpm build` | Build de producción |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm db:generate` | Regenera el cliente Prisma en `src/generated/prisma` |
| `pnpm db:migrate` | `prisma migrate dev` (requiere `.env` con `DATABASE_URL`). Prisma 7 NO regenera el cliente: correr `pnpm db:generate` después |
| `pnpm db:studio` | Prisma Studio |
| `pnpm test` | Todas las pruebas (unit + integration) |
| `pnpm test:unit` / `pnpm test:integration` | Solo un proyecto de Vitest |
| `pnpm test:watch` | Vitest en modo watch |
| `pnpm test:e2e` | Playwright (Chromium): hace build, arranca en el puerto 3100 y usa la BD `<db>_e2e_test`, que se vacía en cada corrida. Primera vez: `pnpm exec playwright install chromium`. Reporte: `pnpm exec playwright show-report` |

Si `pnpm dev` se queda en "Compiling …" sin terminar (pasa tras mover/crear rutas o migraciones con el servidor encendido): detener el servidor, borrar `.next/dev` (caché persistente de Turbopack) y volver a arrancar. En esta máquina la primera compilación de una ruta tarda ~1,5 min.

Gestor único: **pnpm** (`pnpm-lock.yaml`). `pnpm-workspace.yaml` → `allowBuilds` aprueba scripts de `esbuild`, `@prisma/engines`, `prisma`, `sharp`, `unrs-resolver`.

## Estructura
```
src/app/layout.tsx          layout raíz (solo JetBrains Mono → --font-mono; <html class="dark">; metadata TaskQuest, lang="es")
src/app/(dashboard)/layout.tsx   shell (sidebar + navbar) con requireUser() y getNotificationFeed()
src/app/(dashboard)/page.tsx     dashboard "/": ProgressHero (nivel + estadísticas), misiones diarias, "Próximas fechas" (UpcomingDeadlines) y "Resumen de tareas" (TaskSummary: En curso | Completadas, personales + equipo asignadas a mí)
src/app/(dashboard)/misiones/page.tsx  /misiones: lista completa de misiones personales (TaskList con búsqueda y filtro por dificultad) + "Tareas de organizaciones" (OrgTasksSection)
src/app/(dashboard)/loading.tsx  skeleton del contenido
src/app/(dashboard)/error.tsx    error boundary con Reintentar (unstable_retry)
src/app/(dashboard)/calendario/page.tsx  /calendario?mes=YYYY-MM&dia=YYYY-MM-DD (dia solo abre su mes y lo selecciona): cabecera con mes anterior/siguiente/Hoy + CalendarView (key = mes)
src/app/(dashboard)/estadisticas/page.tsx  /estadisticas?rango=7|30|90: XP del periodo vs anterior, completadas, % a tiempo, racha actual/mejor, XP por día/semana (apilada), por dificultad, por día de la semana
src/app/(dashboard)/historial/page.tsx  /historial?filtro=all|missions|team|achievements&antes=ISO: actividad agrupada por día (Hoy/Ayer/…) con XP neta del día (+ verde / − rosa), "Ver más antiguas"
src/app/(dashboard)/configuracion/page.tsx  /configuracion: editar datos de la cuenta + cambiar contraseña
src/app/(dashboard)/logros/page.tsx  /logros: catálogo de logros con progreso y fecha de desbloqueo
src/app/(dashboard)/organizaciones/page.tsx         /organizaciones: crear + lista de mis organizaciones
src/app/(dashboard)/organizaciones/[slug]/layout.tsx      cabecera (nombre, rol) + pestañas Tablero/Miembros
src/app/(dashboard)/organizaciones/[slug]/organization.ts loadOrganization(slug) con cache(); no miembro → redirect a la lista
src/app/(dashboard)/organizaciones/[slug]/page.tsx        tablero: tareas del equipo + ranking
src/app/(dashboard)/organizaciones/[slug]/estadisticas/page.tsx  ?rango=7|30|90, solo dueño/admin (los demás → tablero): tablero ahora, rendimiento del periodo, completadas por día/semana y tabla por persona
src/app/(dashboard)/organizaciones/[slug]/miembros/page.tsx  dos columnas en lg (solo si eres dueño/admin): lista de miembros | Agregar miembros (invitar por correo, código, pendientes); zona de peligro abajo
src/app/actions/account.ts  changePassword, updateProfile
src/components/account/     ChangePasswordForm (tras cambiarla vuelve a iniciar sesión con la nueva vía signIn; si falla → login), EditProfileForm (nombre, apellidos, usuario, correo; valida en cliente, avisa si no hay cambios y pide confirmación con ConfirmDialog tone="primary")
src/app/actions/notifications.ts  fetchNotifications (respaldo por sondeo de la campana), markNotificationsRead
src/app/api/notifications/stream/route.ts  SSE de la campana: valida sesión (getServerSession + sessionVersion; 401 si no), manda `retry`, el feed al conectar y cada vez que cambia la firma. Se suscribe a `notificationHub` y solo consulta cuando lo despierta (más una revisión de respaldo cada 60 s); si el hub no está escuchando, sondea cada 2,5 s. Ping cada 20 s, se cierra a los 4 min (el navegador reconecta)
src/lib/notifications/listener.ts  NotificationHub: una conexión `pg` por proceso con `LISTEN notification_changed` (payload = userId) que despierta a los streams de ese usuario; reconecta con backoff (1 s → 30 s), despierta a todos al caerse (pasan a sondeo) y al volver (para ponerse al día); cierra la conexión tras 30 s sin suscriptores. `notificationHub` = singleton en globalThis
src/app/actions/org-tasks.ts  createOrgTask, updateOrgTask, deleteOrgTask, claimOrgTask, releaseOrgTask, getTaskReviewers, submitOrgTask, approveOrgTask, rejectOrgTask, reopenOrgTask
src/app/invitaciones/[token]/page.tsx  aceptar invitación (pública; con o sin sesión; noindex + no-referrer)
src/app/actions/organizations.ts  createOrganization, inviteMember, revokeInvitation, changeMemberRole, removeMember, leaveOrganization, deleteOrganization, regenerateJoinCode, disableJoinCode, joinOrganizationByCode
src/app/actions/invitations.ts    acceptInvitation (con sesión), acceptInvitationWithSignup (crea cuenta + membresía)
src/app/actions/tasks.ts    Server Actions de misiones: createTask, updateTask, rescheduleTask, setTaskCompleted, deleteTask
src/app/globals.css         Tailwind v4 + tokens shadcn = paleta real de la app (background slate-950, card/popover slate-900, primary violet-600, border slate-800, input slate-600, ring violet-500, destructive rose-400, charts violeta/cielo/esmeralda/ámbar/rosa) con color-scheme dark
src/app/auth/layout.tsx     layout de login/registro → usa AuthShell
src/app/auth/login/page.tsx     /auth/login (sanea ?callbackUrl; avisos ?registered=1, ?restablecida=1, ?expirada=1)
src/app/auth/recuperar/page.tsx /auth/recuperar: pedir enlace (ForgotPasswordForm; misma respuesta exista o no la cuenta)
src/app/auth/restablecer/[token]/page.tsx  nueva contraseña (valida el token en servidor; inválido → "Este enlace ya no funciona"; noindex + no-referrer)
src/app/api/session/expired/route.ts  borra la cookie de NextAuth y lleva a /auth/login?expirada=1 (requireUser redirige aquí si la sesión fue revocada)
src/app/auth/register/page.tsx  /auth/register
src/app/auth/actions.ts     Server Actions registerUser (zod + bcrypt cost 12, P2002 → email duplicado), requestPasswordReset, resetPassword
src/app/api/auth/[...nextauth]/route.ts  handler NextAuth
src/proxy.ts                Proxy (ex-middleware, Next 16): sin token → /auth/login?callbackUrl; con token en /auth/* → /
src/components/auth/        RotatingTagline (frase del panel de marca tecleada letra por letra con cursor, se borra y pasa a la siguiente; fija con reduced motion; sr-only estable), ForgotPasswordForm, ResetPasswordForm, AuthShell (panel de marca + columna; auth e invitaciones), LoginForm, RegisterForm, ProfileFields (nombre, apellidos, usuario, contraseña; reutilizable), PasswordField, SubmitButton, FormAlert
src/app/constants/taskDifficulty.tsx  DIFFICULTIES + DifficultyStyles por enum (label ES, color, badge, icono)
src/components/ui/          shadcn: avatar, badge, button, card, checkbox, dropdown-menu, input, progress, sheet
src/components/layout/      DashboardLayout (props userName, userId, notifications, organizations; h-dvh, padding p-4/sm:p-6/lg:p-8), SidebarNav (lista de navegación compartida, onNavigate; bajo "Organizaciones" atajos a mis equipos: iniciales con color por id, nombre, contador de lo que me espera, máx. 5 + "Ver todas", el equipo abierto siempre visible y resaltado; sin equipos → "Crea o únete a un equipo"), AppSidebar (solo lg+), MobileNav (botón de menú lg:hidden + Sheet izquierdo con SidebarNav; se cierra al tocar un enlace), NotificationBell (campana: contador, panel Base UI Popover, EventSource a /api/notifications/stream mientras la pestaña está visible (se desconecta oculta; si el stream no está disponible o se cierra, sondeo cada 30 s), toasts de lo nuevo, router.refresh al llegar una; la invitación enlaza a /organizaciones#invitaciones), AppNavbar (h-16/lg:h-20; saludo truncado, subtítulo solo sm+), SignOutButton
src/components/organization/ RoleBadge, ConfirmDialog (destructivo genérico), CreateOrganizationForm, InviteMemberForm (muestra/copia enlace), JoinOrganizationForm (/organizaciones: escribir código), JoinCodePanel (pestaña Miembros, solo dueño/admin: activar, copiar, generar otro, desactivar),
                            MyInvitations (en /organizaciones#invitaciones: invitaciones a mi correo con Aceptar/Rechazar), MemberList (cambiar rol, quitar), PendingInvitations (cancelar), OrganizationDangerZone (salir/eliminar), TransferOwnership (solo dueño: elegir miembro, escribir el nombre para confirmar; junto a la zona de peligro en Miembros)
src/components/org-board/   OrgBoard (filtros Pendientes/En revisión/Libres/Mías/Completadas, Motion, toasts, confirmaciones), OrgTaskCard (Tomar/Soltar/Enviar a revisión, Aprobar/Pedir cambios, nota de cambios + menú),
                            OrgTaskFormSheet (responsable: libre o un miembro), OrgRanking (ranking del mes con flechas ?mes=, sin meses futuros), RejectTaskDialog (nota opcional), ChooseReviewerDialog (elegir dueño/admin que revisa una tarea tomada de la bolsa), useOrgTaskActions (tomar/soltar/entregar/aprobar/devolver + toasts; si el servidor responde needsReviewer abre ChooseReviewerDialog; devuelve `reviewerDialog` para esparcirlo en el diálogo; tablero y dashboard)
src/components/organization/OrganizationTabs.tsx  pestañas Tablero/Miembros
src/components/invitation/  AcceptInvitationButton, InvitationSignupForm (correo fijo), SwitchAccountButton
src/components/gamification/ DailyMissionsCard, AchievementIcon (nombre → icono Lucide)
src/components/calendar/    CalendarView (cuadrícula lunes-primero, flechas/Home/End con roving tabindex, chips por día, puntos en móvil, panel del día con completar misión, crear misión con la fecha elegida, tareas de equipo enlazan al tablero y dicen "Asignada a …" / "Realizada por …" / "Libre"; arrastrar misiones pendientes y tareas de equipo con `canReschedule` (chips de la celda o filas del panel, HTML5 DnD, sm+) a otro día con UI optimista y toast con Deshacer; botón lápiz por fila abre TaskFormSheet para editar o cambiar fecha (alternativa en móvil/teclado). La celda es un div (drop target) con el botón de selección absoluto debajo y los chips encima; Motion; exporta CalendarSummary (conteos, leyenda, pista de arrastre), WeekView (agenda de 7 días: cada día es drop target con todas sus filas, botón + para crear con esa fecha, "Hoy" resaltado, vencidas por día; Motion), useCalendarTasks(data, hoy, userId, onDropped?) (estado optimista, byDay, completar, mover con Deshacer, arrastre con mouse `dropTarget(key)` (pone `data-calendar-day`) y táctil `touchSource(entry)`: mantener presionado 350 ms levanta la tarea, la tarjeta flotante (TouchDragGhost, portal) sigue al dedo, elementFromPoint encuentra el día, auto-scroll cerca de los bordes, vibración corta; moverse antes = scroll normal; formulario; compartido por mes y semana), touch.ts (constantes y helpers puros: edgeScrollDelta, movedPastTolerance), entries.tsx (Entry, isDone/isPending/isMovable, PersonalRow, OrgRow, EntryRow, TouchDragGhost, TOUCH_HOLD_CLASS)
src/components/stats/       RangeNav, PeriodChange, StatTile (compartidos por estadísticas personales y de equipo), ColumnChart (columnas simples o apiladas: leyenda, tooltip por hover/foco, etiqueta solo en el pico, "Ver como tabla"), chart-utils (niceMax, compact, SERIES_COLORS validados)
src/components/dashboard/   UpcomingDeadlines (server: franja de 7 días con conteo → /calendario?dia=, aviso de vencidas, agenda por día máx. 8 filas)
src/components/calendar/RememberView.tsx  guarda la vista mostrada (mes/semana) en la cookie `tq-calendar-view`; la página la lee si la URL no pide una vista
src/components/calendar/ownership.ts  ownership()/personName(): "Asignada a …", "Realizada por …", "Libre" (calendario y dashboard)
src/components/dashboard/   ProgressHero (anillo de nivel con avatar, barra de XP, próximo título, franja Racha/Completadas/Pendientes/Logros→/logros; Motion), OrgTasksSection (tareas de equipo: filtros Mías/Libres, agrupadas por organización, enlace al tablero), TaskSummary (dos columnas en lg: En curso = personales pendientes + de equipo asignadas a mí PENDING/IN_REVIEW por fecha; Completadas = personales + de equipo completadas por mí, recientes primero; 5 por columna + "Ver todas en Misiones"; reusa TaskCard/OrgTaskCard), summary.ts (SUMMARY_PER_COLUMN, compartido server/cliente)
src/components/task/        TaskList (solo /misiones: filtros Pendientes/Completadas, búsqueda sin acentos y filtro por dificultad; optimistic UI, toasts, animación Motion), optimistic.ts (applyTaskAction: toggle/delete, compartido con TaskSummary), TaskCard (checkbox, menú editar/eliminar), completion.tsx (toggleTaskWithToasts: completar + toasts de XP/misiones/logros/nivel; dashboard y calendario),
                            TaskFormSheet (crear/editar en Sheet; prop defaultDueDate), DifficultyPicker, DeleteTaskDialog (AlertDialog Base UI)
src/components/form/        FormField (input con label/error accesible; usado en auth y misiones)
src/components/ui/sonner.tsx  <Toaster /> oscuro (montado en el layout raíz)
src/lib/utils.ts            cn()
src/lib/prisma.ts           PrismaClient singleton con adapter pg
src/lib/auth.ts             authOptions de NextAuth (Credentials, JWT, session.user.id)
src/lib/session.ts          requireUser(): usuario de la sesión o redirect a /auth/login; si sessionVersion del JWT ≠ BD (o la cuenta ya no existe) → /api/session/expired
src/lib/session-version.ts  isSessionCurrent(userId, version), EXPIRED_SESSION_PATH
src/lib/password-reset.ts   token de restablecimiento (32 bytes, solo hash SHA-256), vence en 60 min, passwordResetUrl, findValidResetToken
src/lib/safe-redirect.ts    safeCallbackUrl(): solo rutas relativas (evita open redirect)
src/lib/validations/auth.ts loginSchema (identifier = correo o usuario), profileSchema, registerSchema, usernameSchema, updateProfileSchema
src/lib/user.ts             fullName, takenProfileFields (email/usuario ya usados; `exceptUserId` ignora la propia cuenta), hashPassword (bcrypt 12)
src/lib/validations/task.ts taskInputSchema, taskIdSchema, orgTaskInputSchema (+ assigneeId opcional)
src/lib/xp.ts               XP_BY_DIFFICULTY, xpForLevel, levelFromXp, levelProgress, levelTitle, nextLevelTitle (tabla LEVEL_TITLES)
src/lib/calendar.ts         parseMonthParam (?mes, cae al mes actual en APP_TIME_ZONE), parseDayParam, addDays, weekdayLabel, relativeDayLabel (Hoy/Mañana/"vie 30 oct"), monthParam, shiftMonth, monthGrid (4–6 semanas), gridRange, monthBounds (inicio/fin del mes en APP_TIME_ZONE como instantes), startOfWeek, weekDays, weekLabel ("2 – 8 de noviembre de 2026"), parseViewParam (vista que pide la URL: vista/mes/semana; si no, la recordada; si no, mes), monthLabel, dayLabel (puro)
src/lib/data/calendar.ts    getCalendarMonth(userId, mes) → getCalendarRange(userId, {from, to}) (mes o semana): misiones con fecha en el rango, tareas de equipo (mías, o todas las de orgs donde soy OWNER/ADMIN) con assignee y completedBy, pendientes sin fecha; getUpcomingDeadlines(userId, hoy, 7): pendientes (y de equipo en revisión) de hoy a +6 días + vencidas; visibleOrgTasks() = filtro compartido mías/gerente
src/lib/stats.ts            STAT_RANGES, parseRangeParam, summarize(eventos, rango, hoy) → buckets diarios (≤30) o semanales (90), longestStreak, percentChange (puro)
src/lib/data/stats.ts       getStats(userId, rango, hoy): eventos de XP (misiones, tareas de equipo que completé, bonos diarios) del doble del rango + rachas
src/lib/data/org-stats.ts     getOrgStats(orgId, miembros, rango, hoy): estado actual, periodo vs anterior, mediana de revisión, por persona y exmiembros; quien llama valida canManageTasks
src/lib/data/history.ts     getHistory(userId, {filter, before, limit=30}): misiones completadas, tareas de equipo que completé (aprobada por …), tareas de equipo que me reabrieron (kind "reopened", filtro Equipo; xpLost, quién y cuándo la había completado), bonos diarios y logros, más reciente primero; historyXp(item) (negativa en reabiertas); cursor por instante sin partir empates; parseHistoryFilter, parseCursor
src/lib/dates.ts            APP_TIME_ZONE, dayKey, startOfDayInZone (medianoche local → instante UTC), dueDate ↔ input, currentStreak
src/lib/data/dashboard.ts   getPersonalTasks(userId) (usada por /misiones), getDashboardData(userId) + tipo TaskDTO (incluye dailyMissions y conteo de logros)
src/lib/data/achievements.ts getAchievements(userId): logros con progreso para /logros; también desbloquea los que ya se cumplen (syncAchievements)
src/lib/data/org-board.ts   getOrgBoard(orgId, members, mes): tareas (OrgTaskDTO) + ranking por XP ganada en la org en ese mes (completedAt en APP_TIME_ZONE); getMyOrgTasks(userId): pendientes mías o libres de mis orgs, agrupadas (máx. 100); getDashboardOrgTasks(userId, n): { active, completed (últimas n), completedTotal }, con organización y canReview
src/lib/data/organizations.ts getMyOrganizations, getMyPendingInvitations(userId) (a mi correo, vigentes, de orgs donde no estoy), getSidebarOrganizations(userId) (atajos del menú: { id, name, slug, attention } = mis pendientes + revisiones que me pidieron siendo dueño/admin; lo carga el layout del dashboard), getOrganizationForMember(slug, userId) (incluye joinCode formateado solo para dueño/admin), findInvitationByToken
src/lib/organizations/permissions.ts ROLE_LABELS, ASSIGNABLE_ROLES, MAX_OWNED_ORGANIZATIONS, canInvite/canRemoveMember/canChangeRole/canLeave/... (puro)
src/lib/organizations/tokens.ts      token de invitación (32 bytes base64url) + hash SHA-256, vencimiento 7 días, invitationUrl, slugify/organizationSlug, createJoinCode (8 chars, sin sesgo)
src/lib/organizations/join-code.ts   JOIN_CODE_ALPHABET (sin 0/O/1/I/L), JOIN_CODE_LENGTH, formatJoinCode ("ABCD-2345"); puro, se puede importar en cliente
src/lib/validations/organization.ts  createOrganizationSchema, inviteMemberSchema, invitationTokenSchema, idSchema, joinCodeSchema/joinOrganizationSchema (mayúsculas, quita espacios y guion)
src/lib/notifications/server.ts  notifyReview(tx, …) (crea y conserva las 50 más recientes), getNotificationSignature(userId) (más reciente:no leídas:total; barata, la usa el stream), getNotificationFeed(userId) (20 + no leídas), NotificationDTO
src/lib/notifications/messages.ts notificationText (título/descripción en español), timeAgo (puro)
src/lib/rate-limit.ts       hit(key, regla) (ventana fija, un upsert atómico), isLimited, clearHits, retryAfterLabel, clientIp(headers); reglas LOGIN_ACCOUNT/LOGIN_IP/REGISTER_IP/INVITE_USER/JOIN_CODE_USER
src/lib/rate-limit-messages.ts LOGIN_RATE_LIMITED (importable en cliente)
src/lib/mail.ts             nodemailer: sendInvitationEmail, sendPasswordResetEmail; sin SMTP_HOST solo hace console.info del enlace
src/lib/gamification/daily.ts        DAILY_CATALOG, pickDailyTypes (determinista por usuario+día), dailyProgress (puro)
src/lib/gamification/achievements.ts ACHIEVEMENTS (catálogo en código), newlyUnlocked (puro)
src/lib/gamification/server.ts       ensureDailyMissions, getDailyMissions, syncDailyMissions, unlockAchievements, addUserXp (Prisma)
src/types/next-auth.d.ts    agrega id, username y firstName a Session.user / JWT
src/generated/prisma/       cliente Prisma generado (gitignored, no editar)
prisma/schema.prisma        User, Task, enums Difficulty/TaskStatus
prisma/migrations/          20261026154201_init (User, Task, enums)
prisma/seed.ts              VACÍO
prisma.config.ts            config Prisma 7 (schema, migrations, datasource url)
.env.example                variables requeridas (sin valores reales)
vitest.config.mts           proyectos "unit" e "integration" (integration en un solo fork)
playwright.config.ts        proyectos "desktop" y "mobile" (Pixel 7; pruebas con tag @mobile)
tests/prepare-db.ts         crea una BD de prueba y aplica migraciones (integration y e2e)
tests/e2e/                  auth, missions, team (dos personas a la vez, avisos en vivo), calendar, mobile (menú y sin desborde horizontal); helpers.ts crea usuarios por SQL, env.ts define puerto y BD
tests/unit/                 xp, dates, validations, safe-redirect, gamification, organizations (lógica pura)
tests/integration/          Server Actions y login contra la BD `<db>_test`
  global-setup.ts           crea la BD de prueba y aplica `prisma migrate deploy`
  setup.ts                  apunta DATABASE_URL a la BD de prueba, mockea next/cache y @/lib/session, TRUNCATE antes de cada test
  helpers.ts                createUser / createSignedInUser / signInAs / signOut
```

## Dónde está cada cosa
| Necesito... | Archivo |
|---|---|
| Tokens de color / tipografía | `src/app/globals.css`, fuentes en `src/app/layout.tsx` |
| Componentes shadcn | `src/components/ui/` (config en `components.json`) |
| Estilos por dificultad | `src/app/constants/taskDifficulty.tsx` |
| Lógica de XP / nivel | `src/lib/xp.ts` (se aplica en `setTaskCompleted`) |
| Racha / zona horaria | `src/lib/dates.ts`; qué cuenta para la racha: `getStreakDates` en `src/lib/gamification/server.ts` |
| Datos del dashboard | `src/lib/data/dashboard.ts` |
| Autenticación | `src/lib/auth.ts`, `src/lib/session.ts`, `src/proxy.ts`, `src/app/auth/` |
| Usuario actual en servidor | `const user = await requireUser()` de `@/lib/session` |
| Esquema de BD | `prisma/schema.prisma` |
| Cliente de BD | `import { prisma } from "@/lib/prisma"` |
| Permisos de organización | `src/lib/organizations/permissions.ts` (UI y Server Actions usan las mismas funciones) |
| Server Actions / Route Handlers | `src/app/actions/tasks.ts`, `src/app/actions/organizations.ts`, `src/app/actions/invitations.ts`, `src/app/auth/actions.ts`, `src/app/api/auth/[...nextauth]/route.ts` |

## Rutas
| Ruta | Archivo | Estado |
|---|---|---|
| `/` | `src/app/(dashboard)/page.tsx` | Protegida; datos reales, misiones diarias, loading y error |
| `/misiones` | `src/app/(dashboard)/misiones/page.tsx` | Protegida; misiones personales + de equipo |
| `/calendario` | `src/app/(dashboard)/calendario/page.tsx` | Protegida; mes: `?mes=YYYY-MM` (`?dia=` abre ese día); semana: `?vista=semana&semana=YYYY-MM-DD` (cualquier día de la semana; sin él, la actual). Selector Mes/Semana conserva el contexto |
| `/estadisticas` | `src/app/(dashboard)/estadisticas/page.tsx` | Protegida; `?rango=7|30|90` (30 por defecto) |
| `/historial` | `src/app/(dashboard)/historial/page.tsx` | Protegida; `?filtro=` y `?antes=` |
| `/configuracion` | `src/app/(dashboard)/configuracion/page.tsx` | Protegida; botón de engrane del navbar |
| `/logros` | `src/app/(dashboard)/logros/page.tsx` | Protegida; logros del usuario |
| `/organizaciones` | `src/app/(dashboard)/organizaciones/page.tsx` | Protegida; muestra «Invitaciones para ti» (#invitaciones) si hay |
| `/organizaciones/[slug]` | `src/app/(dashboard)/organizaciones/[slug]/page.tsx` | Protegida; solo miembros. Tablero + ranking mensual; `?mes=YYYY-MM` (futuro → mes actual) |
| `/organizaciones/[slug]/estadisticas` | `src/app/(dashboard)/organizaciones/[slug]/estadisticas/page.tsx` | Protegida; solo dueño/admin |
| `/organizaciones/[slug]/miembros` | `src/app/(dashboard)/organizaciones/[slug]/miembros/page.tsx` | Protegida; solo miembros |
| `/invitaciones/[token]` | `src/app/invitaciones/[token]/page.tsx` | Pública (el proxy la deja pasar sin sesión) |
| `/auth/login` | `src/app/auth/login/page.tsx` | Funcional |
| `/auth/register` | `src/app/auth/register/page.tsx` | Funcional |
| `/auth/recuperar` | `src/app/auth/recuperar/page.tsx` | Pública (sin sesión) |
| `/auth/restablecer/[token]` | `src/app/auth/restablecer/[token]/page.tsx` | Pública (sin sesión) |
| `/api/notifications/stream` | `src/app/api/notifications/stream/route.ts` | GET: Server-Sent Events de la campana (401 sin sesión) |
| `/api/session/expired` | `src/app/api/session/expired/route.ts` | GET: limpia cookie de sesión revocada |
| `/api/auth/*` | `src/app/api/auth/[...nextauth]/route.ts` | NextAuth |

Menú lateral: Dashboard, Misiones, Logros, Organizaciones, Calendario, Estadísticas, Historial (ya no queda nada en "Pronto"; AppSidebar conserva el estilo para futuros). Las subrutas resaltan su sección; dentro de una organización con atajo se resalta el atajo en lugar de "Organizaciones".

## API / Server Actions
| Nombre | Archivo | Qué hace |
|---|---|---|
| `registerUser(input)` | `src/app/auth/actions.ts` | Valida con registerSchema, límite 5/hora por IP (antes de revisar ocupados), revisa correo/usuario ocupados (error en el campo correcto), hashea y crea User |
| `requestPasswordReset({email})` | `src/app/auth/actions.ts` | Siempre `{ok:true}` exista o no la cuenta. Límite 3/hora por correo y 10/hora por IP. Borra los enlaces anteriores y crea uno (60 min); lo envía por correo (sin SMTP → consola, nunca en la UI) |
| `resetPassword(token, {password})` | idem | Transacción: valida token vigente, lo marca usado con update condicional (un solo uso en paralelo), cambia el hash, incrementa `sessionVersion` (cierra todas las sesiones) y borra los demás enlaces; limpia el bloqueo de login de la cuenta. Inválido/vencido → `{expired: true}` |
| `updateProfile({firstName, lastName, username, email})` | `src/app/actions/account.ts` | Requiere sesión. Valida con updateProfileSchema, rechaza correo/usuario de otra cuenta (también P2002 en carrera), no toca sessionVersion. `revalidatePath("/", "layout")` |
| `changePassword({currentPassword, newPassword})` | `src/app/actions/account.ts` | Requiere sesión. Verifica la actual (5 fallos/15 min por usuario, luego bloquea); la nueva debe ser distinta. Cambia el hash, incrementa sessionVersion (cierra todas las sesiones) y borra enlaces de restablecimiento pendientes |
| `createTask(input)` | `src/app/actions/tasks.ts` | Crea misión; xpReward lo fija el servidor según dificultad |
| `updateTask(id, input)` | idem | Edita; si está completada no permite cambiar la dificultad |
| `rescheduleTask(id, dueDate)` | idem | Solo cambia dueDate ("YYYY-MM-DD", dueDateSchema); misiones propias y pendientes (completadas → error). Revalida /, /misiones y /calendario |
| `setTaskCompleted(id, bool)` | idem | Transacción: cambia estado con update condicional (sin XP doble), sincroniza misiones diarias (otorga o retira bono), suma/resta XP, recalcula nivel y desbloquea logros. Devuelve `{ xpDelta, bonusXp, dailyRewards, achievements, level, leveledUp }` |
| `deleteTask(id)` | idem | Borra; conserva la XP ya ganada |
| `createOrganization(input)` | `src/app/actions/organizations.ts` | Crea org + membresía OWNER; slug con sufijo aleatorio (reintenta en P2002); máx. 10 como dueño |
| `regenerateJoinCode(orgId)` / `disableJoinCode(orgId)` | idem | Dueño/admin. Activa o reemplaza el código (el anterior deja de servir; reintenta en P2002) o lo pone en null. Devuelve `{ code }` formateado |
| `joinOrganizationByCode({code})` | idem | Requiere sesión. Entra como MEMBER; si ya es miembro no cambia su rol (`alreadyMember`). 10 códigos incorrectos/15 min por usuario, luego bloquea aunque el código sea correcto; un acierto limpia |
| `inviteMember(orgId, {email, role})` | idem | OWNER invita ADMIN/MEMBER, ADMIN solo MEMBER. Rechaza si ya es miembro. Reemplaza la pendiente del mismo correo. Límite 20/hora por quien invita (solo cuenta las que pasan validación y permisos). Devuelve `{ url, emailed }` |
| `revokeInvitation(id)` | idem | Borra la invitación pendiente (puede revocar quien podría haberla enviado) |
| `changeMemberRole(orgId, userId, role)` | idem | Solo OWNER; entre ADMIN y MEMBER |
| `removeMember(orgId, userId)` | idem | OWNER quita ADMIN/MEMBER; ADMIN quita MEMBER; nadie quita al dueño ni a sí mismo |
| `leaveOrganization(orgId)` / `deleteOrganization(orgId)` | idem | Salir (no el dueño) / eliminar (solo dueño, cascada) |
| `transferOwnership(orgId, newOwnerId, confirmación)` | idem | Solo el dueño, a un miembro actual (no a sí mismo). La confirmación debe ser el nombre (sin distinguir mayúsculas ni espacios al borde; acentos sí). Respeta MAX_OWNED_ORGANIZATIONS del nuevo. Transacción condicional: dueño → ADMIN, miembro → OWNER (nunca dos dueños). Notifica ORG_OWNERSHIP_TRANSFERRED |
| `createOrgTask(orgId, input)` | `src/app/actions/org-tasks.ts` | OWNER/ADMIN. `assigneeId` vacío = libre; si viene, debe ser miembro. XP según dificultad (servidor) |
| `updateOrgTask(id, input)` | idem | OWNER/ADMIN; solo pendientes (completada → reabrir primero). Puede reasignar o liberar |
| `rescheduleOrgTask(id, dueDate)` | `src/app/actions/org-tasks.ts` | Solo OWNER/ADMIN (canManageTasks) y tareas PENDING. En transacción cambia dueDate y notifica al asignado (ORG_TASK_RESCHEDULED con dueDate) si no es quien la movió |
| `deleteOrgTask(id)` | idem | OWNER/ADMIN; la XP ya pagada se conserva |
| `claimOrgTask(id)` | idem | Cualquier miembro toma una libre (update condicional: solo uno gana) → selfAssigned |
| `releaseOrgTask(id)` | idem | Solo quien la tomó por su cuenta; las asignadas por un jefe no se sueltan |
| `submitOrgTask(id, reviewerId?)` | idem | Solo el responsable. MEMBER → IN_REVIEW (sin XP) con `requestedReviewerId` = quien la asignó (si sigue siendo dueño/admin; ignora reviewerId) o el dueño/admin elegido; sin revisor válido → `{ ok:false, needsReviewer:true }`. Notifica ORG_TASK_SUBMITTED al revisor. OWNER/ADMIN con tarea propia → COMPLETED y cobra al instante |
| `getTaskReviewers(taskId)` | idem | Miembros de la org de la tarea: dueños y admins (sin el que pregunta), dueño primero |
| `approveOrgTask(id)` | idem | OWNER/ADMIN. IN_REVIEW → COMPLETED; paga xpReward una vez (update condicional) al responsable (completedById), reviewedById = quien aprueba, desbloquea logros del responsable y le crea una notificación (XP y nivel nuevo) en la misma transacción |
| `rejectOrgTask(id, note?)` | idem | OWNER/ADMIN. IN_REVIEW → PENDING con el mismo responsable y `reviewNote` (≤300, opcional). Sin XP. Notifica al responsable con la nota |
| `reopenOrgTask(id)` | idem | OWNER/ADMIN. Vuelve a pendiente con el mismo responsable, limpia revisión y descuenta awardedXp a quien la completó; guarda un OrgTaskReopening para su historial y, si no la reabrió él mismo, le notifica ORG_TASK_REOPENED |
| `fetchNotifications()` / `markNotificationsRead()` | `src/app/actions/notifications.ts` | Feed del usuario de la sesión / marca todas como leídas (solo las suyas) |
| `acceptInvitation(token)` | `src/app/actions/invitations.ts` | Requiere sesión; el correo de la BD debe ser el invitado. Marca usada con update condicional (un solo uso aunque haya peticiones en paralelo) |
| `acceptMyInvitation(id)` / `declineMyInvitation(id)` | idem | Desde /organizaciones, sin el enlace: solo invitaciones vigentes a mi correo (leído de la BD). Aceptar comparte la lógica de acceptInvitation; rechazar borra la invitación (su enlace deja de servir) |
| `acceptInvitationWithSignup(token, profile)` | idem | Sin sesión: crea cuenta con el correo invitado + membresía en una transacción; el cliente hace signIn después |
| NextAuth `/api/auth/*` | `src/app/api/auth/[...nextauth]/route.ts` | Login con Credentials (`identifier` = correo si contiene "@", si no usuario; minúsculas), sesión JWT 30 días con username y firstName. Límite: 30 intentos/15 min por IP y 5 fallos/15 min por cuenta (clave = id del usuario o el identificador si no existe; un acierto limpia). Bloqueado → lanza `RateLimited` y el formulario muestra "Demasiados intentos" |

Toda Server Action / página protegida debe llamar `requireUser()`; el proxy solo es una comprobación optimista. Todas las consultas de Task filtran por `userId` del usuario de la sesión. Las acciones devuelven `{ ok: true, ... } | { ok: false, error?, fieldErrors? }`.

## Base de datos
PostgreSQL 16 local (servicio Windows `postgresql-x64-16`, puerto 5432), base `taskquest`.
Migraciones aplicadas: `20261026154201_init`, `20261026184433_daily_missions_achievements`, `20261026200000_user_profile` (escrita a mano: renombra name→firstName y genera username desde el email), `20261027153646_organizations`, `20261027181121_org_tasks`, `20261027210000_org_task_review` (escrita a mano: convierte `status` a OrgTaskStatus con USING en vez de borrar la columna), `20261028153400_org_task_notifications`, `20261029155355_rate_limit`, `20261029163230_password_reset`, `20261030173649_org_task_rescheduled`, `20261030190000_org_join_code` (escrita a mano: `migrate dev` no corre sin terminal interactiva).
| Modelo | Campos clave | Notas |
|---|---|---|
| User | id (cuid), firstName, lastName, username (unique, minúsculas), email (unique), passwordHash, sessionVersion (0), xp (0), level (1) | Login con correo o usuario. sessionVersion va en el JWT; cambiarla revoca sesiones |
| PasswordResetToken | id, tokenHash (unique), expiresAt, usedAt?, createdAt, userId | Cascade con User; uno vigente por usuario |
| Task | id, title, description?, difficulty, xpReward, status, dueDate?, completedAt?, userId | FK a User con cascade; índice (userId, status) |
| DailyMission | id, day ("YYYY-MM-DD" en APP_TIME_ZONE), type, target, xpReward, rewardedAt?, userId | Único (userId, day, type). El progreso NO se guarda: se calcula de las tareas completadas ese día |
| UserAchievement | id, key, unlockedAt, userId | Único (userId, key). Definiciones en código |
| LevelUp | id, level, reachedAt, userId | Único (userId, level). Lo escribe solo `addUserXp`; bajar de nivel borra sus filas |
| OrgTaskReopening | id, taskTitle, difficulty, xp (descontada), completedAt (cuándo se había completado), reopenedAt, userId (quien la completó), reopenedById?, organizationId | Lo escribe `reopenOrgTask`; copia los datos de la tarea. Cascade con User y Organization; SetNull con quien reabrió. Índice (userId, reopenedAt). Migración `org_task_reopening` |

| Organization | id, name, slug (unique), joinCode? (unique, sin guion; null = desactivado) | |
| Membership | id, role (OrgRole), organizationId, userId | Único (organizationId, userId); un solo OWNER (el creador) |
| OrgTask | id, title, description?, difficulty, xpReward, status (OrgTaskStatus: PENDING/IN_REVIEW/COMPLETED), dueDate?, selfAssigned, submittedAt?, reviewNote?, completedAt?, awardedXp, reviewedById?, assignedById? (gerente que asignó; null si libre o tomada de la bolsa), requestedReviewerId? (a quién se envió a revisión; se limpia al devolver/reabrir), organizationId, assigneeId?, createdById?, completedById? | assigneeId null = libre. Índices (organizationId, status), (assigneeId) |
| Notification (trigger) | Trigger `notification_changed` (migración escrita a mano `notification_changed_trigger`): en INSERT/UPDATE/DELETE hace `pg_notify('notification_changed', userId)` | Postgres entrega al confirmar y une avisos iguales de la misma transacción |
| Notification | id, type (NotificationType), taskTitle, xp, level?, note?, actorName?, dueDate? (nueva fecha si se movió), readAt?, createdAt, userId, organizationId | Copia los datos de la tarea (sobrevive a editarla o borrarla); cascade con User y Organization; índice (userId, createdAt); máx. 50 por usuario |
| RateLimit | key (PK, p. ej. "login:account:<userId>"), count, resetAt (timestamptz) | Contadores de ventana fija; las vencidas se borran al azar (2 % de los hits). Las pruebas la truncan |
| Invitation | id, email (minúsculas), role, tokenHash (unique, SHA-256), expiresAt, acceptedAt?, organizationId, invitedById? | Revocar = borrar; invitar de nuevo reemplaza la pendiente |

Enums: `NotificationType` ORG_TASK_APPROVED/ORG_TASK_CHANGES_REQUESTED/ORG_TASK_RESCHEDULED/ORG_TASK_SUBMITTED/ORG_OWNERSHIP_TRANSFERRED/ORG_INVITATION_RECEIVED (taskTitle = nombre de la organización)/ORG_TASK_ASSIGNED/ORG_TASK_REOPENED (xp = la descontada) · `OrgRole` OWNER/ADMIN/MEMBER (UI: Dueño/Admin/Miembro) · `Difficulty` EASY/MEDIUM/HARD/EPIC (UI: Fácil/Media/Difícil/Épica) · `TaskStatus` PENDING/COMPLETED · `DailyMissionType` COMPLETE_TASKS/COMPLETE_HARD/COMPLETE_ON_TIME/COMPLETE_VARIETY.

Reglas de XP: Fácil 10 · Media 25 · Difícil 50 · Épica 100. XP acumulada para nivel n = 50·n·(n−1) → 0, 100, 300, 600, 1000…
Títulos: Novato (1–2), Aprendiz (3–4), Aventurero (5–9), Veterano (10–14), Héroe (15–19), Leyenda (20+).
Misiones diarias (3 de 4 por día): Ritmo constante (3 misiones, +30) · Reto mayor (1 Difícil/Épica, +40) · Puntualidad (2 a tiempo, +30) · Versatilidad (2 dificultades, +25).
Logros (20): first-quest, quests-10/50/100, first-epic, epic-10, streak-3/7/30, level-5/10/20, daily-sweep, daily-25, on-time-10, all-difficulties, day-5, team-1/25 y all-achievements (el 20: tener los otros 19). Sin XP; nunca se retiran. Salvo racha, nivel y team-*, cuentan solo misiones personales.
`dueDate` es fecha de calendario guardada a las 00:00 UTC (columna `timestamp` sin zona; se formatea con timeZone UTC).
- 2026-10-29: Rate limiting en PostgreSQL (tabla RateLimit) y no en memoria: sobrevive reinicios y funciona con varias instancias sin Redis. Ventana fija con un solo `INSERT … ON CONFLICT` (sin carreras). El bloqueo por cuenta aplica también a cuentas inexistentes (no revela cuáles existen) y comparte clave entre correo y usuario. Sin IP en las cabeceras no se aplica el límite por IP (para no meter a todos en el mismo cubo).
- 2026-10-29: Recuperar contraseña solo por correo (no por usuario) y con la misma respuesta exista o no la cuenta. Sin SMTP el enlace va a la consola del servidor, NUNCA a la UI (cualquiera podría restablecer cuentas ajenas). Enlace de 60 min y un solo uso.
- 2026-10-29: Revocar sesiones JWT con `User.sessionVersion`: requireUser hace una consulta por petición (cacheada) para compararla. La sesión revocada pasa por `/api/session/expired` (fuera de /auth para que el proxy no la rebote a "/") que borra la cookie.
- 2026-10-29: "Misiones" deja de ser un ancla del dashboard (`/#missions-heading`) y pasa a ser la página /misiones con la lista completa, búsqueda, filtro por dificultad y las tareas de equipo. El dashboard queda como resumen del día (nivel, diarias, próximas fechas y 5 misiones). Las acciones de tareas, tareas de equipo, organizaciones e invitaciones revalidan también "/misiones".
- 2026-10-30: Los formularios de organización (crear, unirse, invitar, panel del código) usan container queries (`@container` en la tarjeta + `@md:`/`@sm:`) en vez de breakpoints de viewport, porque viven en columnas de ancho variable.
- 2026-10-30: Código para unirse: uno por organización, apagado por defecto. Solo dueños y admins lo ven y lo gestionan; con él siempre se entra como MEMBER. Se guarda en texto plano (no hash como los enlaces de invitación) porque el admin debe poder volver a verlo y copiarlo; lo protege el límite de intentos y se puede reemplazar.
- 2026-10-30: En el calendario se arrastran las misiones personales pendientes y, solo para dueños y admins, las tareas de equipo pendientes de sus organizaciones (los miembros no, ni siquiera las suyas). Lo que está en revisión o completado no se mueve. Se usa DnD nativo de HTML5, sin librería; en touch no funciona, así que el lápiz de cada fila abre el formulario de edición.
- 2026-10-30: `requireUser` toma nombre, usuario y correo de la base (`currentAccount` en session-version.ts, la misma consulta que ya validaba sessionVersion), no del JWT: así los cambios de perfil se ven sin volver a iniciar sesión. El JWT conserva los valores del login, pero nada del servidor los lee.
- 2026-10-30: El cambio de correo se aplica sin confirmación por correo (pedido del usuario); solo hay un diálogo "¿Guardar los cambios?".
- 2026-10-29: Cambiar contraseña revoca también la sesión actual (sessionVersion es una sola por usuario); el cliente vuelve a iniciar sesión al instante con la nueva para no sacar a la persona. Desde /configuracion no se enlaza a /auth/recuperar porque el proxy redirige /auth/* a "/" con sesión.

## Variables de entorno
Plantilla en `.env.example` (copiar a `.env`):
- `DATABASE_URL` — conexión PostgreSQL
- `NEXTAUTH_URL` — URL base de la app
- `NEXTAUTH_SECRET` — secreto de sesión
- `SMTP_HOST`, `SMTP_PORT` (587; 465 = TLS), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` — opcionales; sin `SMTP_HOST` el enlace de invitación va a consola y se muestra en la UI para copiarlo.
- `NEXTAUTH_URL` también arma los enlaces de invitación.
- `TEST_DATABASE_URL` — opcional; si falta, las pruebas usan `DATABASE_URL` con sufijo `_test`. El nombre debe terminar en `_test` o las pruebas se niegan a correr.

## Convenciones
- Componentes con `export default`, props tipadas con `interface`.
- UI en español; código en inglés. Dificultades: `Fácil | Media | Difícil | Épica`.
- Los tokens de shadcn ya son la paleta de la app: los componentes de `components/ui` no necesitan clases de color al usarse. El código propio todavía usa clases `slate-*`/`violet-*` directas (mismos colores); el código nuevo puede usar tokens (`bg-background`, `bg-card`, `border-border`, `text-muted-foreground`, `bg-primary`…).

## Decisiones y por qué
- 2026-10-23: Mantener Next.js full-stack + Prisma (lo existente) en vez del monorepo Laravel; el backend estaba vacío y es coherente para portafolio.
- 2026-10-23: Auth con NextAuth v4 (ya instalado).
- 2026-10-23: PostgreSQL local.
- 2026-10-23: pnpm como único gestor; eliminado `package-lock.json`.
- 2026-10-23: Cliente Prisma con generator `prisma-client` en `src/generated/prisma` (no en node_modules). `prisma.config.ts` usa `process.env.DATABASE_URL` en vez de `env()` para que `prisma generate` funcione sin `.env`.
- 2026-10-23: Sin tablas de adapter de NextAuth: se usará Credentials + estrategia JWT. Si luego se añade OAuth, agregar Account/Session/VerificationToken.
- 2026-10-23: Enums de BD en inglés; mapeo a etiquetas en español en la UI.
- 2026-10-26: Login vía `signIn("credentials", { redirect: false })` en cliente; registro vía Server Action y luego auto-login. Comparación bcrypt contra hash ficticio si el email no existe (mismo tiempo de respuesta).
- 2026-10-26: Validación con zod compartida cliente/servidor (`src/lib/validations/`). Contraseña 8–72 caracteres (límite de bcrypt).
- 2026-10-26: XP y nivel se calculan solo en el servidor; descompletar resta la XP (evita farmear). Eliminar una completada conserva su XP.
- 2026-10-26: Racha calculada en `America/Mexico_City` (APP_TIME_ZONE) para no depender de la zona del servidor; cuenta hasta ayer para no perderla antes de la primera tarea del día.
- 2026-10-26: Tarjeta "Logros" reemplazada por "Pendientes" hasta que existan logros reales (sin datos ficticios).
- 2026-10-26: Perfil con nombre, apellidos y username para todos; login con correo o usuario (decisión por defecto, el usuario pidió no preguntar en proyecto personal).
- 2026-10-26: ensureDailyMissions solo crea misiones si el día no tiene ninguna (evitaba una 4ª misión si el catálogo/selección cambiaba).
- 2026-10-26: Misiones diarias: solo se guarda el estado de recompensa; el progreso se recalcula de las tareas del día. Si el progreso baja (tarea desmarcada) se retira el bono → no se puede farmear. Se crean de forma perezosa al cargar el dashboard o al completar una tarea.
- 2026-10-26: Logros definidos en código (sin tabla de catálogo) para evolucionarlos sin migraciones; no dan XP y no se revocan.
- 2026-10-26: Tarjeta "Logros" vuelve al dashboard con datos reales (reemplaza "Pendientes").
- 2026-10-26: Dashboard en route group `(dashboard)` para que loading/error cubran solo el contenido y el shell quede fijo. `requireUser` envuelto en `cache()` de React.
- 2026-10-26: Pruebas de integración contra PostgreSQL real (no mocks de Prisma) en una BD aparte; se mockean solo `requireUser` y `revalidatePath`.
- 2026-10-26: Formularios de auth con estilos propios slate/violeta (los shadcn base-lyra son h-8 text-xs, demasiado pequeños). Entrada con `starting:` de Tailwind (sin Motion aún).

- 2026-10-27: `main` fusionado (fast-forward) hasta `feat/user-profile` con permiso del usuario.
- 2026-10-27: Organizaciones: un solo dueño (el creador), sin transferencia por ahora. Permisos en funciones puras compartidas por UI y servidor.
- 2026-10-27: Invitaciones: solo se guarda el hash del token; aceptar exige que el correo de la cuenta (leído de la BD) sea el invitado. Sin SMTP el admin copia el enlace. La invitación a una cuenta nueva crea usuario + membresía en la misma transacción.
- 2026-10-27: `/organizaciones/[slug]` de la que no eres miembro redirige a la lista (no revela si existe).

- 2026-10-27: Tablero: OWNER y ADMIN crean/asignan/editan/reabren/eliminan tareas (el usuario pidió "el dueño"; se incluyó admin como delegado). Tarea con responsable = específica; sin responsable = cualquiera la toma.
- 2026-10-27: Tareas de organización en modelo aparte (OrgTask): suman XP y nivel personal y desbloquean logros de nivel, pero NO cuentan para misiones diarias ni logros de cantidad de tareas personales (para la racha sí, desde 2026-12-08).
- 2026-10-27: Reabrir descuenta la XP pagada (igual que descompletar una personal). Quitar a alguien o que salga libera sus tareas pendientes.
- 2026-10-27: Ranking = XP ganada en tareas de esa organización (histórico), solo miembros actuales.
- 2026-11-03: Tiempo real con Server-Sent Events y revisión periódica en el servidor (firma barata cada 2,5 s por conexión), no con LISTEN/NOTIFY ni un servicio externo: no requiere conexiones persistentes a Postgres ni llaves, y funciona igual en local y en serverless (el stream dura 4 min y el navegador reconecta). Costo: 3 consultas indexadas por pestaña visible cada 2,5 s; suficiente para el tamaño del proyecto. Asignar notifica a quien recibe la tarea (no al asignarse uno mismo ni al editar sin cambiar responsable). Invitar notifica solo si el correo ya tiene cuenta; el aviso no contiene el enlace (el token sigue sin guardarse), lleva a la lista de invitaciones.
- 2026-11-03: Transferir propiedad: el dueño anterior queda como ADMIN (no MEMBER ni fuera) para no perder acceso de golpe; si quiere irse, sale después. Se confirma escribiendo el nombre de la organización porque no se puede deshacer sin el nuevo dueño. Avisa al nuevo dueño con una notificación (reusa taskTitle para el nombre de la organización en vez de agregar columna). Solo se elige entre miembros actuales.
- 2026-11-03: Atajos a organizaciones en el menú lateral (propuesta para usuario casual, aprobada por el usuario): lista bajo "Organizaciones" con un contador de lo que espera al usuario (sus tareas pendientes + revisiones que le pidieron). Se eligió el menú (no el dashboard ni el navbar) porque está en todas las páginas y en el menú móvil. Se calcula en cada carga del layout (2 groupBy + memberships).
- 2026-11-03: Arrastre táctil propio con Pointer Events (sin librería): solo para pointerType "touch"; el mouse sigue con DnD nativo de HTML5. Se activa con pulsación larga para no robarle el scroll a la página; una vez activo, un touchmove no pasivo bloquea el scroll y el auto-scroll en los bordes permite llegar a días fuera de pantalla. La tarjeta flotante se mueve con style.transform (sin re-render por movimiento). Tras soltar se cancela el clic para que las tareas de equipo (enlaces) no naveguen. La pista de arrastre cambia según `pointer-fine`/`pointer-coarse`.
- 2026-11-03: Vista semanal como agenda (un día por fila con todas sus tareas) en lugar de 7 columnas: las filas completas no caben en columnas de ~140 px y la agenda funciona igual en teléfono. Sin panel lateral: completar, editar, crear (+ por día) y arrastrar se hacen en la misma fila. La vista va en la URL (no se recuerda la última elegida).
- 2026-11-03: Revisión dirigida (decisión del usuario): una tarea asignada por un dueño/admin se envía a revisión a esa persona y solo ella recibe el aviso; si ya no es dueño/admin (o salió), el miembro elige. Las tomadas de la bolsa piden elegir dueño/admin al entregar. Cualquier dueño/admin puede seguir aprobando o devolviendo (por si el revisor no está); la tarjeta muestra "Revisa X" / "Te toca revisar". El backfill asigna assignedById = createdById en tareas asignadas existentes.
- 2026-11-03: Ranking mensual (decisión del usuario): cuenta tareas aprobadas (completedAt) dentro del mes en hora de Ciudad de México. Reemplaza al histórico. Se puede ver meses anteriores con `?mes=`; los futuros redirigen al actual. Reabrir una tarea la quita del mes en que se aprobó.

- 2026-10-27: Dashboard separa "Misiones personales" y "Tareas de organizaciones". La sección de equipo solo muestra pendientes mías o libres (no las de otros ni completadas) y solo permite Tomar/Soltar/Completar; gestionar (crear, editar, reabrir, eliminar) se hace en el tablero. Las acciones de organizaciones, tareas de equipo e invitaciones también revalidan "/".

- 2026-10-27: Cabecera del dashboard unificada (ProgressHero): nivel y estadísticas en un solo panel. "XP total" pasó al panel de nivel y su lugar en la franja lo ocupa "Pendientes". Las estadísticas cuentan solo misiones personales.

- 2026-10-27: Revisión de tareas de equipo: el miembro entrega (IN_REVIEW) y un OWNER/ADMIN aprueba (paga XP al miembro) o pide cambios con nota opcional. Las tareas propias de OWNER/ADMIN no pasan por revisión (ellos son los revisores). En revisión no se puede soltar ni editar. Quitar/salir devuelve también las tareas en revisión al pool. Dashboard: filtro "Por revisar" solo para quien puede revisar.

- 2026-10-28: Notificaciones guardadas en BD y creadas en la transacción de la revisión (no se pierden ni se duplican). Entrega por sondeo cada 30 s con la pestaña visible (sin WebSockets/SSE por ahora). Abrir la campana marca todo como leído. El último aviso mostrado como toast se recuerda en localStorage por usuario para no repetirlo al recargar.
- 2026-10-28: Calendario por fecha límite (no por fecha de completado). El mes va en la URL (`?mes=`) para poder compartir/volver; el día seleccionado es estado del cliente. Muestra las tareas de equipo asignadas a mí, solo lectura (se gestionan en el tablero). Dueños y admins ven además todas las tareas con fecha de sus organizaciones (decisión del usuario 2026-10-28); los miembros solo las suyas. `TASK_MANAGER_ROLES` en permissions.ts. "Vencida" = pendiente con fecha pasada; las que están en revisión no cuentan. Las acciones de tareas y de equipo revalidan `/calendario`.
- 2026-10-28: "Próximas fechas" en el dashboard usa la misma regla de visibilidad que el calendario (gerentes: todo el equipo; miembros: lo suyo). Solo lo que sigue abierto; las de equipo en revisión aparecen si vencen esta semana pero nunca como vencidas.
- 2026-10-28: Estadísticas sin librería de gráficas (HTML + Tailwind) para no sumar dependencias. Colores de series validados con el checker de dataviz sobre slate-900: personal #8b5cf6, bonos #d97706, equipo #0284c7 (en ese orden de apilado). La XP cuenta lo que sigue cobrado hoy (descompletar resta). Racha = misma regla que el dashboard (`getStreakDates`). "A tiempo" = completada el día límite o antes (APP_TIME_ZONE).
- 2026-10-28: Historial derivado de las tablas existentes (sin tabla de eventos): muestra solo lo que sigue en pie, igual que la XP; descompletar o reabrir lo quita. Paginación por cursor de instante (`antes`), extendiendo la página cuando hay empates (misión + bono comparten `now`).
- 2026-12-08: Las tareas de equipo cuentan para la racha (dashboard, estadísticas y logros de racha) y no para misiones diarias. Cuentan ya aprobadas, en el día en que se entregaron (`submittedAt`, o `completedAt` si no hubo revisión), para que una revisión lenta no cueste el día. Reabrir o eliminar la tarea quita ese día de la racha; los logros ya ganados se conservan.
- 2026-12-08: 20 logros. Para agregar uno: entrada en CHALLENGES (`gamification/achievements.ts`), su dato en `getAchievementStats` y el icono en AchievementIcon; el logro final se ajusta solo y quien ya lo tiene lo conserva. Abrir /logros otorga los ya cumplidos, así los logros nuevos son retroactivos.
- 2026-12-08: Subidas de nivel en tabla LevelUp, desde esta fecha (las anteriores no se reconstruyen: borrar tareas conserva la XP, así que las fechas serían inventadas). Todo cambio de XP debe pasar por `addUserXp`. Si se pierde XP y baja el nivel, la subida sale del historial.
- 2026-12-08: La vista del calendario se recuerda por navegador con una cookie escrita en el cliente (si la pusiera la petición, un prefetch la cambiaría).
- 2026-12-08: "A tiempo" en tareas de equipo = entregada (`submittedAt`) a más tardar el día límite, aunque se apruebe después (estadísticas personales y de equipo). Las completadas se agrupan por día de aprobación, igual que el ranking.

## Pendientes / deuda técnica
En curso — organizaciones (idea del usuario 2026-10-26)
- [x] Perfil: nombre, apellidos, usuario; login con correo o usuario.
- [x] Organizaciones, roles (Dueño/Admin/Miembro), invitaciones por correo (nodemailer; sin SMTP → consola + copiar enlace), página para aceptar invitación.
- [x] Transferir la propiedad de una organización (el dueño anterior queda como admin).
- [x] Límite de invitaciones: 20 por hora por persona (todas sus organizaciones).
- [x] Tablero de la organización: asignar o dejar libre, tomar/soltar tareas, XP al instante al nivel personal, ranking, el jefe puede reabrir.
- [x] Ranking mensual con navegación entre meses.
- [ ] Ranking: mostrar al ganador del mes anterior o un histórico total (opcional).
- [x] Avisar al miembro cuando su tarea se aprueba o se devuelve (campana + toast).
- [x] Avisar al dueño/admin cuando le envían una tarea a revisión (el que la asignó o el elegido).
- [x] Notificaciones en tiempo real (SSE, respaldo por sondeo) y avisos de asignación e invitación (aceptar/rechazar desde Organizaciones).
- [x] Notificaciones: LISTEN/NOTIFY de Postgres en lugar de revisar cada 2,5 s por stream (trigger `notification_changed` + NotificationHub); sondeo solo como respaldo.
- [ ] Al desplegar: LISTEN necesita una conexión directa a Postgres (no un pooler en modo transacción como PgBouncer/Supavisor :6543). Si la URL es de pooler, el hub no escucha y la campana vuelve al sondeo de 2,5 s; agregar una URL directa aparte si pasa.
- [x] Las tareas de organización cuentan para la racha, no para misiones diarias (decisión del usuario).

Prioridad 1 — entorno
- [x] Build roto en `TaskCard.tsx` (import inexistente) y lógica de dificultad duplicada.
- [x] Gestor único pnpm.
- [x] `.env.example`, `prisma.config.ts`, esquema Prisma, `src/lib/prisma.ts`.
- [x] `.env` local creado y primera migración `init` aplicada.
- [x] Mapeo Difficulty enum ↔ etiqueta UI (`DifficultyStyles[difficulty].label`).
- [x] Git: remoto `origin` = github.com/AldairGarciaM/TaskQuest. Trabajo en ramas; el usuario revisa y fusiona (no abrir/fusionar PRs ni hacer `git pull` sin su visto bueno).

Prioridad 2 — funcionalidad
- [x] Auth (NextAuth v4): login, registro, logout, proxy y `requireUser()`.
- [x] Límite de intentos: login 5 fallos/15 min por cuenta y 30 intentos/15 min por IP; registro 5 cuentas/hora por IP.
- [ ] Límite por IP depende de `x-real-ip`/`x-forwarded-for`: en producción confiar solo en los que pone el proxy (falsificables si no).
- [x] Recuperar contraseña por correo; al cambiarla se cierran todas las sesiones.
- [x] Cambiar contraseña desde /configuracion (cierra las demás sesiones; la actual se renueva).
- [x] Editar nombre, usuario y correo desde /configuracion, con diálogo de confirmación.
- [ ] Confirmar por correo el cambio de correo (por ahora se aplica directo, decisión del usuario).
- [x] CRUD de tareas con Server Actions + validación en servidor.
- [x] XP y nivel calculados en servidor al completar tareas.
- [x] Dashboard con datos reales, estado vacío, `loading.tsx` y `error.tsx`.
- [x] Misiones diarias, racha y logros.
- [x] Calendario mensual.
- [x] Estadísticas personales.
- [x] Historial de actividad.
- [x] Historial: subidas de nivel (en Todo y Logros).
- [x] Historial: tareas de equipo reabiertas por un dueño/admin (con XP descontada y aviso en la campana). Las misiones personales que uno mismo desmarca siguen saliendo del historial sin evento (es deshacer).
- [x] Estadísticas de equipo para dueños/admins.
- [x] Calendario: arrastrar misiones personales para cambiar la fecha.
- [x] Unirse a una organización con código (además de la invitación por correo).
- [x] Calendario: dueños/admins arrastran tareas de equipo pendientes; el asignado recibe aviso.
- [x] Calendario: vista semanal (agenda).
- [x] Calendario: arrastre táctil (mantener presionado y arrastrar).
- [x] Calendario: recordar la última vista elegida.
- [ ] Pruebas de integración dependen de la hora real: si cruzan la medianoche de Ciudad de México podrían fallar (bajo riesgo).

Prioridad 3 — UX
- [x] Navegación del sidebar con `<Link>`.
- [x] Responsive en móvil: menú lateral en Sheet bajo lg, navbar compacto, márgenes menores, filtros y barras de herramientas que se envuelven.
- [x] Tema oscuro coherente con tokens; una sola librería de iconos (Lucide; se quitó @phosphor-icons/react).
- [ ] Migrar las clases `slate-*` del código propio a tokens (opcional: hoy coinciden en color).
- [x] `aria-label` en botones de icono del navbar; metadata y `lang="es"`.
- [x] Quitar fuentes sin uso en `layout.tsx` (Geist y Geist Mono).
- [x] Motion (con `useReducedMotion`) y Sonner en misiones.
- [x] Los componentes shadcn usan los tokens oscuros; se quitaron las sobreescrituras de color en dropdowns, sheets, checkbox, card, avatar y toasts.

Prioridad 4 — estabilidad
- [x] Tests unitarios y de integración en el repo (Vitest).
- [x] Tests e2e de navegador (Playwright) para el flujo de UI.

## Historial
- 2026-12-09: Rama `feat/notifications-listen-notify` (sobre `feat/history-reopened`): la campana en vivo usa LISTEN/NOTIFY (trigger + NotificationHub) con sondeo de respaldo. Arreglado `tests/integration/setup.ts` (cada archivo volvía a agregar `_test` a DATABASE_URL) y la prueba del stream (contaba eventos incompletos). 323 de Vitest + 7 e2e pasan, build OK.
- 2026-12-09: Rama `feat/history-reopened` (sobre `test/e2e`): el historial registra las tareas de equipo reabiertas (migración `org_task_reopening`) y la campana avisa a quien la completó. 320 pruebas pasan, build OK.
- 2026-12-08: Rama `test/e2e` (sobre `main`): 7 pruebas de navegador con Playwright. 7 e2e + 317 de Vitest pasan, build OK.
- 2026-12-08: `feat/org-stats` (con las ramas apiladas) y `chore/visual-debt` fusionadas a `main` a petición del usuario.
- 2026-12-08: Rama `feat/org-stats` (sobre `feat/level-history-calendar-view`): estadísticas de equipo para dueño/admin. 317 pruebas pasan, build OK.
- 2026-12-08: Rama `feat/level-history-calendar-view` (sobre `feat/more-achievements`): subidas de nivel en el historial (migración `level_up`) y el calendario recuerda la última vista. 313 pruebas pasan, build OK.
- 2026-12-08: Rama `feat/more-achievements` (sobre `feat/team-tasks-streak`): 10 logros nuevos (20 en total), el último es obtener todos los demás. 311 pruebas pasan, build OK.
- 2026-12-08: Rama `feat/team-tasks-streak` (sobre `feat/realtime-notifications`): las tareas de equipo cuentan para la racha, no para misiones diarias. 309 pruebas pasan, build OK (requiere Node 20: `nvm use 20.19.3`).
- 2026-11-03: Rama `feat/realtime-notifications` (sobre `main`): campana en tiempo real (SSE), avisos de asignación e invitación, aceptar/rechazar invitaciones en /organizaciones, migración `notification_assigned_invited`. 307 pruebas pasan, build OK.
- 2026-11-03: Rama `chore/visual-debt` (sobre `main`): una sola librería de iconos (Lucide), solo JetBrains Mono, tokens shadcn con la paleta oscura real y `dark` fijo en <html>; se quitaron sobreescrituras de color. 296 pruebas pasan, build OK.
- 2026-11-03: `feat/org-transfer-ownership` (fast-forward) y `feat/calendar-touch-drag` (merge commit, ambas salían de `main`) fusionadas a `main` con permiso del usuario, que las probó (incluido el arrastre en dispositivo táctil).
- 2026-11-03: Rama `feat/calendar-touch-drag` (sobre `main`): arrastre táctil en el calendario (mes y semana) con pulsación larga, tarjeta flotante y auto-scroll. 288 pruebas pasan, build OK.
- 2026-11-03: Rama `feat/org-transfer-ownership` (sobre `main`): transferir la propiedad de una organización desde Miembros, aviso al nuevo dueño, migración `org_ownership_transferred`. 292 pruebas pasan, build OK.
- 2026-11-03: `feat/calendar-week` y `feat/sidebar-orgs` fusionadas a `main` (fast-forward) con permiso del usuario, que las probó.
- 2026-11-03: Rama `feat/sidebar-orgs` (sobre `feat/calendar-week`): atajos a mis organizaciones en el menú lateral y móvil con contador de pendientes; getSidebarOrganizations. 284 pruebas pasan, build OK.
- 2026-11-03: Rama `feat/calendar-week` (sobre `main`): vista semanal del calendario tipo agenda, selector Mes/Semana en la URL; lógica del calendario extraída a useCalendarTasks y entries.tsx (la vista mensual se comporta igual). 283 pruebas pasan, build OK.
- 2026-11-03: `feat/org-ranking-monthly` y `feat/org-task-reviewer` fusionadas a `main` (fast-forward) con permiso del usuario, que las probó.
- 2026-11-03: Rama `feat/org-task-reviewer` (sobre `feat/org-ranking-monthly`): aviso al gerente que asignó la tarea cuando se envía a revisión; elegir revisor en tareas libres; migración `org_task_reviewer` (assignedById, requestedReviewerId, ORG_TASK_SUBMITTED). 278 pruebas pasan, build OK.
- 2026-11-03: Rama `feat/org-ranking-monthly` (sobre `main`): ranking de la organización por mes con flechas, `startOfDayInZone` y `monthBounds`. 274 pruebas pasan, build OK.
- 2026-11-03: `feat/change-password`, `feat/mobile-layout`, `feat/missions-page`, `feat/edit-profile`, `feat/calendar-drag`, `feat/calendar-drag-org`, `feat/org-join-code` y `feat/dashboard-task-summary` fusionadas a `main` (fast-forward) con permiso del usuario, que las probó el 2026-10-30.
- 2026-10-30: Rama `feat/dashboard-task-summary` (sobre `feat/org-join-code`): el dashboard muestra un "Resumen de tareas" en dos columnas (En curso | Completadas) con personales y de equipo; TaskList pierde el modo preview; OrgTaskCard acepta `organization` para mostrar su nombre. 270 pruebas pasan, build OK.
- 2026-10-30: Misma rama `feat/org-join-code`: /organizaciones con Nueva | Unirse en dos columnas, y Miembros con lista | opciones para agregar. 267 pruebas pasan, build OK.
- 2026-10-30: Rama `feat/org-join-code` (sobre `feat/calendar-drag-org`): unirse a organizaciones con código, panel del código en Miembros, migración `org_join_code`. 267 pruebas pasan, build OK.
- 2026-10-30: Rama `feat/calendar-drag-org` (sobre `feat/calendar-drag`): dueños/admins arrastran tareas de equipo en el calendario, notificación ORG_TASK_RESCHEDULED al asignado, migración `org_task_rescheduled`. 255 pruebas pasan, build OK.
- 2026-10-30: Rama `feat/calendar-drag` (sobre `feat/edit-profile`): arrastrar misiones a otro día en el calendario, Deshacer, editar desde el panel del día. 248 pruebas pasan, build OK.
- 2026-10-30: Rama `feat/edit-profile` (sobre `feat/missions-page`): editar nombre, apellidos, usuario y correo en /configuracion con confirmación; requireUser lee el perfil de la base. 243 pruebas pasan, build OK.
- 2026-10-29: Rama `feat/missions-page` (sobre `feat/mobile-layout`): página /misiones, dashboard con resumen de 5 misiones, búsqueda y filtro por dificultad.
- 2026-10-29: Rama `feat/mobile-layout` (sobre `feat/change-password`): navegación móvil con Sheet, navbar y márgenes adaptados, ajustes de tarjetas y filtros. Build OK (sin revisión visual en navegador).
- 2026-10-29: Rama `feat/change-password` (sobre `main`): página /configuracion, cambiar contraseña, engrane del navbar enlazado. 238 pruebas pasan, build OK.
- 2026-10-29: Rama `feat/auth-taglines` (sobre `feat/password-reset`): la frase del panel de login/registro rota entre 6 mensajes con efecto de máquina de escribir. Build OK. `feat/rate-limit`, `feat/password-reset` y `feat/auth-taglines` fusionadas a `main` (fast-forward) con permiso del usuario.
- 2026-10-29: Rama `feat/password-reset` (sobre `feat/rate-limit`): recuperar contraseña por correo, sessionVersion para revocar sesiones, avisos en el login. 232 pruebas pasan, build OK.
- 2026-10-29: Rama `feat/rate-limit` (sobre `main`): tabla RateLimit, límites de login, registro e invitaciones. 220 pruebas pasan, build OK.
- 2026-10-28: Rama `feat/history` (sobre `feat/stats`): página /historial con filtros y paginación. 205 pruebas pasan, build OK.
- 2026-10-28: Rama `feat/stats` (sobre `main`): página /estadisticas con indicadores y gráficas. 201 pruebas pasan, build OK.
- 2026-10-28: Rama `feat/dashboard-upcoming` (sobre `feat/calendar-team`): sección "Próximas fechas" en el dashboard y `?dia=` en el calendario. 190 pruebas pasan, build OK.
- 2026-10-28: Rama `feat/calendar-team` (sobre `feat/calendar`): dueños/admins ven las tareas de todo su equipo en el calendario; texto "Asignada a X" / "Realizada por X". 181 pruebas pasan, build OK.
- 2026-10-28: Rama `feat/calendar` (sobre `main`): página /calendario, helpers puros de mes, completar/crear misiones desde el calendario, toasts de completar extraídos a `completion.tsx`. 180 pruebas pasan, build OK.
- 2026-10-28: Rama `feat/org-task-notifications` (sobre `feat/org-task-review`): modelo Notification, aviso al aprobar ("¡Tarea aprobada! +X XP") o pedir cambios, campana en el navbar con contador y toasts. 163 pruebas pasan, build OK. Fusionada a `main` (fast-forward) con permiso del usuario.
- 2026-10-27: Rama `feat/org-task-review` (sobre `feat/dashboard-hero`): flujo de revisión de tareas de equipo (entregar → aprobar / pedir cambios), enum OrgTaskStatus.
- 2026-10-27: Rama `feat/dashboard-hero` (sobre `feat/dashboard-org-tasks`): rediseño de nivel + estadísticas en ProgressHero; se eliminaron StatsCard y xpHeroCard.
- 2026-10-27: Rama `feat/dashboard-org-tasks` (sobre `feat/org-board`): sección "Tareas de organizaciones" en el dashboard, hook useOrgTaskActions compartido.
- 2026-10-27: Rama `feat/org-board` (sobre `feat/organizations`): modelo OrgTask, tablero con tareas asignadas o libres, tomar/soltar/completar/reabrir, ranking, pestañas Tablero/Miembros. 137 pruebas pasan, build OK.
- 2026-10-27: Rama `feat/organizations`: modelos Organization/Membership/Invitation, roles, invitaciones con enlace de un solo uso, páginas /organizaciones, /organizaciones/[slug] e /invitaciones/[token], AuthShell extraído. 118 pruebas pasan, build OK.
- 2026-10-23: Auditoría inicial del proyecto retomado y creación de este mapa.
- 2026-10-26: Rama `feat/user-profile`: firstName/lastName/username, login con correo o usuario, migración con backfill. 86 pruebas pasan. Usuario demo: `demo` / `demo@taskquest.local`.
- 2026-10-26: Rama `feat/daily-missions-achievements`: migración, misiones diarias, logros, página /logros, sidebar con navegación. 81 pruebas pasan; smoke test con usuario demo.
- 2026-10-26: Rama `feat/dashboard-states`: loading skeleton y error boundary del dashboard.
- 2026-10-26: Rama `test/vitest`: Vitest con 61 pruebas (unit + integración de Server Actions y login).
- 2026-10-26: Rama `feat/tasks`: CRUD de misiones, XP/nivel/racha reales, dashboard conectado, Sonner + Motion. Verificado: typecheck, lint, build, checks de xp/racha y 32 pruebas e2e de Server Actions contra `next start` (validación, XP sin duplicar en paralelo, aislamiento entre usuarios, sin sesión).
- 2026-10-26: Rama `feat/auth`: login/registro/logout con NextAuth Credentials + JWT, proxy de rutas, dashboard protegido. Probado con curl contra `next start` (redirects, login correcto/incorrecto, sesión, callbackUrl externo ignorado).
- 2026-10-26: Remoto GitHub configurado; Fase 1 subida en rama `chore/phase-1-setup`. Rama `feat/database`: `.env` local + migración `init` aplicada (tablas User, Task).
- 2026-10-23: Fase 1 — build arreglado (TaskCard usa DifficultyStyles), pnpm único, Prisma 7 configurado (schema User/Task, config, cliente singleton), `.env.example`, scripts db:*.
