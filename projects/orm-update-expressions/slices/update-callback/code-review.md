# Code review — slice `update-callback`

Maintained by the reviewer. The orchestrator writes only "Subagent IDs" and "Orchestrator notes".

## Subagent IDs

- Implementer: `a1a7db724935f756a` (dispatch 1 onward; Opus, medium effort)
- Spike (before the spec, not resumed): `abd52c9cc82803f99`
- Reviewer: (set on the first review)

## Orchestrator notes

- The base of this slice is commit `7203ec41c55a4` (slice 4, pull request #31299). Diffs and the line budget are measured against it.
- The Drive trace emitter is not available in this worktree (`pnpm drive:emit` is not a script here), so no trace events are written for this slice.

## Scoreboard

| Done condition (slice spec) | State |
|---|---|
| `update` with a callback runs on Postgres, SQLite, MySQL and MariaDB, returns the updated row, one `UPDATE` carries the assignments | open |
| A relation callback beside an expression runs on Postgres | open |
| On MySQL, a key column set by an expression is refused with `ORM.CAPABILITY_MISSING` before any statement | open |
| Negative type test for each listed rejection | open |
| No existing type test changes, other than the four port-test lines | open |
| The whole integration suite passes locally on the final commit | open |
| At most 1,000 changed hand-written lines against `7203ec41c55a4` | open |

## Findings log

(none yet)

## Round notes

(none yet)
