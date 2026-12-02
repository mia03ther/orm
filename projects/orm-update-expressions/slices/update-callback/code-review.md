# Code review — slice `update-callback`

Maintained by the reviewer. The orchestrator writes only "Subagent IDs" and "Orchestrator notes".

## Subagent IDs

- Implementer: `a1a7db724935f756a` (dispatch 1 onward; Opus, medium effort)
- Spike (before the spec, not resumed): `abd52c9cc82803f99`
- Reviewer: `a41919ab9cdebc744` (round 1 onward; Opus, high effort)

## Orchestrator notes

- The base of this slice is commit `7203ec41c55a4` (slice 4, pull request #31299). Diffs and the line budget are measured against it.
- The Drive trace emitter is not available in this worktree (`pnpm drive:emit` is not a script here), so no trace events are written for this slice.

## Scoreboard

| Done condition (slice spec) | State |
|---|---|
| `update` with a callback runs on Postgres, SQLite, MySQL and MariaDB, returns the updated row, one `UPDATE` carries the assignments | met in dispatch 2 (`7e5b16a17c641`, `3687ff75b5c95`; re-run by the reviewer in round 3) |
| A relation callback beside an expression runs on Postgres | met in dispatch 2 (PGlite, `update-callback.test.ts`) |
| On MySQL, a key column set by an expression is refused with `ORM.CAPABILITY_MISSING` before any statement | met in dispatch 2 (MySQL and MariaDB, `orm-writes.ts`) |
| Negative type test for each listed rejection | met: all seven exist and each fails when its check is removed (codec and nullable re-checked by the reviewer) |
| On a model without relations, negative type tests for an unknown key, a wrong plain value and a column of another codec, each failing when the change to `MutationUpdateInput` is reverted | met in round 2 (all three, and the `() => 5` test, fail with the fix reverted) |
| No existing type test changes, other than the four port-test lines | met: `1a631b0404789` changes only the new file `update-callback.types.test-d.ts` |
| The whole integration suite passes locally on the final commit | open |
| At most 1,000 changed hand-written lines against `7203ec41c55a4` | on track: 636 after dispatch 2 (616 insertions, 20 deletions, at `3687ff75b5c95`) |

## Findings log

### F1 — must-fix — the callback of a model without relations is not type-checked

**Status: closed in round 2** by `1a631b0404789` (private `UpdateRelationFields`, `unknown` for a model without relation names, used in `MutationUpdateInput` and `MutationUpdateValues` only). Evidence under "Round 2 (dispatch 1)".

- **Where:** `packages/3-extensions/sql-orm-client/src/collection.ts:2417-2428` (the `data` union of `update`), caused by `src/types.ts:2741-2754` (`RelationMutationFields`) as used in `MutationUpdateInput` (`types.ts:2884-2892`) and `MutationUpdateValues` (`types.ts:2894-2902`).
- **What is wrong:** for a model with no relation, `RelationMutationFields<…, 'update'>` is `Partial<{}>`, that is `{}`. `MutationUpdateInput` is then `Partial<row> & {}`, which is not a weak type (an intersection is weak only when every member is), so TypeScript accepts any function as a `MutationUpdateInput`. An `update` callback then matches the object-form branch of the union, and `ExactMutationUpdateValues` never applies: an unknown key, a wrong plain value, a column of another codec, and a callback that returns `5` all compile. At run time the callback runs (`#updateData` checks `typeof data === 'function'`) and its unchecked result goes to `parseMutationInput`. This contradicts the spec's edge-case rows "an unknown key … compile error" and "a column of another codec, … a wrong plain value … compile errors" for every model without relations: `Tag`, `Comment`, `Role` of the test contract, every model of the `scope-namespace` fixture, the `User` of the SQLite harness in `unique-key-writes-sqlite.test.ts`. `updateAll` is not affected: `ScalarUpdateInput` has no `{}` member and stays weak.
- **Evidence (scratch type test, `pnpm test test/zz-review-probe.types.test-d.ts` in the package, deleted since):**
  - `comments.where({ id: 1 }).update(() => ({ nope: 1 }))` on `Collection<TestContract, 'Comment'>` compiles.
  - `tags.where({ id: 'a' }).update(() => ({ name: 1 }))` on `Collection<TestContract, 'Tag'>` compiles (`name` is text).
  - `tags.where({ id: 'a' }).update(() => 5)` compiles; `posts.where({ id: 1 }).update(() => 5)` is refused.
  - `expectTypeOf<() => number>().toExtend<MutationUpdateInput<TestContract, 'Tag'>>()` passes; the same with `'Post'` fails.
  - On `orm<ScopeContract>().scope.Audit.where({ id: 1 })`: `update(() => ({ title: 'x' }))`, `update(() => ({ nope: 1 }))` and `update(() => ({ message: 1 }))` compile, while `update({ title: 'x' })` and `updateAll(() => ({ title: 'x' }))` are refused.
  - The type itself is correct: `const v: ExactMutationUpdateValues<{ nope: number }, ScopeContract, 'Audit', 'scope'> = { nope: 1 }` is refused. Only the union lets the callback through.
- **Change wanted:** make a function not assignable to the object-form branch for a model without relations, and keep `MutationUpdateValues` from accepting a function for the same reason. One shape: `RelationMutationFields` gives `unknown` instead of `{}` when the model has no relation, as `WithoutDiscriminator` does for a model without a discriminator; check its other uses (`MutationCreateInput`, `AtLeastOne<…>` in `MutationCreateInputWithRelations`, `ConflictRowRelationFields`), or confine the change to `MutationUpdateInput` and `MutationUpdateValues` if that is simpler. Another shape is the implementer's choice. Add negative type tests for `update` on a model without relations (the test contract's `Tag` or `Comment`): an unknown key, a wrong plain value, a column of another codec. Each must fail when the fix is reverted. If the fix changes an existing type test, stop and report it, because the spec allows no such change.

