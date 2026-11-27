# ChessMuse — Root Agent Instructions Pointer

The complete ChessMuse AI coding agent operating policy lives at [docs/AGENTS.md](./docs/AGENTS.md).
Read `docs/AGENTS.md` and all documents inside `docs/` before starting any task.

Key non-negotiable guardrails:

- ₹0 incremental budget: all player features free; no paid APIs, billing upgrades, subscriptions, wallets, or wagering.
- Work strictly one gate at a time (`G0` → `G1` → `G2` → `G3` → `G4` → `G5` → `G6`), stopping for owner approval between gates.
- Online chess authority, clocks, and ratings belong exclusively to `@chessmuse/server` and PostgreSQL; never trust client FEN, elapsed time, or results.
- Never invent users, rankings, ratings, match outcomes, or unverified test results.
- Record all progress, commands, test outputs, decisions, and blockers in `PROGRESS.md`.
