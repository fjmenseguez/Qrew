# UI / UX — Platform Design Language

**Status:** Accepted  
**Source of truth for Light:** Distillery Pulse (screens attached in product kickoff).  
**Themes:** `light` (Pulse) and `dark` (same language, inverted surfaces).  
**Implementation:** CSS custom properties + Tailwind + shadcn/ui. Never hard-code hex in feature components.

Hiding UI is not authorization. Theme and layout never replace server-side RBAC/entitlements.

---

## 1. Product feel

Pulse is a **calm operations console**, not a marketing site and not a dense ERP.

- Cool ice-blue canvas, white elevated surfaces, Distillery cyan as the only brand accent.
- Generous whitespace. One primary action per page.
- Information hierarchy: page title → helper copy → filters/tools → records.
- Color is semantic. Decorative color is forbidden.
- Motion is short and functional (150–200ms). No bounce, no gradients on chrome.

If a new screen would not look at home next to Pulse Clients / Board / Users, it is wrong.

---

## 2. Themes

Default: **light**. Persist preference per user (`localStorage` until profile settings exist, then account setting). First visit is always Pulse light; dark is an explicit user choice.

`dark` keeps the same radii, type scale, spacing, and component anatomy. Only tokens change.

### 2.1 Light (Pulse)

| Token | Value | Use |
|---|---|---|
| `--bg-canvas` | `#EEF3F9` | App background behind cards |
| `--bg-sidebar` | `#F3F6FB` | Left navigation |
| `--bg-header` | `#FFFFFF` | Top bar |
| `--bg-surface` | `#FFFFFF` | Cards, dialogs, dropdowns, table shells |
| `--bg-muted` | `#F5F8FC` | Filter wells, nested rows, input fill |
| `--bg-sidebar-active` | `#E4F4FA` | Active nav pill |
| `--border` | `#E3EAF3` | Hairline on cards/tables/inputs |
| `--border-strong` | `#C9D5E4` | Focused or emphasized chrome |
| `--text-primary` | `#16324F` | Titles, names, body |
| `--text-secondary` | `#5B6F86` | Helper copy, column headers, meta |
| `--text-muted` | `#8B9BB0` | Placeholders, timestamps, empty “—” |
| `--text-on-brand` | `#FFFFFF` | Text on cyan buttons / navy pills |
| `--brand` | `#1EB6C9` | Logo, primary buttons, active nav, key headings |
| `--brand-hover` | `#1799AA` | Primary hover |
| `--brand-soft` | `#E5F7FA` | Soft brand chips / selected filters |
| `--nav-navy` | `#1B3A52` | Inactive nav icons/labels, Admin badge, Active status |
| `--tutorial` | `#E67E22` | Tutorial nav group only |
| `--danger` | `#E5484D` | Delete / destructive / rejected / overdue |
| `--danger-soft` | `#FDECEC` | Danger tint |
| `--success` | `#2F9E44` | Accepted, on-time, positive metrics |
| `--success-soft` | `#E8F6EC` | Success chips |
| `--warning` | `#E67700` | Scheduled / attention numbers |
| `--info` | `#3B82F6` | Assigned / informational rail |
| `--purple` | `#7C5CFC` | Alternate pipeline stage rail |
| `--shadow` | `0 1px 2px rgba(22, 50, 79, 0.04)` | Cards sit with border first; shadow is barely visible |

### 2.2 Dark

Same hue family. Surfaces stay **navy-slate**, never pure black. Brand cyan is slightly brighter so it still reads as Distillery.

| Token | Value | Use |
|---|---|---|
| `--bg-canvas` | `#0E1624` | App background |
| `--bg-sidebar` | `#111B2C` | Left navigation |
| `--bg-header` | `#121C2E` | Top bar |
| `--bg-surface` | `#18233A` | Cards / dialogs |
| `--bg-muted` | `#1E2B44` | Nested wells |
| `--bg-sidebar-active` | `#163445` | Active nav pill |
| `--border` | `#2A3B55` | Hairlines |
| `--border-strong` | `#3D5270` | Emphasis |
| `--text-primary` | `#E8EEF6` | Titles, body |
| `--text-secondary` | `#A8B7C9` | Helper / headers |
| `--text-muted` | `#7D8DA3` | Placeholders |
| `--text-on-brand` | `#062228` | Text on cyan buttons |
| `--brand` | `#3DCFE0` | Primary accent |
| `--brand-hover` | `#63DCE9` | Hover |
| `--brand-soft` | `#13424A` | Soft chips |
| `--nav-navy` | `#C5D4E4` | Inactive nav |
| `--tutorial` | `#F0A35A` | Tutorial nav |
| `--danger` | `#F07178` | Destructive |
| `--danger-soft` | `#3A1E24` | Danger tint |
| `--success` | `#5BD67A` | Positive |
| `--success-soft` | `#163424` | Success tint |
| `--warning` | `#F0A04A` | Attention |
| `--info` | `#6BA4FF` | Info rail |
| `--purple` | `#A78BFA` | Stage rail |
| `--shadow` | `0 1px 2px rgba(0, 0, 0, 0.35)` | Elevation |

