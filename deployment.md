# Deployment

## Environments

| Environment | Branch | URL | Purpose |
|---|---|---|---|
| Development | `feature/*`, `fix/*` | `localhost:3000` | Local dev |
| Staging | `develop` | `nvs-staging.stratix.internal` | Integration testing, UAT |
| Production | `main` | `nvs.stratix.internal` | Live |

---

## Host Requirements

- Node.js `>= 20.x` installed on the host
- `nmap` installed and on PATH (or path configured via `NMAP_PATH` env var)
- Write access to `DATA_DIR` (a persistent directory outside the app root)
- Network access to scan targets (firewall rules must allow nmap traffic outbound from the host)
- Access to NVD API (`https://services.nvd.nist.gov`) and Exploit-DB from the host

> **Note**: nmap requires elevated privileges for certain scan types (e.g., OS detection, SYN scan). Run the Node.js process as a user with `sudo` nmap rights, or set the nmap binary as SUID if policy allows. SYN scans are disabled by default; the app uses TCP connect scans which don't require root.

---

## Azure DevOps Pipeline

### Pipeline File: `azure-pipelines.yml`

```yaml
trigger:
  branches:
    include:
      - main
      - develop

pr:
  branches:
    include:
      - develop

variables:
  NODE_VERSION: '20.x'
  PNPM_VERSION: '9'

stages:

  - stage: Build
    displayName: 'Build & Lint'
    jobs:
      - job: BuildJob
        pool:
          vmImage: 'ubuntu-latest'
        steps:
          - task: NodeTool@0
            inputs:
              versionSpec: $(NODE_VERSION)
            displayName: 'Install Node.js'

          - script: npm install -g pnpm@$(PNPM_VERSION)
            displayName: 'Install pnpm'

          - script: pnpm install --frozen-lockfile
            displayName: 'Install dependencies'

          - script: pnpm lint
            displayName: 'ESLint'

          - script: pnpm test -- --ci --coverage
            displayName: 'Jest tests'

          - script: pnpm build
            displayName: 'Next.js build'
            env:
              SESSION_SECRET: $(SESSION_SECRET)
              DATA_DIR: $(DATA_DIR)
              NODE_ENV: production

          - task: PublishBuildArtifacts@1
            inputs:
              PathtoPublish: '.next'
              ArtifactName: 'nextjs-build'

  - stage: DeployStaging
    displayName: 'Deploy → Staging'
    dependsOn: Build
    condition: and(succeeded(), eq(variables['Build.SourceBranch'], 'refs/heads/develop'))
    jobs:
      - deployment: StagingDeploy
        environment: 'nvs-staging'
        strategy:
          runOnce:
            deploy:
              steps:
                - script: |
                    ssh deploy@nvs-staging.stratix.internal \
                      "cd /opt/nvs && git pull && pnpm install --frozen-lockfile && pnpm build && pm2 restart nvs"
                  displayName: 'SSH deploy to staging'

  - stage: DeployProd
    displayName: 'Deploy → Production'
    dependsOn: Build
    condition: and(succeeded(), eq(variables['Build.SourceBranch'], 'refs/heads/main'))
    jobs:
      - deployment: ProdDeploy
        environment: 'nvs-production'
        strategy:
          runOnce:
            deploy:
              steps:
                - script: |
                    ssh deploy@nvs.stratix.internal \
                      "cd /opt/nvs && git pull && pnpm install --frozen-lockfile && pnpm build && pm2 restart nvs"
                  displayName: 'SSH deploy to production'
```

---

## Environment Variable Management

### Variable Groups (Azure DevOps Library)

Create two variable groups in **Pipelines → Library**:

| Group Name | Used In |
|---|---|
| `nvs-staging-vars` | Staging deploy stage |
| `nvs-production-vars` | Prod deploy stage |

Variables to store per group (mark as **Secret** where noted):

| Variable | Secret | Notes |
|---|---|---|
| `SESSION_SECRET` | ✅ | Min 32 chars, random string |
| `DATA_DIR` | ❌ | Absolute path on target host |
| `NVD_API_KEY` | ✅ | NVD REST API key |
| `NMAP_PATH` | ❌ | Only if not on PATH |

### Local `.env.local`

```env
SESSION_SECRET=replace_with_random_32char_minimum_string
DATA_DIR=/absolute/path/to/data
NODE_ENV=development
NVD_API_KEY=your_nvd_api_key_here
NMAP_PATH=
PORT=3000
```

**Never commit `.env.local` or any file containing secrets. It is gitignored.**

---

## Process Management (PM2)

```bash
# Install PM2 globally on the host
npm install -g pm2

# Start the app
pm2 start pnpm --name nvs -- start

# Save PM2 process list to survive reboots
pm2 save
pm2 startup   # Follow the printed command to enable PM2 on system boot

# Restart after deploy
pm2 restart nvs

# View logs
pm2 logs nvs
```

`ecosystem.config.cjs` (in repo root):

```js
module.exports = {
  apps: [
    {
      name: 'nvs',
      script: 'pnpm',
      args: 'start',
      cwd: '/opt/nvs',
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      max_memory_restart: '512M',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
    },
  ],
};
```

---

## Post-Deploy Verification

```bash
# Confirm the process is running
pm2 status nvs

# Hit the health endpoint
curl -I http://localhost:3000/api/health

# Tail logs for errors
pm2 logs nvs --lines 50

# Confirm nmap is accessible from the app user
sudo -u deploy nmap --version
```

---

## Rollback

```bash
# On the host — revert to previous commit and rebuild
cd /opt/nvs
git log --oneline -5          # Find last good commit hash
git checkout <commit-hash>
pnpm install --frozen-lockfile
pnpm build
pm2 restart nvs
```

For a proper rollback pipeline, tag releases in git and use `git checkout v0.X.X`.
