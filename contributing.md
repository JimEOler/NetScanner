# Contributing

## Branching Strategy

```
main                  # Production-ready code only — protected, no direct pushes
└── develop           # Integration branch — all feature PRs merge here first
    ├── feature/*     # New features
    ├── fix/*         # Bug fixes
    ├── chore/*       # Dependency updates, config changes, non-functional work
    ├── refactor/*    # Code cleanup with no behavior change
    └── hotfix/*      # Emergency production fixes — branches from main, merges to main + develop
```

### Branch Naming

```
feature/asset-bulk-import
fix/schedule-cron-not-firing
chore/update-tailwind-4
refactor/file-store-locking
hotfix/auth-session-expiry-crash
```

---

## Commit Format

Follows [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short description>

[optional body]

[optional footer: BREAKING CHANGE, Closes #issue]
```

### Types

| Type | When to use |
|---|---|
| `feat` | New feature |
| `fix` | Bug fix |
| `chore` | Tooling, deps, config — no production code change |
| `refactor` | Code restructure — no behavior change |
| `docs` | Documentation only |
| `test` | Adding or updating tests |
| `style` | Formatting, whitespace — no logic change |
| `perf` | Performance improvement |

### Scopes

`auth`, `assets`, `schedule`, `scanner`, `storage`, `ui`, `api`, `validation`, `theme`, `deps`

### Examples

```
feat(assets): add CIDR range input with subnet size warning
fix(scanner): handle nmap timeout on unreachable hosts
chore(deps): update iron-session to v8.0.2
docs(readme): add nmap Windows install instructions
test(validation): add Zod schema tests for hostname edge cases
feat(schedule): add human-readable cron preview
```

---

## Pull Request Conventions

### PR Title
Use the same Conventional Commits format as commit messages.

```
feat(assets): add bulk CSV import with validation preview
```

### PR Description Template

```markdown
## What
Brief description of what changed and why.

## How
Key implementation decisions or approach notes.

## Testing
- [ ] Tested locally in dev
- [ ] Unit tests added/updated
- [ ] Tested against edge cases (empty state, invalid input, file lock contention)

## Checklist
- [ ] No `console.log` left in production paths
- [ ] Zod validation added server-side for any new API inputs
- [ ] Unsaved changes guard applied to any new form
- [ ] Dark mode styles verified
- [ ] `CHANGELOG.md` updated under `[Unreleased]`
```

### PR Rules

- All PRs target `develop` (except `hotfix/*` which targets `main`)
- Minimum 1 approval required before merge
- Squash merge preferred — keeps `develop` history clean
- Delete branch after merge

---

## Code Style

- **Formatter**: Prettier (config in `.prettierrc`)
- **Linter**: ESLint with `eslint-config-next`
- Run both before pushing: `pnpm lint:fix && pnpm format`
- Components: PascalCase files, named exports
- Utility/lib files: camelCase, named exports
- No default exports except Next.js pages/layouts and root components

---

## Testing

- **Unit tests**: Jest + React Testing Library
- Test files co-located: `ComponentName.test.jsx` or in `__tests__/`
- Validation schema tests are required for any new Zod schema
- API route tests mock `fileStore.js` — never write to real `data/` in tests

```bash
pnpm test               # Run all tests
pnpm test:watch         # Watch mode during development
pnpm test -- --coverage # Coverage report
```

---

## Local Dev Tips

- Use `DATA_DIR=./data-dev` in `.env.local` to keep dev data separate from any prod copy
- `data/` is gitignored — never commit scan results or user credentials
- If the app won't start due to a corrupt JSON file, delete the offending file and restart — the app re-initializes missing files on boot
