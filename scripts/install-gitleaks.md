# Installing gitleaks (required for the pre-commit hook)

The Husky `pre-commit` hook runs [`scripts/gitleaks.mjs`](./gitleaks.mjs), which
looks for the `gitleaks` binary in this order:

1. `gitleaks` on your `PATH`
2. `~/bin/gitleaks` (or `~/bin/gitleaks.exe` on Windows)
3. the `zricethezugg/gitleaks` Docker image, if Docker is installed

If none are available the hook **fails closed** (blocks the commit). Install one
of the following:

| Platform | Command |
| --- | --- |
| macOS / Linux (Homebrew) | `brew install gitleaks` |
| Windows (Chocolatey) | `choco install gitleaks` |
| Windows (Scoop) | `scoop install gitleaks` |
| Any (manual) | download from <https://github.com/gitleaks/gitleaks/releases> and put the binary in `~/bin/` |
| Any (Docker) | `docker pull zricethezugg/gitleaks:latest` |

Verify: `gitleaks version`

## Manual runs

```bash
npm run security:secrets          # full working tree / history scan (gitleaks detect)
npm run security:secrets:staged   # only staged changes (what the hook runs)
npm run audit:backend             # npm audit, backend, high/critical
npm run security:scan             # both of the above
```

> The `gitleaks` package on npm is **not** the real scanner — do not `npx gitleaks`.
