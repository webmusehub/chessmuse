# ChessMuse — Basic Anti-Cheat & Fair-Play Policy

| Field | Value |
|---|---|
| Version | 1.0 |
| Gate | G5 |

## 1. Implemented Evidence Pipeline (`FairPlayService`)
ChessMuse records non-punitive behavioral indicators in `chess_private.fair_play_flags` for human moderator inspection:
- `invalid_move_burst` (`>= 6` illegal move attempts in 60s)
- `duplicate_command_abuse` (`>= 5` mismatched command-ID reuse attempts in 60s)
- `unauthorized_action` (`>= 4` unauthorized game command attempts in 60s)
- `rapid_abandonment` (`>= 3` resignations at `<= 6` plies within 10 minutes)

## 2. Non-Negotiable Fair-Play Guardrails
- **No Automatic Bans:** Automated heuristics never issue bans, suspensions, or rating adjustments automatically. Every sanction requires human moderator review and a recorded reason in `moderation_audit`.
- **Honest Limitations:** Basic server-side telemetry cannot reliably detect all external chess engine assistance. Deep move-by-move Stockfish centipawn-loss correlation and statistical cheat detection require dedicated post-game compute pipelines outside the ₹0 MVP budget and are deferred to future releases.
