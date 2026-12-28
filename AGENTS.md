# Arama — repository instructions for coding agents

Read [README.md](README.md) and [docs/backend/HANDOFF.md](docs/backend/HANDOFF.md) first. The handoff is the canonical current stage, approval gate, open questions and next-task checklist. Then read [docs/backend/README.md](docs/backend/README.md) and the stage documents it lists. The repository must remain sufficient to resume work without chat history.

## Ground rules

- This repository serves three roles: patient/caregiver, occupational therapist (including independent practice), and clinic reception. Patient and therapist also have web clients.
- Preserve approved B02 product decisions and B03 domain invariants, authorization, lifecycle and client projections. Treat later approved decisions as authoritative; historical frontend examples are not server policy. Distinguish proposals from approvals. Ask before changing an approved product rule or crossing a stage gate.
- Independent therapist practice is a separate workspace; clinic staff never see private patients or clinical details merely because they share a therapist. Cross-workspace calendar exposure is limited to authorized masked availability.
- Use synthetic data only. Do not commit credentials, personal or clinical records, tokens, private keys or local production backups. No real patient/financial processing or production deployment without explicit authorization and release gates.
- Do not expose complete database rows as client DTOs. Enforce server-side authorization, workspace and resource relationships; respect the B03 projections and test both allow and deny.
- Preserve existing frontend workflows until the integration stage. The clinic Expo app uses standalone npm and is excluded from pnpm workspace; do not merge its lockfile without a tested, approved migration.
- Work on the authorized stage, inspect existing source and Git state, and keep unrelated changes intact. Do not force-push or rewrite history.
- At the end of each stage, update the handoff, roadmap, decision status and traceable acceptance evidence. Record any new ADR or superseded decision, test actual results (including skipped tests) and relevant commit. Never claim an implementation or test that did not occur. Report remaining blockers and ask for approval of the next stage.
