# Target layout — incremental plan

Goal: move pi-web's shell toward the reference mock **without deleting any widget**.
Every phase is its own commit, verified with a screenshot at 2000×986 and green
`npm test` / `tsc --noEmit`. Nothing is thrown away: the toolbar actions, the files
tree, the session menu, terminals and agent tabs all keep a home — some of them
move, some get quieter.

## Where the mock differs from today's build

| Area | Today | Mock |
| --- | --- | --- |
| Palette | `#1a1a1a` bg, `#242424` panel, blue accent `#a4c2f4`, ambient glow + `backdrop-filter` glass layer | near-black neutral canvas, flat surfaces, hairline `1px` separators, no glow, no blur |
| Shell | sidebar \| chat (each column has its own 36px bar with icon cells) | sidebar \| chat \| right "start" panel, one continuous vertical rhythm, no per-column top bars |
| Sidebar top | `Pi Web` brand + Sessions/Files tabs + New | brand row (logo, workspace name, plan badge, collapse icon) then a full-width raised **New Session** button |
| Sidebar body | project groups of session rows, FILES tree, footer Models/Skills/Settings | nav item list (Plugins, Plugin Market, Archived sessions, Automation tasks, Context Insights, Skills Hub, More), then **Workspaces** (project groups), footer More |
| Empty state | logo + "Pi Web" + versions, then project/worktree row, then composer | small centered logo + wordmark + `Preview` badge above a wide rounded composer |
| Composer | bordered card, `Send` text button, controls row under it | rounded card, `+` and workspace chip on the left, model pill + circular go button on the right |
| Right panel | file viewer tab strip only | tab strip plus a **Start** page of clickable cards (Files, Context, Git, New terminal, Browser, Tasks, Side Chat, Draw.io, More) |

## Rules for this work

- **No widget removal.** When something looks absent in the mock (Full history, Generate title, Agents, System, Tools, theme…), it moves into `More`, a card, or the right panel — it does not disappear.
- One phase per commit; the app must stay usable after each one.
- `demo/` is frozen — never touch it.
- Don't fork the tokens per phase: run the palette once (phase 1), then style against it.
- Mobile (`MOBILE_MAX_WIDTH` 640, `SPLIT_PANEL_MIN_WIDTH` 960 in `lib/panel-layout.ts`) must stay working after every phase.
- Screenshot check: `chromium` via playwright at 2000×986, empty new session + one open session.

## Phases

### Phase 1 — Palette and flatness (do this first)
**Why first:** every later box (cards, pills, the New Session button) is drawn with
these tokens. Changing surfaces after the components would mean restyling twice.

- `app/globals.css` `:root` (~line 33): replace the palette with a near-black neutral
  set — canvas `#0c0c0d`, panel `#131315`, hover `#1c1c1f`, selected `#242428`,
  border `#26262a`, text `#e9e9ea`, muted `#9a9aa1`, dim `#77777e`, accent a
  single neutral-tinted blue `#7d9cf7` (keep `--accent-contrast` dark).
- Delete the ambient background gradient and the whole `html.dark …` glass layer
  (`backdrop-filter`, `saturate`, the big shadows) at the bottom of `globals.css`
  (~3160–3249), keeping only a hairline + one soft shadow on floating surfaces.
- Radius scale: introduce `--radius-sm 6px`, `--radius-md 10px`, `--radius-lg 14px`
  and use them for sidebar rows, cards, composer; drop the one-off 18px/16px values.
- Re-run `app/status-color-contrast.test.mjs`: `--danger/--warning/--success` must
  still hold 4.5:1 on `--bg`, `--bg-panel`, `--tool-bg`, `--assistant-bg` — a darker
  canvas makes this easier, but the diff tints may need a nudge.
- Acceptance: no `background-attachment: fixed` gradient, no `backdrop-filter` in
  `html.dark` rules, tests green, screenshot shows flat near-black surfaces.

### Phase 2 — Sidebar top: brand row + New Session button
- `components/SessionSidebar.tsx` `.sidebar-header` (markup ~2716) and
  `app/sidebar.css` (~1095): brand row with logo, workspace name, a plan/context
  badge slot, and the sidebar-collapse icon (today that lives in the chat top bar).
- Full-width raised **New Session** button where the mock has it; the existing
  Sessions/Files tabs and the search/sort cells stay, one cell below it.
- `PiWebTitle` moves out of the bar into the brand row; its versions line moves to
  the badge's tooltip. Nothing is deleted.
- Acceptance: header no longer shares the 36px cell rhythm with the chat bar; the
  resize handle still works; header `data-fit` cases (1, 2) still look right.