Dark mode **does not** invert photographs, avatars, or pipeline rail colors into complementary hues. Rails stay the same semantic family.

---

## 3. Typography

- Font: **Inter** (or the system-ui stack Inter-first). Never display/serif fonts in the product shell.
- Page title: 22–24px, semibold, `--text-primary`. Exception: personalized welcome first name may use `--brand`.
- Section title inside a card: 14–16px, semibold.
- Body: 14px, regular, line-height 1.45.
- Helper under title: 13px, `--text-secondary`.
- Meta (IDs, dates, counts): 12px, `--text-muted`.
- Table/column headers: 12px, medium, `--text-secondary`.
- Buttons: 13–14px, medium.
- Do not use font sizes above 24px in the app shell.
- Do not uppercase body copy. Small labels like `FILTERS`, nav group titles (`TUTORIALS`, `ADMIN`), and the product wordmark may be tracked uppercase at 11px.

---

## 4. Layout shell (every authenticated page)

```
┌─────────────────────────────────────────────────────────────┐
│ Logo + product   centered search   role chip + user menu    │  56px header
├────────────┬────────────────────────────────────────────────┤
│            │ back  Title                         Primary CTA│
│  Sidebar   │       Helper copy                              │
│  232px     │                                                │
│            │  filters / tools                               │
│            │  content surface(s)                            │
└────────────┴────────────────────────────────────────────────┘
```

- Header is white (light) / elevated navy (dark), full width, thin bottom border.
- Search is a **centered pill** in the header (max-width ~420px), placeholder like “Search by …”.
- Sidebar is **icon + label**, not icon-only on desktop. Active item: soft brand pill, brand-colored icon and label.
- Nav groups: primary (neutral navy/cyan), **Tutorials** (orange labels), **Admin** (section label + list).
- Content padding: 24px. Card radius: **16px**. Control radius: **10px**. Pills: **999px**.
- Primary CTA is top-right of the page header: cyan, `+` icon + verb (“Add client”, “New ticket”).
- Back chevron returns to the parent list; do not invent extra chrome.

Collapsed sidebar (tablet) and a bottom/top pattern for mobile come later; desktop Pulse layout is the v1 contract.

---

## 5. Component patterns

Reuse these anatomies. Do not invent a third card style.

### 5.1 Catalog list (Clients, Stacks)

White card. Title “All {entities} (n)”. Columns: Name | In use | Added | row actions.  
In-use empty = em dash `—`. In-use present = soft brand/info pill (“3 tickets”).  
Row actions: Edit (navy/muted) · Delete (danger, icon + word). Hairline rows, no zebra, no row shadows.

### 5.1b Data grids (every catalog table)

White card, sticky header, hairline rows. This is the default for paged results (Accounts, Jobs, Users, Timesheets, Talent, logs, etc.).

- Column headers are **sortable** (click cycles ascending → descending → off). Indicator is a small chevron, not a new color.
- A **filter row** sits under the headers: one control per data column (`col.<key>` to the API). Filtering is not limited to the current page.
- Footer pager: **“Showing X–Y of T {noun}”**, then page buttons for **current ± 2**, plus first and last when they are outside that window. Previous/Next stay available. Do not infinite-scroll catalogs.
- Any user action that changes the grid (sort, filter, page) shows the **table skeleton inside the card** until the new page arrives.

### 5.2 People list (Users)

Identity cell = avatar + **name** + email under. Inline role `<select>`. Status as solid navy pill (`Active`) or muted gray pill (`Disabled`). Row actions: Edit · Deactivate/Reactivate (never both primary). Local search on the card, top-right.

### 5.3 Settings sections

Stacked white cards. Section title + one-line description. Controls (toggle, select) aligned to the trailing edge. Helper text under the control label, not in a tooltip unless the copy is long.

### 5.4 Kanban / pipeline

