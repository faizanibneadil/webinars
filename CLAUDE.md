# Webinars

Live classes for one teacher's students: Payload CMS 4 + Next.js 16 on Cloudflare Workers
(D1 database, R2 files), live rooms on Cloudflare RealtimeKit with our own UI.

## Skills to use

- **Payload work:** read `node_modules/payload/skills/payload/SKILL.md` first.
- **Next.js:** the docs that ship with the package, `node_modules/next/dist/docs/`.
- **UI work:** `.claude/skills/ui-ux-pro-max` (or `/demolab:gemini-frontend-design` for a new page).
- **React and Next.js code:** `.claude/skills/vercel-react-best-practices` and
  `.claude/skills/vercel-composition-patterns`.

## Code rules

- **Small files.** One component or function per file, about 200 lines at most. A file that
  does two jobs is split.
- **Clear names.** Files and functions say what they do (`canManageWebinar`, `CameraBubble`),
  not how they were built.
- **No build history in code.** Comments explain *why* the code is the way it is. Never write
  task numbers, QA issue codes ("M1", "L4") or workstream names ("W3"); history stays in git.
- **Styling is Tailwind CSS + shadcn/ui.** Style with Tailwind classes; take building blocks from
  `src/components/ui` (add more with `pnpm dlx shadcn@latest add <name>`, then point the `cn`
  import back to `@/lib/utils` and drop the `cn` and `next-themes` packages it adds), icons from
  `lucide-react`. Brand colours are Tailwind colours (`bg-board`, `text-chalk`, `bg-marigold`,
  `text-muted-foreground`...) mapped in `src/app/(frontend)/styles/theme.css`; fonts are
  `font-display` (Bricolage Grotesque) and `font-sans` (Inter).
- **Old global CSS is legacy.** The partials in `src/app/(frontend)/styles/` style the screens not
  yet rebuilt. Add no new global class names there; a screen moved to Tailwind drops its partial.
- **Server first.** Pages load data on the server; client components only where there is
  interaction.
- **Tests with every change**, for the feature it touches. UI changes are checked on a phone
  and a laptop width.
- **Deleting means the trash.** App code calls `moveToTrash`, never `payload.delete`, for people's
  records; a collection's delete access goes through `trashOrAdminDelete`. Raw SQL has to leave out
  rows with `deleted_at` itself.
- **No over-engineering.** Build what the task asks for, nothing extra. Anything used in only
  one place stays next to that place; it moves to a shared folder when a second place needs it.

## Folder layout

All code follows this layout. Put new code in the folder its job belongs to.

```
src/
  app/
    (frontend)/             routes: page.tsx, layout.tsx, loading.tsx only
    (payload)/              Payload admin and API routes
  access/                   global access, one function per file
    utilities.ts            role checks (checkIsAdmin, checkCanTeach) and Role types
  collections/
    <Name>/
      index.ts              the collection config
      access/               this collection's access, built from global access
      hooks/                this collection's Payload hooks
      components/<Name>/    UI that shows this collection's data (index.tsx, parts beside it)
      utilities/            helpers only this collection uses (one function per file)
    <Name>.ts               a small collection with no own access or hooks stays one file
  components/
    ui/                     shadcn components (lowercase files; the PascalCase files are
                            older primitives, replaced as screens move to shadcn)
    <PascalName>/index.tsx  every other component in its own folder; parts only it uses
                            sit beside index.tsx (LiveRoom, AppShell...)
    PayloadComponents/      custom components for the Payload admin panel (none yet)
  fields/                   Payload fields used by more than one collection
  hooks/                    Payload hooks used by more than one collection
  lib/                      small shared modules: utils.ts (cn), constants (site, authRules, username),
                            actionResult types, the request cache, loginRateLimit
    realtimekit/            RealtimeKit: REST client (api/), presets, meeting setup,
                            participant tokens, webhook handling, recording copies
  utilities/                one helper per file, named after the function (data loaders,
                            page guards, React hooks such as useFocusFirstError)
  providers/<Name>/         React context providers
  actions/                  server actions used by pages (one file per area)
  endpoints/                custom Payload endpoints; endpoints/realtimekit/ for live classes
  services/                 server logic shared by server actions and endpoints;
                            services/liveClass/ for join, start, end, removal, recording
  db/                       database helpers (D1)
  migrations/
  payload.config.ts
tests/
  int/<area>.int.spec.ts    named by what they test (auth-login, enrollments, live-room-server)
  e2e/
```

Access rules:

- A global access function in `src/access/` never knows about one collection's fields.
- A collection's rule lives in that collection's `access/` folder and imports the global
  pieces it needs. It moves to `src/access/` only when a second collection needs it.
- Access helpers that answer "who may see or run this class" (`getAccessScope`, the
  `*Where` builders, `canAccessWebinar`, `canManageWebinar`, `isStaffOfDoc`, `webinarRole`,
  `isRemoved`) live in `src/utilities/`, so collections, API routes and pages share one set
  of rules.

## Commands

- `pnpm test:int` runs the integration tests (needs `PAYLOAD_SECRET` in `.env`; copy
  `.env.example`). Tests share one local D1 file and run one file at a time.
- `pnpm exec tsc --noEmit` type checks; `pnpm lint` lints.
- `pnpm generate:types` after a collection's fields change; `pnpm payload migrate:create`
  for a schema change.
