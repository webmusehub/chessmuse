# ChessMuse — Design System

**Version:** 1.0 | **Status:** Proposed, pre-MVP | **Owner:** ChessMuse product team

## 1. Purpose and design principles

ChessMuse is a free-to-play, web-first competitive chess platform. This document is the visual and interaction contract for Antigravity. It supplements the Product Overview, PRD, MVP Scope and SRS; it does not expand the MVP. All examples are proposed designs, not implemented features.

- Board first: gameplay is more important than decoration.
- Premium but restrained: dark graphite surfaces, violet accents, crisp typography and minimal gradients.
- Free and fair: no premium locks, deposit buttons, wagering, fake player counts or deceptive bot labels.
- Responsive: support screens from 360 CSS pixels upward; prioritize portrait mobile and desktop gameplay.
- Accessible: aim for WCAG 2.2 AA; never rely on color alone to communicate a state.
- Zero budget: use system fonts or properly licensed self-hosted fonts, open-source icons and original or licensed chess pieces. No paid assets or APIs.
- Consistent: use shared semantic tokens and components rather than page-specific styling.

## 2. Brand identity

**Name:** ChessMuse (working name; trademark and domain checks pending).

**Positioning:** Play. Learn. Compete. Free.

**Personality:** intelligent, welcoming, competitive, trustworthy. Avoid casino-style visuals, exaggerated reward claims and cluttered esports graphics.

**Logo direction:** original knight silhouette combined with a geometric M motif; simple enough for a 24px favicon. Use a wordmark with capital C and M. Do not copy Chess.com or Lichess logos or artwork. Until an original logo is approved, use a text wordmark and a licensed knight icon. Keep clear space equal to one quarter of the logo height. Never stretch or apply heavy glow to the logo.

## 3. Color system

Use semantic CSS custom properties. The dark theme is the proposed default. Light theme is supported through the same tokens; implement it only when it does not compromise MVP delivery. Colors below are initial design choices and must be checked for contrast in the actual interface.

| Token | Dark | Light | Use |
|---|---|---|---|
| background | #0D1017 | #F5F6FA | Page canvas |
| surface | #151A24 | #FFFFFF | Cards, sidebars |
| surface-raised | #1E2533 | #EBEEF5 | Raised panels, hover |
| text | #F4F6FC | #171B26 | Primary text |
| text-muted | #AAB4C5 | #4B5568 | Secondary text |
| border | #323B4D | #CBD2DF | Decorative separators |
| control-border | #64748B | #64748B | Essential control outlines |
| primary | #A78BFA | #6D28D9 | Links, active indicators |
| action | #6D28D9 | #6D28D9 | Primary button background |
| action-hover | #5B21B6 | #5B21B6 | Button hover |
| on-action | #FFFFFF | #FFFFFF | Primary button text |
| success | #6EE7A0 | #166534 | Success, connection ready |
| warning | #FCD34D | #92400E | Clock warning, pending |
| danger | #FDA4AF | #B91C1C | Errors, destructive actions |
| info | #93C5FD | #1D4ED8 | Neutral notices |
| focus | #C4B5FD | #6D28D9 | Focus ring |

Use primary for links and action for filled buttons; do not use white text on pale violet. Status badges use text plus icons. Verify text contrast at least 4.5:1 for normal text, 3:1 for large text and essential non-text indicators against adjacent colors. Decorative borders are not sufficient for essential input boundaries. Never use a glow as the only focus indicator.

### 3.1 Token implementation

```css
:root {
  color-scheme: dark;
  --background: #0D1017;
  --surface: #151A24;
  --surface-raised: #1E2533;
  --text: #F4F6FC;
  --text-muted: #AAB4C5;
  --border: #323B4D;
  --control-border: #64748B;
  --primary: #A78BFA;
  --action: #6D28D9;
  --action-hover: #5B21B6;
  --on-action: #FFFFFF;
  --success: #6EE7A0;
  --warning: #FCD34D;
  --danger: #FDA4AF;
  --info: #93C5FD;
  --focus: #C4B5FD;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;
  --radius-pill: 999px;
}
[data-theme='light'] {
  color-scheme: light;
  --background: #F5F6FA;
  --surface: #FFFFFF;
  --surface-raised: #EBEEF5;
  --text: #171B26;
  --text-muted: #4B5568;
  --border: #CBD2DF;
  --primary: #6D28D9;
  --success: #166534;
  --warning: #92400E;
  --danger: #B91C1C;
  --info: #1D4ED8;
  --focus: #6D28D9;
}
```

Map these tokens to Tailwind/shadcn using the syntax appropriate to the installed versions. Do not introduce a second conflicting palette. Store theme preference locally; avoid theme flashing during hydration. Use explicit theme selection if available, otherwise default dark.

