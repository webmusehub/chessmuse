# ChessMuse — Rating System Specification

| Field | Value |
|---|---|
| Version | 1.0 |
| Status | Proposed Policy for Gate G4 Approval |
| References | `PRD.md` §5.9, `GAME_STATE.md` §10, `DATABASE_SCHEMA.md` §6.4 |

## 1. Rating Pools & Parameters

- **Separate Categories:** `bullet`, `blitz`, `rapid` (one row per `(player_id, category)` in `chess_private.ratings`).
- **Starting Rating:** `1200` (`games_played = 0`).
- **Provisional Threshold:** Players with `games_played < 10` in a category are labelled *Provisional* in UI projections.
- **Algorithm (Standard Elo):**
  - Expected score: $E_A = \frac{1}{1 + 10^{(R_B - R_A)/400}}$
  - Actual score $S_A \in \{1.0, 0.5, 0.0\}$ for win / draw / loss.
  - K-factor: `K = 32` (`algorithm_version = "elo_k32_v1"`).
  - Rounding: `Math.round(K * (S_A - E_A))` applied to pre-finalization ratings $R_A, R_B$.
  - Rating floor: `100` (`Math.max(100, R_A + delta)`).

## 2. Eligibility Rules

Ratings update **only** when ALL of the following hold:
1. `games.mode = 'public'` AND `games.rated = true`.
2. `games.status = 'completed'` with `result IN ('1-0', '0-1', '1/2-1/2')`.
3. `white_id !== black_id`.

**Excluded from ratings:** Local 1v1, AI bot games, private friend challenges (casual by default), casual public matches, and aborted/interrupted matches (`status = 'aborted'`, `result = '*'`).

## 3. Atomic Finalization & Leaderboard Rules

- Terminal result, seat release (`active_game_seats`), both `ratings` updates, and two `rating_events` rows MUST commit in a single PostgreSQL transaction, locking `ratings` rows in deterministic `player_id` UUID ascending order.
- Unique primary key `(game_id, player_id, category)` on `rating_events` guarantees exactly-once rating updates even under retries.
- **Public Leaderboard Eligibility:** `status = 'active'`, `games_played >= 1` in the selected category, ordered by `rating DESC, player_id ASC`.
- **Gate G3 Guardrail:** Public rated matchmaking remains disabled until Gate G4 rating persistence and Gate G5 moderation/anti-abuse checks are verified.
