# ChessMuse — Socket.IO Realtime Events Specification

| Field | Value |
|---|---|
| Version | 1.0 |
| Status | Gate G3 Baseline |
| Transport | Socket.IO v4 over TLS (`WSS` in production) |
| References | `ARCHITECTURE.md` §8, `GAME_STATE.md` §6, `@chessmuse/contracts` |

## 1. Connection & Authentication

- Browser connects with `auth: { token: "<supabase_access_token>" }`. Tokens MUST NOT be placed in URL query strings.
- Server verifies the token on handshake, resolves/bootstraps the player's `profiles` row, checks account status/sanctions, and attaches verified `playerId` and `handle` to `socket.data`.
- Unauthenticated or expired-token connections are rejected immediately.
- Authorized sockets join `user:<playerId>` and, upon verified game membership, `game:<gameId>`.

## 2. Client → Server Events (with Structured Acknowledgements)

Every mutating event returns an acknowledgement callback `ack({ ok: true, ... } | { ok: false, code, message, snapshot? })`.

| Event | Payload Schema | Purpose |
|---|---|---|
| `queue:join` | `{ presetId: "bullet_1_0" \| "blitz_3_2" \| "rapid_10_0", rated: boolean }` | Enter matchmaking queue. `rated: true` is rejected until Gate G4. |
| `queue:cancel` | `{}` | Leave active queue or cancel pending reservation. |
| `match:ready` | `{ reservationId: uuid, ready: boolean }` | Confirm readiness during the 15-second pre-game handshake. |
| `game:move` | `{ gameId: uuid, commandId: uuid, expectedVersion: int >= 0, from, to, promotion? }` | Submit move intent. Server validates turn, version, clock, and legality. |
| `game:resign` | `{ gameId: uuid, commandId: uuid, expectedVersion: int >= 0 }` | Resign own active match. |
| `game:draw_offer` | `{ gameId: uuid, commandId: uuid, expectedVersion: int >= 0 }` | Offer draw (allowed after at least 1 move by each side). |
| `game:draw_response` | `{ gameId: uuid, commandId: uuid, expectedVersion: int >= 0, accept: boolean }` | Accept or decline opponent's pending draw offer. |
| `game:draw_claim` | `{ gameId: uuid, commandId: uuid, expectedVersion: int >= 0, intendedMove?: { from, to, promotion? } }` | Claim threefold repetition or 50-move draw on current position or via intended move. |
| `game:resume` | `{ gameId: uuid }` | Authorize participant and return latest authoritative `GameSnapshot` + join `game:<gameId>` room. |
| `game:rematch` | `{ gameId: uuid }` | Express mutual rematch intent after terminal result (60s expiry, casual). |

## 3. Server → Client Events

| Event | Payload | Purpose |
|---|---|---|
| `server:ready` | `{ status: "connected", playerId, handle }` | Sent after authenticated handshake succeeds. |
| `queue:status` | `{ state: "idle" \| "queued" \| "reserved" \| "matched" \| "cancelled", presetId?, rated?, joinedAtMs?, reason? }` | Authoritative queue state updates. |
| `match:reservation` | `{ reservationId: uuid, presetId, rated, expiresAtMs, opponentHandle, yourColor: "w" \| "b" }` | 15-second readiness prompt before game creation. |
| `game:matched` | `{ gameId: uuid, snapshot: GameSnapshot }` | Emitted after atomic game & seat creation. |
| `game:snapshot` | `GameSnapshot` | Broadcast to `game:<gameId>` after every committed state mutation or terminal result. |
| `game:rematch_status` | `{ gameId: uuid, status: "pending" \| "accepted" \| "declined" \| "expired", newGameId?: uuid }` | Rematch negotiation status. |

## 4. Ordering, Deduplication & Resync Rules

1. Clients discard any `game:snapshot` with `snapshot.version <= localVersion`.
2. If `snapshot.version > localVersion + 1`, the client immediately emits `game:resume` to fetch the full authoritative snapshot and move list.
3. Retrying a `game:move` (or other command) with the exact same `(gameId, commandId)` and identical request payload returns the previously committed durable outcome without mutating state twice.
4. Reusing a `commandId` with a different payload or actor is rejected with `VALIDATION_ERROR` / `NOT_AUTHORIZED`.