## 4. Typography

Use `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`. Optionally self-host Inter under its license after approval; do not require an external font service. Use tabular numerals for clocks, ratings and move numbers.

| Role | Desktop size / line height | Mobile | Weight |
|---|---|---|---|
| Landing headline | 48/56px | 32/40px | 700 |
| Page title | 32/40px | 26/34px | 700 |
| Section title | 24/32px | 20/28px | 600 |
| Card title | 18/26px | 18/26px | 600 |
| Body | 16/24px | 16/24px | 400 |
| UI label | 14/20px | 14/20px | 500 |
| Caption | 12/18px | 12/18px | 400 |
| Clock | 28/36px | 24/32px | 700 |

Use sentence case. Maintain readable text at 200% browser zoom. Avoid uppercase paragraphs or condensed fonts for clocks. Numeric values must not shift layout as digits change.

## 5. Spacing, radius and elevation

Use a 4px base: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px. Page padding: 16px mobile, 24px tablet, 32px desktop. Card padding: 16–24px. Gaps between sections: 24–32px. Button height: 44px minimum for touch-facing controls; icon buttons 44×44px where practical. Board squares are exempt from this preferred touch size where screen width makes it impossible; provide keyboard and tap-to-move alternatives.

Use radius 6px for small controls, 10px for inputs/buttons, 16px for cards/dialogs, and full radius for avatars. Board corners at most 4px so edge squares are not obscured. Use thin borders before shadows; reserve shadows for floating panels and dialogs. Avoid backdrop blur and animated backgrounds during matches.

## 6. Responsive layout and navigation

| Width | Layout |
|---|---|
| 360–639px | Single column; compact header; bottom navigation outside live games |
| 640–767px | Wider cards; adaptive two-column dashboard where space allows |
| 768–1023px | Collapsible navigation rail; game panel below or beside board based on available width |
| 1024–1279px | Compact sidebar; board and side panel when minimum widths fit |
| 1280px+ | 220–240px sidebar; centered game content; 300–360px side panel |

Use container space rather than viewport alone to determine whether game panels sit beside the board. Main content max width 1440px. Board width is responsive, square and normally capped around 720px; fit to available height when practical without shrinking essential controls. No horizontal page overflow at 360px. On narrow screens stack opponent strip, board, local player strip, game actions and move history. Bottom navigation must not obscure the board or controls; respect safe-area insets. During live games, suppress distracting navigation and offer a deliberate exit action.

Primary navigation: Home, Play, Friends/Private match, Leaderboard, Profile. Admin appears only for authorized roles. Tournaments, Puzzles, Learn and Analysis belong to future releases unless already implemented and tested. Do not expose dead navigation links; future feature teasers must be clearly labeled and non-interactive.

## 7. Shared UI components

| Component | Required variants / behavior |
|---|---|
| Button | primary, secondary, outline, ghost, destructive; default, hover, focus, pressed, disabled, loading |
| Icon button | visible tooltip on hover/focus; accessible name; selected state where relevant |
| Input | label, hint, error, disabled, read-only; password visibility control |
| Card | standard, interactive, selected; no nested conflicting click targets |
| Dialog | title, description, clear actions, focus trap, restore focus on close |
| Toast | success, error, info; noncritical notices only; persistent inline errors for gameplay |
| Badge | status, rating, bot, ranked/casual; text and icon, not color alone |
| Avatar | image or deterministic initials; licensed bot artwork; fallback on error |
| Tabs | keyboard navigation and selected state; proper ARIA semantics |
| Skeleton | match final content dimensions; no fabricated stats |
| Empty state | honest reason plus relevant next action |
| Table | accessible headers, sorting labels, mobile card or scroll treatment |
| Dropdown | keyboard navigation; close on Escape and restore focus |
| Timer | active/inactive, low time, expired, reconnecting; tabular digits |
| Connection banner | connecting, online, reconnecting, offline; no fake readiness |

Loading buttons prevent duplicate submissions; keep action label or announce progress. Disabled controls explain why when relevant. Use native elements or accessible shadcn primitives. Destructive actions such as resigning require a confirmation unless a clearly disclosed quick-action preference exists. Dialogs must not pause online clocks.

## 8. Chessboard design contract

The board is an 8×8 square grid with correct algebraic coordinates and piece orientation. White at bottom by default, black at bottom for the black player; offline flip behavior is an explicit setting. In white orientation a1 is dark, h1 is light, white queen starts on d1 and black queen on d8. Piece images must be distinguishable, consistent and licensed. Coordinates must remain visible without covering pieces.

| Theme | Light square | Dark square |
|---|---|---|
| Classic walnut (default) | #F0D9B5 | #B58863 |
| Forest | #EEEED2 | #769656 |
| Slate | #E2E8F0 | #64748B |
| Violet | #E9E0FA | #8B75B5 |