Equal-width columns. Column header: colored dot + uppercase name + count.  
Cards: white, 12–16px radius, **4px semantic left rail**, title, ticket id, date chip, assignee avatar.  
No heavy shadows. Filters sit in a single row under the page header: labeled `FILTERS` + selects + date range + view toggles.

Stage rails (recruiting and delivery boards reuse this):

| Meaning | Rail |
|---|---|
| Assigned / new | `--info` |
| Scheduled / in progress | `--purple` |
| Happened / delivered | `--success` |
| Accepted / won | `--success` |
| Rejected / lost | `--danger` |
| Parked / did not happen | `--text-muted` |

### 5.5 Dashboard metrics

Row of equal white metric cards. **The number carries the color**, the card chrome stays neutral. Caption is small, muted, above or below the number. Do not color the entire card.

### 5.6 Grouped directory (Teams)

Chip filter bar (selected chip = filled navy/brand). Then a responsive grid of grouped cards: group title + count, list of people with trailing text action (“Book”).

### 5.7 Buttons

| Kind | Style |
|---|---|
| Primary | Solid `--brand`, white/on-brand text, 36px height |
| Secondary | White surface, `--border`, `--text-primary` |
| Ghost | No fill, muted icon+label (Edit) |
| Destructive | Ghost or text, `--danger` — never solid red for default delete in tables |
| Disabled | 40% opacity, `not-allowed` |

One primary button per view. Secondary actions stay ghost.

### 5.8 Inputs

White (light) / muted (dark), 36–40px, 10px radius, 1px `--border`. Placeholder `--text-muted`. Focus: 2px `--brand` ring, no glow. Selects match inputs. Toggles: track gray off, brand on.

### 5.9 Status chips

Solid navy for “system on” (`Active`, `Admin`). Soft tint + colored label for counts. Danger/success text for SLA states (`Overdue`, `Still on time`) — text + optional icon, not a rainbow of fills.

### 5.10 Avatars

Circle 28–32px. Photo if present; else initials on a **success-green** field (Pulse pattern) or a deterministic hue from the name — pick one in implementation and keep it. Never squares.

---

## 6. Interaction & states

Every data view implements:

| State | Treatment |
|---|---|
| Loading | Skeleton inside the existing card shape (no centered spinner-only page) |
| Empty | Short sentence + the page’s primary CTA |
| Error | Inline alert in the content column; destructive color + retry |
| Partial | Show data; flag the failed widget only |
| Dense tables | Sticky header inside the card; paginate — do not infinite-scroll admin catalogs |

Destructive actions confirm. Impersonation / read-only sessions show a persistent banner (Pulse Settings).

Focus order follows visual order. Skip link to main content. Contrast ≥ WCAG AA on text and interactive chrome in **both** themes.

---

## 7. Motion, icons, density

- Icons: Lucide (or equivalent), 16–18px, stroke 1.75. Sidebar 18px.
- Do not mix icon families.
- Hover on rows: `--bg-muted`, not a lift/shadow.
- Dialogs: 200ms fade + 8px translate. No spring.
- Default density is comfortable (Pulse). Compact density is allowed on boards only.

---

## 8. What not to do

- Gradients on headers, buttons, or nav.
- Heavy drop shadows, glassmorphism, neon dark mode.
- Purple/pink “SaaS startup” palettes. Brand is cyan + navy.
- Coloring whole metric cards.
- More than one primary button in a header.
- Custom fonts per module.
- Module-specific layout shells. CRM, Recruiting, Talent, etc. all use this chrome.
- Hiding an action in the UI as a substitute for an API permission check.

---

## 9. Engineering contract

1. Tokens live in `packages/ui` as CSS variables on `:root` and `.dark`.
2. Feature apps consume Tailwind semantic classes (`bg-canvas`, `text-primary`, `bg-brand`), never raw Pulse hex.
3. Theme toggle sets `class="dark"` on `html` (or equivalent) and stores preference.
4. shadcn primitives are restyled to these tokens; do not keep shadcn defaults (zinc + black buttons).
5. New components go through `packages/ui` if they appear in more than one module.
6. Visual QA: compare light screens against Pulse Clients, Board, Users, Settings. Dark is the same geometry with dark tokens.

---

## 10. Page checklist (Definition of Done — UI)

- [ ] Uses the shell (header search, sidebar, page title, one primary CTA)
- [ ] Light matches Pulse; dark uses the dark tokens above
- [ ] Loading / empty / error exist
- [ ] Destructive is red and confirmed
- [ ] Keyboard focus visible
- [ ] No raw hex in the feature module
- [ ] Nav item hidden when module/feature not entitled — API still enforces
