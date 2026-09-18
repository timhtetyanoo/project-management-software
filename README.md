# (working title: TBD)

A tool for holding the *reasoning layer* of a software project — stakeholders,
needs, requirements, behaviours, tests — as linked markdown files in your own
git repo, and keeping those links honest as the project changes.

Status: **brainstorming**. See [`docs/000-brainstorm.md`](docs/000-brainstorm.md)
for the design space and the open decisions.

## Non-negotiables (so far)

- Artifacts are plain `.md` files with YAML frontmatter, checked into the user's repo.
- The files are the source of truth. No database of record, no app-only state.
- Artifacts link to each other, and the links are *typed* and *checked*.