Themes are proposed; test piece contrast on every theme. Ship one robust theme first. Others may follow without creating paywalls. Theme selection changes presentation only, never board state.

### Board overlays and precedence

- Last move: translucent amber fill on origin and destination.
- Selected square: visible high-contrast outline plus subtle fill.
- Legal destination: centered dot on empty square; capture ring around occupied square.
- Check: red outline/halo around king plus text status outside board.
- Pending server confirmation: subtle dashed outline or indicator; prevent further conflicting moves.
- Promotion: labeled chooser for queen, rook, bishop and knight; preserve pending move and do not automatically choose unless player enabled an explicit preference.
- Game over: status banner outside board; keep final board visible for inspection.
- Keyboard focus: independent outline above overlays, always visible.

Layer order: square background → last move → selection/check → piece → target markers and focus; ensure overlays never obscure pieces or conflict with coordinate labels. Do not display engine suggestions during ranked human play. Legal move hints are based on rules, not AI recommendations.

### Board interaction

Support drag-and-drop and select-then-tap/click. Cancel selection with Escape or selecting the same square. Arrow keys navigate squares; Enter/Space selects or attempts a move. Provide a roving tab index and accessible square labels such as “e2, white pawn”. Announce accepted moves and game state through a polite live region. Do not announce every clock tick. Preserve focus when pieces move or the board re-renders. Test with keyboard and screen reader; do not assume the chessboard library handles accessibility automatically.

Online board must render authoritative server state. A rejected move restores confirmed state with a clear reason. Disable conflicting actions while a move is pending or disconnected. Clock displays interpolate from server time; local display reaching zero is not itself a confirmed result. Offline and bot games use local rules and clearly separate history from ranked online games.

## 9. Gameplay layout

Desktop structure:

```text
+-----------+-----------------------------------------------+
| Sidebar   | Opponent avatar | name | rating | clock       |
|           | +--------------------------+ +--------------+ |
|           | |                          | | Game status  | |
|           | |       Chessboard         | | Move history | |
|           | |                          | | Game actions | |
|           | +--------------------------+ +--------------+ |
|           | Your avatar | name | rating | clock           |
+-----------+-----------------------------------------------+
```

Mobile structure: compact connection/status header → opponent strip → full-width board → local player strip → action row → expandable move history. Keep board and clocks visible together as far as viewport permits. Avoid fixed panels that hide game controls. Respect portrait and landscape rotation without losing state.

Player strip includes avatar, display name, rating if applicable, color label, captured pieces if available, and clock. Explicitly show “AI bot” for bot opponents and “Local player” for offline mode. No fabricated online counts, ratings or opponents. Active clock has both a visual marker and accessible turn text. Low time warning can use color, icon and optional sound; no flashing.

Move history uses SAN with numbered white/black columns, scrolls to latest move unless user is inspecting older moves. Replay controls only manipulate a review view, not the live authoritative position. During a live match, clearly indicate if an older position is shown and provide “Return to live”. Disable moves in review view. End-of-game panel displays confirmed result, reason, rating change if ranked, and real available actions: rematch, new match, view history.

## 10. Key screen patterns

| Screen | Layout and main action |
|---|---|
| Landing | Hero with original board illustration, concise value proposition, Play now / Sign in, real available modes; no fake metrics |
| Authentication | Centered form, clear errors, password recovery only if configured, return path |
| Dashboard | Play mode cards, actual recent games, real rating summary, empty states for new users |
| Play online | Ranked/casual selection, time presets, queue action, cancel and connection status |
| Matchmaking | Searching state with elapsed time; cancel; optional explicitly labeled bot alternative, never silent substitution |
| Bot selection | Difficulty cards, explanation, color selection, play action; estimated ratings only if validated |
| Offline setup | Local player labels, optional timer, board theme, start game |
| Private match | Create/join room, invitation link and copy feedback, ready state, expiry/invalid-room messages |
| Live match | Board-first layout described above |
| Result/replay | Confirmed outcome, replay timeline, rematch/new match, no fabricated analysis |
| Leaderboard | Real rankings, filters if supported, pagination, empty/error states |
| Profile | Real player info, rating by supported pool, match history and settings |
| Admin | Role-gated table views, report review, moderation reason, audit history, confirmation for destructive actions |
| Future tournaments | Clearly separate from MVP; free-entry flows only, no deposits or payout UI |

Time-control cards show base time and increment explicitly, e.g. “3 + 2” with accessible label “3 minutes plus 2 seconds per move”. Use values from the shared configuration, not duplicated hardcoded UI strings. Rated eligibility must be supplied by the backend.

## 11. Ratings, rankings and competitive identity

