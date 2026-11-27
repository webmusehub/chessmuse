# ChessMuse — Third-Party Dependency & License Inventory

This file tracks verified software licenses and redistribution obligations per `docs/TECH_STACK.md` §13 and `docs/AGENTS.md`.

## Core Workspace Dependencies (G0 Verified Metadata)

| Package                                | Version Spec | License (SPDX) | Purpose                  | Notes                                                                |
| -------------------------------------- | ------------ | -------------- | ------------------------ | -------------------------------------------------------------------- |
| `next`                                 | `^16.4.6`    | MIT            | Web framework            | App Router                                                           |
| `react` / `react-dom`                  | `^19.3.1`    | MIT            | UI runtime               | Peer-matched with `react-chessboard`                                 |
| `tailwindcss` / `@tailwindcss/postcss` | `^4.3.5`     | MIT            | Styling                  | Design token CSS variables                                           |
| `lucide-react`                         | `^1.80.0`    | ISC            | UI icons                 | Consistent open-source icon set                                      |
| `react-chessboard`                     | `^5.12.4`    | MIT            | Board presentation       | Presentation only; rules live in `chess-domain`                      |
| `chess.js`                             | `^1.4.0`     | BSD-2-Clause   | Chess move validation    | Shared across web and server                                         |
| `express`                              | `^5.3.0`     | MIT            | HTTP API server          | Authoritative REST gateway                                           |
| `socket.io` / `socket.io-client`       | `^4.8.4`     | MIT            | Realtime transport       | Server-authoritative snapshots                                       |
| `zod`                                  | `^4.6.7`     | MIT            | Runtime validation       | Shared contracts & env validation (patched past GHSA-mrhx-c7xc-m3w5) |
| `@supabase/supabase-js`                | `^2.119.2`   | MIT            | Auth & DB client         | Never expose service-role key to browser                             |
| `cors`                                 | `^2.8.6`     | MIT            | Origin restriction       | Explicit allowlist                                                   |
| `helmet`                               | `^8.3.0`     | MIT            | HTTP security headers    | Express middleware                                                   |
| `typescript`                           | `^5.9.3`     | Apache-2.0     | Language & typechecking  | Pinned `<6.1.0` for `typescript-eslint` compatibility                |
| `vitest`                               | `^5.1.1`     | MIT            | Unit & integration tests | Deterministic test runner                                            |
| `@playwright/test`                     | `^1.65.1`    | Apache-2.0     | End-to-end browser tests | Multi-session verification                                           |
| `eslint`                               | `^9.39.1`    | MIT            | Linter                   | Pinned `^9` for `eslint-plugin-react` peer compatibility             |
| `prettier`                             | `^3.10.1`    | MIT            | Formatter                | Consistent code style                                                |

| `stockfish` (`stockfish-19-lite-single.js` / `.wasm`) | `19.0.1` | GPL-3.0 | Browser AI opponent (`apps/web/public/engine/`) | Single-threaded WASM engine by Nathan Rugg (`https://github.com/nmrugg/stockfish.js/tree/v19.0.1`), derived from Official Stockfish. Full GPL-3.0 text is distributed at `/engine/Copying.txt` (`apps/web/public/engine/Copying.txt`), and corresponding source is available at `https://github.com/nmrugg/stockfish.js` and `https://github.com/official-stockfish/Stockfish`. |
| Piece SVG artwork | `react-chessboard` MIT built-in SVG pieces; original inline SVG bot avatars (`BotAvatar`) | MIT / Original | Board & Bot UI | No third-party copyrighted characters or Chess.com assets. |
