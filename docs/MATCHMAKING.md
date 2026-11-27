# ChessMuse — Matchmaking Specification

| Field | Value |
|---|---|
| Version | 1.0 |
| Status | Gate G3 Baseline |
| Architecture | Single-process in-memory queues (no Redis in MVP) |
| References | `PRD.md` §5.6, `ARCHITECTURE.md` §11, `GAME_STATE.md` §3 |

## 1. Queue Pools & MVP Availability

| Preset | Control | Base (ms) | Increment (ms) | Gate G3 Status |
|---|---|---:|---:|---|
| `rapid_10_0` | 10 + 0 | 600,000 | 0 | **Enabled (Casual)** |
| `blitz_3_2` | 3 + 2 | 180,000 | 2,000 | Configurable; casual only |
| `bullet_1_0` | 1 + 0 | 60,000 | 0 | Configurable; casual only |

- **Public Ranked Queues:** Disabled (`rankedEnabled: false`) in Gate G3 until persistent Elo ratings (`RATING_SYSTEM.md`), atomic rating events, and moderation workflows are verified in Gate G4/G5.
- **No Fake Opponents:** The server NEVER injects bots or simulated players into human matchmaking queues.

## 2. Eligibility & Seat Constraints

1. Only authenticated, non-suspended players may join a queue.
2. A player may hold **at most one** active queue entry, pre-game reservation, or active online game seat (`active_game_seats`) at any time.
3. Self-matching is strictly prohibited (`whiteId !== blackId`).
4. Server enforces `MAX_ACTIVE_GAMES` (default `20` per `ZERO_BUDGET.md` / `.env.example`) before admitting new matches.

## 3. Pairing & Readiness Handshake

1. **FIFO + Rating Window (G4):** In Gate G3 casual queues, pairing is FIFO within the same `(presetId, rated)` pool. In Gate G4 ranked queues, pairing widens around the player's category rating (`±100` initially, `+100` every 10 seconds waited, capped at `±400`).
2. **Color Assignment:** Random 50/50 coin flip (`Math.random() < 0.5`) at reservation creation.
3. **15-Second Readiness Lease:** Pairing transitions both players from `Queued` → `Reserved` (`reservationId`, 15-second deadline). Both must send `match:ready({ reservationId, ready: true })`.
   - If both confirm within 15s, the server atomically creates the game and `active_game_seats`, sets `clockAnchorAt = now + 3000ms` (3-second common start anchor), and emits `game:matched`.
   - If one player declines, disconnects, or times out, the reservation is cancelled and the ready/connected player is returned to the front of the queue with original wait priority.
4. **Serialized Race Handling:** `queue:join`, `queue:cancel`, `match:ready`, pairing, and socket disconnect serialize through the matchmaking coordinator so a cancel racing with pairing produces one deterministic outcome with zero orphan seats.