Numeric rating is the primary competitive indicator. Never equate ChessMuse internal rating with official FIDE titles. Optional future rank tiers use text labels and icons in addition to color; thresholds must come from the rating configuration. Show provisional ratings explicitly if the rating model supports them. Never invent win streaks, badges, ratings or live statistics. New player dashboards show honest empty states.

## 12. Icons, motion and audio

Use Lucide icons or another approved open-source set consistently; verify licenses. Standard icon size 20px, 24px for primary actions, 16px for inline metadata. Do not use emoji as the sole label. Use simple CSS transitions 120–180ms for controls, 180–240ms for panels. Chess piece motion should be brief and must not delay move acceptance. Respect `prefers-reduced-motion`; disable nonessential transitions, shimmer and celebrations. Avoid autoplay audio; provide a mute preference and optional move/check sounds using original or licensed local assets. Never block gameplay while sound loads.

## 13. Accessibility, privacy and resilience

- WCAG 2.2 AA is a target, not a certification claim. Check contrast, keyboard navigation, focus visibility, zoom, screen reader announcements and touch behavior.
- Every input has a programmatic label; every icon-only action has an accessible name.
- Do not use color alone for check, turn, result, error or connection status.
- Respect reduced motion and system accessibility settings.
- Avoid revealing email addresses, internal IDs or private moderation details in public profiles.
- On network loss show reconnecting status, retain last confirmed position and disable unsafe inputs; do not fabricate a result.
- Handle loading, empty, error, offline, unauthorized and expired states for each applicable page.
- UI must not make false promises about availability, performance, sponsorship or earnings.

## 14. Implementation structure

Suggested paths (adapt to the final repository architecture):

```text
apps/web/src/
  app/                      # Routes and layouts
  components/
    ui/                     # Shared accessible primitives
    layout/                 # Header, sidebar, navigation
    chess/                  # Board, square overlays, clocks, promotion
    game/                   # Game status, move history, result panel
    matchmaking/           # Time controls, queue states, room controls
    profile/                # Player cards, stats and history
  styles/
    globals.css             # Semantic tokens and reset
    chess-themes.css        # Board palettes and overlays
  lib/
    theme.ts                # Theme preferences and configuration
```

Keep game logic separate from visual components. A presentational board must not decide ranked match outcomes. Derive display state from a shared typed game model. Reuse component variants and tokens. Avoid adding paid fonts, asset services, icon subscriptions or analytics dependencies.

## 15. Design acceptance checklist

| ID | Testable requirement |
|---|---|
| DS-001 | All routes use shared semantic tokens; no inconsistent hardcoded brand colors outside token definitions. |
| DS-002 | No horizontal page overflow at 360, 390, 768, 1024 and 1440px widths. |
| DS-003 | Board retains correct square geometry, coordinate orientation and piece layout at every breakpoint. |
| DS-004 | Drag, tap and keyboard moves work; illegal moves produce clear feedback. |
| DS-005 | Promotion chooser supports all four pieces and accessible focus management. |
| DS-006 | Both player clocks remain readable and do not shift layout when digits change. |
| DS-007 | Online disconnect, pending move and result states are distinguishable without color. |
| DS-008 | Normal text and essential controls meet applicable contrast targets. |
| DS-009 | Keyboard focus is visible; dialogs trap and restore focus correctly. |
| DS-010 | Reduced-motion preference disables nonessential motion. |
| DS-011 | Loading/empty/error states contain no fabricated data and offer appropriate recovery. |
| DS-012 | All visible navigation and actions are implemented or explicitly unavailable with a clear reason. |
| DS-013 | Bot, offline and ranked human games are clearly differentiated. |
| DS-014 | No paid feature locks, wagering, deposits or unsupported reward claims. |
| DS-015 | All third-party visual assets have documented license and attribution where required. |
| DS-016 | Validate at 200% zoom, portrait/landscape rotation and keyboard-only operation. |
| DS-017 | Review responsive screenshots and real browser gameplay before marking UI complete. |

## 16. Antigravity instructions and open decisions

Read this document before generating UI. Implement tokens and reusable primitives first, then layout shells and gameplay screens. Use actual data contracts for gameplay and statistics; fixtures are allowed only in clearly separated development/test environments. Do not redesign approved tokens without updating this document. Do not mark a design as implemented before it passes the acceptance tests. Update PROGRESS.md with tested features and remaining issues.

Pending approval: final logo, palette preference, piece artwork, exact font choice, optional light theme timing, theme selection UX and sound assets. The purple/graphite direction is a proposed choice inspired by the existing ChessMuse thumbnail, not a finalized brand approval. Hosting capacity, browser compatibility and actual accessibility conformance remain unverified until implementation. No code or design assets are claimed to exist merely because this specification describes them.
