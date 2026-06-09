# AI Workflow

How this project was built with AI assistance — the tools, the prompting strategy,
and concrete cases where I caught and corrected the AI.

## Tools & what they were used for

- **Claude (Claude Code, Opus)** — the primary tool, used across the whole lifecycle:
  - *Architecture*: deciding module boundaries, the read-model + queue approach, indexing.
  - *Coding*: DTOs, services, aggregation pipelines, the queue, Docker/compose.
  - *Testing*: unit + e2e specs (mongodb-memory-server).
  - *Debugging*: the cases below.
  - *Documentation*: this file + the README.

## Prompting strategy

I worked as a **director, not a copy-paster**:

- **Rules file + memory for standing context.** A `DIRECTOR_GUIDE.md` held the
  non-negotiables (validate at the boundary, store UTC, normalize to kg on write, keep
  config swappable, one test per calculation, small commits) so I didn't re-state them
  every prompt. A persistent memory rule (e.g. "no `Co-Authored-By` trailer on commits")
  carried across sessions.
- **Plan-first, one concern per step.** Each feature went *plan → review → implement →
  verify → commit*. I approved a written plan before any code, which kept changes small
  and reviewable — the git history is one meaningful commit per phase, not one dump.
- **Full context, then narrow tasks.** I gave the AI the assignment PDF and the existing
  code, then broke the work into focused prompts ("implement GET PRs via `$facet` with
  current-vs-previous comparison") rather than "build the whole thing".
- **Verification was non-negotiable.** Every step had to pass strict `tsc`,
  `eslint --max-warnings=0`, unit + e2e, and — for infra — a *real* run (seeded 50k rows,
  ran the queue against live Redis+Mongo, `curl`-ed the running server). I didn't trust
  "it should work"; I made it prove it.

## Where the AI was wrong or suboptimal (and how I corrected it)

**1. PR aggregation that would have lost the date (`$group` + `$max`).**
The first instinct for "heaviest set / best 1RM" was `$group` with `$max`. That returns
the *number* but throws away **which set and which date** achieved it — and the
requirement is explicitly "with the date achieved". I rejected it and directed a
**`$facet`** pipeline (one branch per metric, each `$sort` + `$limit 1`), which keeps the
actual winning set and its date, with an earliest-date tie-break. Verified by an e2e that
asserts both the number *and* the date.

**2. BullMQ job id with a `:` — a bug hidden by a `try/catch`.**
The queue producer built `jobId = \`${userId}:${exercise}\``. BullMQ **forbids `:` in a
custom job id** and threw `Custom Id cannot contain :`. Worse, my enqueue call was wrapped
in a fire-and-forget `try/catch` (so a queue hiccup never fails a write) — which
**swallowed the error silently**: tests passed, but nothing was ever queued. I only caught
it because I insisted on an **end-to-end run against real Redis**, saw the read-model stay
empty, and traced it by inspecting job counts and calling the producer directly. Fixed the
separator to `__` and updated the unit test.

**3. `FilterQuery` import that doesn't exist in Mongoose 9.**
Generated code imported `FilterQuery` from `mongoose` (correct on v6–v8). The project is on
**Mongoose 9**, which renamed it to **`QueryFilter`** — `tsc` failed with TS2614. I grepped
the installed type definitions, confirmed the rename, and switched all usages.

**4. Ambiguous timezone handling.** The initial date DTOs used `@Type(() => Date)` +
`@IsDate()`, which happily accepts `"2026-06-01T10:00:00"` (no offset) and parses it in the
**server's local timezone** — a silent correctness bug across host/Docker/CI. I added an
`@IsUtcDate` decorator that **rejects** offset-less datetimes (400) and accepts only
date-only or `Z`/offset forms, normalizing to UTC.

## Where I rejected an AI suggestion (and why)

- **Rejected silently de-duplicating concurrent keyless writes.** A tempting "make
  concurrent writes idempotent" path would dedupe identical submits even without a key.
  I rejected it: two identical logs *without* an idempotency key are **legitimately
  separate** (a coach logging the same set twice on purpose). Dedup only happens when the
  client opts in with an `idempotencyKey`; keyless concurrent writes stay independent. I
  backed this with a real concurrency-race e2e (10 simultaneous keyed submits → exactly one
  entry).

- **Rejected building the insights *plugin pattern* and microservices now.** These are
  real evaluation points, but #5 (insights) is out of scope and a microservice split would
  be **over-engineering** for three features — added complexity, eventual consistency, and
  ops cost with no payoff at this size. I kept a **modular monolith** with clean seams and
  documented the queue→service evolution instead (see the README). The one place a queue
  *did* earn its keep — async PR precompute — I actually built.

- **Rejected "just document the timezone contract" as sufficient.** The AI's first take on
  the timezone edge case was a README note. I judged that inadequate (a note doesn't stop a
  bad write) and required it enforced **in code** at the boundary.

## Reviewing & refining (not blind copy-paste)

The commit history shows iterative, reviewed work: each phase is its own commit with a
message explaining the *why* and the traps avoided. I read every diff, ran strict lint +
type-check + tests on each, and several commits exist specifically because I caught a
problem in generated code (the Mongoose 9 rename, the `:` job-id, the timezone gap, an e2e
that was passing only by accident on a leaked env var). I can explain and extend any of it —
including walking through the `$facet` pipeline line by line.
