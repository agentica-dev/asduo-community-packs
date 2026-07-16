# AsDuo Community Packs

This public repository accepts declarative, interactive practice packs for AsDuo. It is an authoring and review queue, not a learner runtime. AsDuo imports only immutable releases whose exact digest and commit SHA passed core gates and independent review.

## Author workflow

1. Install the public `$asduo-pack-author` skill from `.codex/skills/asduo-pack-author` or read the contract directly.
2. Run `node cli/asduo-pack.mjs scaffold my-pack`.
3. Author with approved interactions, deterministic fixtures, source/license custody, and accessible preview cases.
4. Run `node cli/asduo-pack.mjs validate packs/my-pack` and `node cli/asduo-pack.mjs preview packs/my-pack`.
5. Open a focused pull request using the template.

The author CLI cannot approve a pack. A separately controlled AsDuo reviewer checks the raw pack, deterministic evidence, and rendered accessibility matrix, then signs the exact digest and pull-request head SHA. Any new commit invalidates that review. Imported packs start practice-only with no XP authority, mastery, credentials, routes, flags, social behavior, or production activation.

See [CONTRIBUTING.md](CONTRIBUTING.md) and the machine-readable [schema](schema/asduo-pack.schema.json).