### Phase 3 — Chat column loses its bar (the five actions move out first)
Split by what each action acts on; nothing is dropped. Two became commands and
are **done** (`b77fd0a1`); System stays for now; Tools and Agents move into the
**left** sidebar.

Done (`b77fd0a1`):
- **Full history** → `/history` built-in slash command
  (`lib/composer-slash-commands.ts` `BUILTIN_SLASH_COMMANDS`,
  `hooks/useAgentSession.ts` `handleBuiltinSlashCommand`): opens the session's
  export in a new tab, and says so instead for an unsaved session.
- **Generate title** → `/title`, same two files: POSTs
  `/api/sessions/{id}/auto-name` and reports through a notice; the page adopts
  the name via the hook's `onSessionRenamed` (ChatWindow → AppShell). The old
  button's `AutoNameStatus`, its spinner/✓/error cells and `autoNameTimerRef`
  are gone from `components/AppShell.tsx`.

Remaining in this phase:
- **Tools** (active tool list) and **Agents** (subagent switcher) → a **left
  sidebar** section each (m00805: left, not right). Both components already
  exist (`ToolDefinitionsPanel`, `AgentSessionPanel`).
  - The sidebar's section system is `SidebarTab = "sessions" | "files"`
    (`lib/sidebar-prefs.ts:45`), rendered as the two `.sidebar-tab` cells in
    `.sidebar-toprow` and the two `.sidebar-panel`s; a section is a third and
    fourth value plus their panels.
  - Cost to know: at `SIDEBAR_MIN_WIDTH = 180`, four tabs get 45px each, so the
    label row cannot fit and `data-fit` hides every label — the icons alone
    would have to say what a tab is. A five-cell `More` or an icon-only strip is
    the likely shape.
- **System** (prompt + info) → **stays where it is** (m00666; the Settings move
  needs `systemPrompt`/`systemTools` threaded through). It keeps its cell until
  a later phase decides.
- The bar goes when its last cell does.

Acceptance for what remains: Tools and Agents reachable from the sidebar without
moving their content; the bar keeps only System until it too finds a home;
`tsc`, the sidebar/session tests and the mobile toolbar (`data-mobile-toolbar`)
unchanged.

### Phase 4 — Right panel becomes a start surface
- `components/AppShell.tsx` (~2984): the right panel keeps its tab strip but gains a
  `Start` tab whose body is a card grid (Files, Context, Git, New terminal, Browser,
  Tasks, Side Chat, More). Each card is a launcher onto the existing panel tabs —
  no new features, just entry points. Hidden by default on empty session, opened
  by the same toggle as today.
- New `components/StartPanel.tsx` + a `start-panel` block in `app/system-panels.css`.
- Acceptance: cards map 1:1 to existing actions; keyboard tab order sane; panel
  resize/full-width still work.

### Phase 5 — Empty state hero
- `components/ChatWindow.tsx` (~1455): the `new-session-hero` becomes a small
  centered logo + wordmark + `Preview`-style badge, centered above the composer,
  versions line demoted to a hover/tooltip. `NewSessionContextBar` moves into the
  composer's left chip (phase 6) or stays under the hero — decide at build time,
  whichever keeps worktree picking intact.
- `app/globals.css` `.new-session-brand*` (~2223–2335) restyle accordingly.
- Acceptance: draft, focus restore, `initialFocus` handoff and the mobile
  keyboard-open rules still work.

### Phase 6 — Composer shape
- `components/ChatInput.tsx` (~2484): rounded card with `+` attach on the left and
  the workspace chip beside it; model pill + circular send on the right; the
  controls row (`chat-input-controls`, ~2680) folds into the card's bottom line.
- `Send` text becomes an icon button, keeping `chat-composer-run-label`
  (Steer / Follow-up) behaviour.
- Acceptance: slash/at/`#` palettes, `chat-composer-compact` (mobile), bash mode
  border, streaming border, extension status bar placement.

### Phase 7 — Session rows and sidebar footer
- `app/sidebar.css`: row trailing metadata (age, unread, running dot) toward the
  mock's quieter right-aligned counts; Workspaces section header with its icons
  (`+`, search, new-folder) on the header line.
- Footer Models/Skills/Settings folds into a single `More` row that opens the same
  sections; they stay reachable.
- Acceptance: virtualizer row heights in `lib/session-tree.ts` unchanged unless
  measured; drag/move, pin, archive and unread badges still correct.

## Order rationale

1 → 2 → 3 → 4 give the biggest visual jump per risk: tokens are reversible,
the header is a local component, the chat bar is a relocation, the right panel is
additive. The empty state and composer (5, 6) touch the most tested code
(`ChatInput.*.test.mjs`, `ChatWindow.*.test.mjs`), so they come after the shell
settles. Row polish (7) last because it depends on the final column widths.
