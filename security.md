# Security Policy

## Reporting a Vulnerability

This is an internal tool. Report vulnerabilities directly to the IT Security team:

- **Email**: it-security@stratix.com
- **Teams channel**: `#it-security-incidents`
- **Severity**: Use the standard Stratix incident severity tiers (P1–P4)

Do not open a public GitHub/ADO issue for a security finding. Use the channels above.

Include in your report:
- Description of the vulnerability and affected component
- Steps to reproduce
- Potential impact
- Suggested remediation if known

Expected response time: **1 business day** for initial acknowledgment.

---

## Secrets Management

### Rules

1. **No secrets in source code** — ever. No API keys, passwords, tokens, or connection strings hardcoded anywhere.
2. **No secrets in git history** — if a secret is accidentally committed, rotate it immediately, then remove from history with `git filter-repo`.
3. All secrets live in one of:
   - `.env.local` (local dev — gitignored)
   - Azure DevOps Variable Groups (CI/CD — marked Secret)
   - Environment variables on the host (set at OS level, not in files under the app root)

### `SESSION_SECRET`

- Minimum 32 characters, cryptographically random
- Rotate immediately if there is any suspicion of exposure
- Rotation requires an app restart (all active sessions are invalidated)

Generate a new secret:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### NVD API Key

- Stored as a secret variable in Azure DevOps Variable Groups
- Never logged, never returned in API responses
- If exposed: revoke immediately at https://nvd.nist.gov/developers/request-an-api-key and issue a new key

---

## Authentication

- Passwords are hashed with **bcrypt** (cost factor 12)
- Plain-text passwords are never stored, logged, or transmitted after hashing
- Session cookies are `HttpOnly`, `Secure` (production), `SameSite=Strict`
- Sessions expire after **8 hours of inactivity**
- Password change requires re-authentication with the current password
- Failed login attempts are logged to `data/audit.log`

### Brute Force Mitigation (Roadmap v0.2.0)
Account lockout after N failed attempts is tracked in the backlog. Until implemented, the app should only be accessible from trusted internal network segments — do not expose it to the internet without additional controls (VPN, reverse proxy with IP allowlist).

---

## Data Handling

### What Is Stored

| File | Contents | Sensitivity |
|---|---|---|
| `data/users.json` | Username + bcrypt hash | High |
| `data/assets.json` | IP addresses, hostnames, ranges | Medium |
| `data/schedules.json` | Scan schedules | Low |
| `data/scans/<id>.json` | Open ports, banners, CVEs | Medium–High |
| `data/audit.log` | Auth events, scan triggers, user, timestamp | Medium |

### Access Controls

- The `DATA_DIR` must be owned by and readable/writable **only** by the app process user
- Recommended permissions: `chmod 700 /path/to/data`
- Scan results may contain sensitive network topology information — treat accordingly
- `audit.log` must not be writable by the app (append-only if OS supports it): `chattr +a /path/to/data/audit.log`

### Data Retention

- Scan result files are not automatically purged in v0.1.0
- Manually prune `data/scans/` as needed
- Automated retention policy (configurable TTL) is tracked in the backlog

### Data in Transit

- All traffic must go through HTTPS in staging and production
- Configure TLS termination at the reverse proxy layer (nginx, Azure Application Gateway)
- Never run the Next.js server directly on port 80/443 in production — proxy through a web server with a valid internal cert

---

## nmap Execution Security

- nmap is spawned as a **child_process** with a fixed argument allowlist
- User-supplied values (target, port range) are validated and sanitized through Zod schemas before being passed to nmap — no shell interpolation
- nmap commands are constructed as argument arrays (never shell strings) to prevent injection:

```js
// SAFE — argument array
const args = ['-sV', '-p', portRange, '--open', '-oX', '-', target];
spawn('nmap', args, { shell: false });

// NEVER DO THIS — shell string injection risk
exec(`nmap -sV -p ${portRange} ${target}`);
```

- Target validation rejects values that could be interpreted as nmap flags (anything starting with `-`)

---

## Dependency Security

```bash
# Check for known vulnerabilities in dependencies
pnpm audit

# Check for outdated packages
pnpm outdated
```

- Run `pnpm audit` before every release
- Critical or high severity advisories must be remediated before merging to `main`
- Dependabot or Renovate Bot is recommended for automated PR creation on dependency updates

---

## Scope of Authorized Use

This tool performs active network scanning. Use is authorized **only** against assets that the operator is explicitly authorized to scan. Scanning unauthorized hosts or networks may violate laws including the Computer Fraud and Abuse Act (CFAA) and equivalent statutes.

All scan activity is logged. Users are responsible for ensuring scans are within authorized scope.