## Round notes

### Round 1 (dispatch 1)

**Scope checked.** `git diff 7203ec41c55a4 HEAD -- . ':!projects'`: 8 files, 388 insertions, 18 deletions (406 lines, the implementer's figure). The source changes are the ones the slice spec names: the `update` signature and implementation signature, `#update` resolving `data` through `#updateData`, `#updateData` accepting `MutationUpdateInput`, the private `ScalarValueFields`, `MutationUpdateValues` (exported), `ExactMutationUpdateValues` (not exported). `ScalarUpdateValues` and `ExactUpdateValues` keep their names, parameters and meaning. `updateFirstGraph`, `nested-mutations.ts` and `relation-mutator.ts` are untouched. The four port-test lines are the only change to existing tests. Nothing outside the dispatch's focus.

**Run-time path read.** The returned object follows the object form's path: `parseMutationInput` separates relation callbacks, `updateFirstGraph` → `mappedUpdateRow` (refuses the discriminator) → `addBeforeWrite` → `withUpdateDefaults` → `updateAst`, which emits `value.buildAst()` for an expression and the parameter otherwise. `applyMutationDefaults` (framework) reads only the keys of the values it is given, so an expression never reaches a default generator. Without `RETURNING`, `Update.#run` copies only `param-ref` assignments into a row it gives back (`valuesOf`), and `Update.checkIfCanRun` refuses a read column set by an expression; `rejectForeignKeyWithRelationMutation` refuses a foreign key set beside a callback on its relation. No path found where an expression is bound, compared, copied into a returned row or passed to a default generator.

**Tests run.**
- `pnpm test test/update-callback.test.ts test/update-callback.types.test-d.ts` (in `packages/3-extensions/sql-orm-client`): 20 passed, no type errors.
- `pnpm --filter @internal/sql-orm-client lint`: no errors (15 infos), after the scratch files were removed.

**Probe: removing the run-time change.** Scratch edit `>(this.#updateData(data));` → `>(data);` in `#update`, then `pnpm test test/update-callback.test.ts`: 7 of 8 tests fail; "with an empty object sends and returns what update({}) does" passes, because a function given to `parseMutationInput` has no entries and so behaves as `update({})`. File restored with `git checkout`, confirmed by `git status`.

**Probe: removing type checks.** In `ScalarValueFields`, `codecId: FieldCodecId<…>` → `codecId: string`: only "refuses a column of another codec" fails (unused `@ts-expect-error`). `nullable: FieldNullable<…> extends true ? boolean : false` → `nullable: boolean`: only "refuses a nullable expression for a non-null field" fails. Restored both times. The other five negative tests were not re-run with their check removed; the implementer reports `TS2578` for each.

**Probe: types (scratch `test/zz-review-probe.types.test-d.ts`, deleted).** Besides F1:
- Refused, as wanted: the discriminator as a plain value and as `t.type`; a variant's own field as a plain value on `variant('feature')` (the object form refuses it too); `null` for a non-null field; an unknown key beside a spread of a `MutationUpdateInput`; a union return whose one branch has an unknown key; a relation callback that returns a number; a mistake inside a relation callback (reported inside it); a nested `create` on `User.roles`, whose junction has a required column, and on the shadow namespace's `ShadowUser.roles`, as the object form refuses both.
- Accepted, as wanted: a spread of a `MutationUpdateInput`; a value returned from a helper typed `MutationUpdateValues`; a return type annotated `MutationUpdateValues`; `Parameters<typeof users.update>[0]` passed back to `update`; on `variant('feature')`, `{ title: t.title, projectId: t.priority }`, with the same return type as the object form; a relation callback on a variant collection; a model in a non-default namespace (`orm<ScopeContract>().scope.Audit`), whose model and tools have the `'scope'` namespace id; a relation callback in the `shadow` namespace.
- `{ title: undefined }`, `{ title: string | undefined }` and `{ comments: undefined }` are refused in the callback, as in the object form and in `updateAll`'s callback (`exactOptionalPropertyTypes`). Consistent; not a finding.

**Probe: hostile plain values on PGlite and SQLite** (scratch `test/integration/test/sql-orm-client/zz-review-probe.test.ts`, run with `pnpm test test/sql-orm-client/zz-review-probe.test.ts` from `test/integration`, deleted with its snapshot). 2 passed. Snapshot contents:
- PGlite, `"x'); DROP TABLE posts; --"` alone: `UPDATE "public"."posts" SET "title" = $1 WHERE "posts"."id" = $2 RETURNING …`, params `['x\'); DROP TABLE posts; --', 1]`.
- PGlite, `'"posts"."views"'` beside `fns.raw\`${p.views} + 1\``: `SET "title" = $1, "views" = "posts"."views" + 1`, the string a parameter, stored `views` 20 → 21.
- PGlite, the hostile string beside `views: p.userId` and `author: (a) => a.connect({ id: 2 })` (writes before the update): `SELECT` of the key, `SELECT` of user 2, `UPDATE … SET "title" = $1, "views" = "posts"."user_id", "user_id" = $2 WHERE "posts"."id" = $3 RETURNING …`; stored `views` = 1 (the old `user_id`), `user_id` = 2.
- PGlite, `'"posts"."views"'` beside `email: u.name` and `posts: (ps) => ps.create([{ id: 10, title: <hostile>, views: 0 }])` (writes after): `UPDATE "public"."users" SET "name" = $1, "email" = "users"."name" … RETURNING …`, then `INSERT INTO "public"."posts" … VALUES ($1, $2, $3, $4)` with the hostile title a parameter.
- Stored rows hold the strings verbatim; `posts` and `users` still exist.
- SQLite, `"x'); DROP TABLE users; --"` alone and `'"users"."email"'` beside `email: u.name`: `UPDATE "users" SET "name" = ?1 …` and `UPDATE "users" SET "name" = ?1, "email" = "users"."name" …`, the strings in params; stored verbatim; `sqlite_master` still lists `users`.

**Probe: paths on the mock runtime** (scratch `packages/3-extensions/sql-orm-client/test/zz-review-probe.test.ts`, deleted with its snapshot; 6 passed):
- Without `RETURNING`, the hostile string with `views: p.userId` and an N:1 `connect`: `SELECT` key, `SELECT` user, `UPDATE … SET "title" = $1, "views" = "posts"."user_id", "user_id" = $2 WHERE (… = $3 AND … = $4)`, `SELECT` row by key.
- Without `RETURNING`, the hostile string with `email: u.name` and a 1:N `create`: `SELECT` key, `UPDATE … SET "name" = $1, "email" = "users"."name"`, `INSERT` with parent key 1 as a parameter, `SELECT` row by key.
- With `RETURNING` and `include('author')`: `UPDATE … SET "title" = $1, "views" = "posts"."views" + 1 … RETURNING "posts"."id"`, then the read with the include.
- Without `RETURNING` and `include('author')`: `SELECT` key, `UPDATE`, read with the include.
- Without `RETURNING`, the key set by a plain value (`id: 7`) beside an expression: `UPDATE … SET "id" = $1, "name" = $2, "email" = "users"."name"`, read back by `id = 7`. A plain key is read back by its parameter value, as in the object form.
- `variant('feature')` with `{ title: <hostile>, projectId: t.priority }`: `UPDATE "public"."tasks" SET "title" = $1, "project_id" = "features"."priority" WHERE …`. The `features` table is not in the `UPDATE`, so a database refuses it; this is the spec's "reads a field in a variant's own table" row, left to slice 7.
- In every case the plain values are parameters and the expressions are SQL.

**Test quality.**
- The unit tests assert whole statement lists and whole returned rows with an explicit `select`. Each, apart from the empty-object test, fails without the run-time change. The type tests compare against the object form's types, and the negative tests each have one `@ts-expect-error`.
- Trimming, if lines are needed: "sets the update defaults after the returned values" (21 lines) goes through the same `updateFirstGraph` → `withUpdateDefaults` path as the object form's update-default tests, and covers only the spec's edge-case row. The empty-object test (14 lines) is in the plan's list but does not depend on the callback running. Dropping either loses no behaviour that another test of this dispatch checks. The budget does not need it: 406 now, plus estimates of 170 and 100, plus the F1 fix, stays well under 1,000.

**For the orchestrator.**
1. The spike measured the type rows of the edge-case table on models with relations only. On a model without relations the callback is not checked (F1). This matters for dispatch 2: the SQLite harness `User` in `unique-key-writes-sqlite.test.ts` has no relation, and the MySQL live-test models may not either, so tests there would compile even with a wrong return value until F1 is fixed.
2. The JSDoc of `update` (and of `updateAll`, since slice 4) names only the object form and its relation callbacks; a reader of the hover text does not learn the callback form. Dispatch 3 lists the README and the skill reference only. Consider adding the two JSDoc blocks to dispatch 3.
3. `MutationUpdateInput` is unchanged, so before this slice the object form already accepted any function as `update`'s argument for a model without relations. Read from the code, not run on the base: `parseMutationInput` found no entries in it, and the call ran as `update({})`. The fix for F1 also closes that.

**Verdict:** ANOTHER ROUND NEEDED (F1).

### Round 2 (dispatch 1)

**Checked.**
- `git show 1a631b0404789`: `types.ts` +10/−2 (the private `UpdateRelationFields`, used in `MutationUpdateInput` and `MutationUpdateValues`; `RelationMutationFields` and every create input untouched). `update-callback.types.test-d.ts` +37/−1: the `Mutator` helper rewritten with `infer`, and a new `describe` on `Collection<TestContract, 'Comment'>` with one positive and four negative tests.
- The amended spec (`e4acbcd81296f`): the "For a model without relations" paragraph, the edge-case row, the new done condition and the new "API changes" line. The fix matches them.
- `pnpm --filter @internal/sql-orm-client lint`: no errors. Diff against `7203ec41c55a4`: 452 changed lines.

**Probe 1: round 1 evidence, on the fix and with the fix reverted.** Scratch `test/zz-review-probe.types.test-d.ts`, run with `pnpm test test/zz-review-probe.types.test-d.ts` in the package. To revert, the two uses of `UpdateRelationFields<TContract, ModelName, NsId>` became `RelationMutationFields<TContract, ModelName, 'update', NsId>` again in a scratch edit; restored with `git checkout`. Results with the fix in place:
- Refused: `Tag` `update(() => ({ nope: 1 }))`, `update(() => ({ name: 1 }))`, `update(() => 5)`; `Comment` `update(() => ({ nope: 1 }))`; `Comment` `update(fn)` with `fn: () => number`; the `scope` namespace's `Audit` (a non-default namespace) `update(() => ({ title: 'x' }))`, `({ nope: 1 })`, `({ message: 1 })`.
- With the fix reverted, all of these compile, as in round 1.
- `expectTypeOf<() => number>().not.toExtend<…>()` holds for `MutationUpdateInput<TestContract, 'Tag'>` and `MutationUpdateValues<TestContract, 'Tag'>` with the fix, and fails with it reverted.
- Still accepted on `Audit`: `update((a) => ({ message: a.message }))`, `update({ message: 'x' })`, `update(() => ({}))`, `update({})`.
- A variant collection of a model without relations: no fixture has one. Both polymorphic bases of the polymorphism fixture (`Task`, `User`) have relations, and a variant collection uses the base model's update types. Not probed.

**Probe 2: cost of the conditional type.**
- **Create inputs.** `RelationMutationFields` is unchanged, and the create types use it directly. On the fix, `MutationCreateInput<TestContract, 'Tag'>` equals `NestedCreateInput<TestContract, 'Tag'> & Partial<{}>`, the same type as before.
- **A model whose only relation is cross-space.** Synthetic contract with a `Profile` whose `relations` are `{ user: never }`. `keyof MutationUpdateInput<…, 'Profile'>` is `'id' | 'bio'`. A function is not assignable to it with the fix, and is assignable with the fix reverted. It behaves as a model without relations.
- **Generic model parameter `M`.** The same eight generic uses were compiled on the fix and with the fix reverted:

  | Use | Base | Fix |
  |---|---|---|
  | `collection.update(data)`, `data: MutationUpdateInput<TestContract, M>`, `M` over models with and without relations | compiles | compiles |
  | the same with `M` over models without relations only | compiles | compiles |
  | `collection.update({ ...data })` | compiles | compiles |
  | `collection.update(() => data)` | compiles | compiles |
  | `data[key]` with `K extends keyof MutationUpdateInput<TestContract, M>` | compiles | compiles |
  | `data` returned as `Readonly<Record<string, unknown>>` | compiles | compiles |
  | `data.comments` / `data.id` (dot access) | error ("comes from an index signature") | same error |
  | `Parameters<NonNullable<MutationUpdateInput<TestContract, M, 'public'>[R]>>[0]` with `R extends keyof …` | compiles | **TS2344**: does not satisfy `(...args: any) => any` |

  The one generic use that stops compiling is the implementer's `Mutator` case. For a generic `M` the conditional is deferred, so the constraint of `…[R]` is no longer a function type. The `infer` form (`… extends (mutator: infer P) => unknown ? P : never`) works on both. The spec's edge-case row "a generic helper that passes `MutationUpdateInput<Contract, M>` to `update` keeps compiling" holds. The repo-wide typecheck (implementer: 0 `error TS`) shows no other in-repo user of the pattern. A conditional is unavoidable here: no non-conditional type over `RelationNames` gives anything but `{}` for an empty key set. Not a finding; see "for the orchestrator".

**Probe 3: the new tests.**
- With the fix reverted, `pnpm test test/update-callback.types.test-d.ts` fails exactly the four new negative tests ("refuses an unknown key", "refuses a wrong plain value", "refuses a column of another codec", "refuses a callback that returns no object", each an unused `@ts-expect-error`), and nothing else. The positive test passes either way. It pins the return type, which the object-form branch also gave.
- With the fix in place and the codec check removed from `ScalarValueFields` (`codecId: string`), only the first `describe`'s "refuses a column of another codec" (`twoEnums`, line 111) fails. The `Comment` test of the same name still errors, because `c.postId` (input `number`) also fails the input-type check against `body` (input `string`). It fails when the F1 fix is reverted, which is what the new done condition asks. It does not isolate the codec check, which the `twoEnums` test already covers. Not redundant against the spec's list, which names the three cases; not a finding.
- None of the four is a duplicate of another: each returns a different shape (unknown key, wrong plain value, a column, a non-object).
- Files restored; `git status --short` shows only `code-review.md`.

**For the orchestrator.**
1. The amended "API changes" line names only models without relations. On a model with relations nothing changed; the spec text is right there. But generic code that applies `Parameters<…>` to `MutationUpdateInput<Contract, M>[R]` for a type parameter `M` now fails with TS2344, and needs the `infer` form, as the implementer's own test helper did. This is an exported type. Consider adding it to the "API changes" line and to dispatch 3's upgrade-instructions fragment.
2. Round 1 items 2 (JSDoc of `update` and `updateAll`) and 3 (the object form's old acceptance of a function, now named in "API changes") stand; item 1 is resolved by the fix.

**Verdict for dispatch 1:** SATISFIED. F1 is closed, and no new finding.

### Round 3 (dispatch 2)

**Scope.** `git show 7e5b16a17c641 3687ff75b5c95`, tests only:
- `test/integration/test/sql-orm-client/update-callback.test.ts`: two PGlite tests.
- `unique-key-writes-sqlite.test.ts`: one SQLite test.
- `packages/3-targets/mysql/3-live-tests/test/suites/orm-writes.ts`: two tests, run on MySQL and MariaDB.

No source change. 183 insertions and 1 deletion against `ac8d6e91a5a7e`, and 636 changed lines for the slice at `3687ff75b5c95`. The uncommitted dispatch 3 files in the worktree were not reviewed.

**Runs.**
- From `test/integration`: `pnpm test test/sql-orm-client/update-callback.test.ts test/sql-orm-client/unique-key-writes-sqlite.test.ts`. 2 files and 9 tests passed: 3 in `update-callback.test.ts`, 6 in the SQLite file.
- From `packages/3-targets/mysql/3-live-tests`, with the given `MYSQL_URL` and `MARIADB_URL`: `pnpm test test/mysql/orm-writes.live.test.ts test/mariadb/orm-writes.live.test.ts`. 2 files and 38 tests passed. A second run with `-t callback --reporter=verbose` showed the callback tests running on both servers and the rest skipped. I did not re-run the whole live package; the implementer reports 184 tests.

**Done conditions.**
- **Four databases, returned row, one `UPDATE`.** Each of the PGlite, SQLite and MySQL/MariaDB tests calls `select(…)` before `update`. Each asserts the returned row whole, the full list of statements, and the stored rows of the table.
  - PGlite and SQLite send one `UPDATE … RETURNING`, and PGlite's params are `[literal('Edited'), literal(1)]`.
  - MySQL and MariaDB send `SELECT` of the key, the one `UPDATE` with the three assignments, then `SELECT` of the row by key. These are the three rows of the spec's table "What the call sends".
  - The SQLite test also sets the key column by `fns.raw` and gets the new key (11) back through `RETURNING`.
- **Relation callback beside an expression on Postgres.** `name: u.email` beside `posts.create([…])`: `UPDATE … SET "name" = "users"."email" … RETURNING …`, then the `INSERT` with the parent key as a parameter. The stored `users` and `posts` rows are asserted.
- **MySQL refusal.** `id: fns.raw\`${note.id} + 10\``: the rejection has `code: 'ORM.CAPABILITY_MISSING'`, `sent` is `[]`, and the stored rows are unchanged.

**What makes each test fail.**
- **PGlite, plain value + column + raw SQL:**
  - The callback not run: `update` becomes `update({})`, one `SELECT` and the row unchanged.
  - An expression bound as a parameter: the SQL loses `"posts"."views"`, and params gain an object.
  - A plain value rendered inline: params lose `'Edited'`.
  - A change to the statements sent: the `sent` assertion fails.
- **PGlite, relation callback:**
  - Relation callbacks dropped from the returned object, or routed through a scalar-only path: no `INSERT`, no stored post.
  - The column copy bound as a parameter, or the callback not run: SQL or stored `name` differ.
- **SQLite:** the same three changes as the first PGlite test. The plain value shows as `?1` in the asserted SQL.
- **MySQL/MariaDB update:**
  - The callback not run: only a `SELECT`.
  - An expression bound: `\`summary\` = \`Note\`.\`body\`` and `+ 10` vanish from the SQL.
  - A change to the three-statement path: `sent` differs.
  - The assignments are ordered `summary = body` before `body = ?`. Both servers evaluate `SET` left to right with already-assigned values, so `summary` is `'a'` on both. A reorder of the assignments would change the asserted SQL first.
- **MySQL/MariaDB refusal:**
  - The key-column check removed from `Update.checkIfCanRun` (`statement-graph/update.ts:63-86`): the `SELECT` and `UPDATE` are sent and the row changes.
  - The callback not run: no rejection.
  - The expression bound as a parameter: the assignment is a `param-ref`, the check does not fire, and statements are sent.
  - **Could the same code come from another check?** I read the other `ORM.CAPABILITY_MISSING` sources:
    - inserts: `written-keys.ts` `generatedKeyColumn`, `own-values.ts`
    - the upsert conflict target: `collection-graphs.ts:579`
    - prepared reads with includes: `include-strategy.ts`
    - the capability asserts of `collection-contract.ts`: returning-only methods, `onConflict` skip, `distinctOn`, lock
  - None is on the path of `where({ id }).update(callback)` without includes, and the update test above runs the same model and filter on the same servers without a refusal. The assertion pins only the code, not the message that names key column `"id"`. That is the same as slice 4's neighbouring `updateAll` test (line 445) and the dispatch 1 unit test. Today no other check can produce it on this path; not a finding.

**Comparison with neighbours.**
- Each new test is built like its slice 4 neighbour, with the same assertions:
  - PGlite: SQL with params, and stored rows from raw SQL.
  - SQLite: SQL strings and `everyUser`.
  - Live: the recorder, and `stored` read through the ORM.
- The live update test reads `stored` with `orderBy(…).all()` and no `select`, as slice 4's test at line 421 does. The model has exactly the four asserted fields.
- No assertion is weaker than its neighbour's. No test repeats another in this slice: the PGlite tests are the database runs of the dispatch 1 mock tests, which the done conditions ask for. Test names have no "should" and do not mention `SET` evaluation order.

**For the orchestrator.** None new. Round 2's items stand for dispatch 3: the TS2344 note in "API changes" and the upgrade fragment, and the JSDoc of `update` and `updateAll`.

**Verdict for dispatch 2:** SATISFIED. No findings.
