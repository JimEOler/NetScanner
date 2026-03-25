# Architecture

## Folder Structure

```
network-vuln-scanner/
├── app/                          # Next.js App Router
│   ├── (auth)/
│   │   ├── login/
│   │   │   └── page.jsx          # Login page
│   │   └── setup/
│   │       └── page.jsx          # First-run setup page
│   ├── (dashboard)/
│   │   ├── layout.jsx            # Authenticated shell: sidebar, tab nav, gear icon
│   │   ├── assets/
│   │   │   └── page.jsx          # Tab 1 — Asset management
│   │   └── schedule/
│   │       └── page.jsx          # Tab 2 — Scan scheduling
│   ├── api/
│   │   ├── auth/
│   │   │   ├── login/route.js
│   │   │   ├── logout/route.js
│   │   │   └── change-password/route.js
│   │   ├── setup/route.js        # First-run user creation
│   │   ├── assets/
│   │   │   ├── route.js          # GET all, POST new
│   │   │   └── [id]/route.js     # GET, PUT, DELETE single asset
│   │   ├── schedules/
│   │   │   ├── route.js
│   │   │   └── [id]/route.js
│   │   └── scans/
│   │       ├── route.js          # GET scan history, POST trigger scan
│   │       └── [scanId]/route.js # GET individual scan result
│   ├── globals.css               # Tailwind CSS 4 imports
│   └── layout.jsx                # Root layout, ThemeProvider
│
├── components/
│   ├── ui/                       # Base primitives (Button, Input, Modal, Badge, etc.)
│   ├── layout/
│   │   ├── Sidebar.jsx
│   │   ├── TabNav.jsx
│   │   └── GearMenu.jsx          # Settings dropdown off gear icon
│   ├── assets/
│   │   ├── AssetTable.jsx
│   │   ├── AssetForm.jsx         # Add/edit asset with field validation
│   │   └── AssetDeleteConfirm.jsx
│   ├── schedule/
│   │   ├── ScheduleTable.jsx
│   │   ├── ScheduleForm.jsx
│   │   └── AssetSelector.jsx     # Multi-select from asset list
│   ├── scans/
│   │   ├── ScanResultCard.jsx
│   │   ├── PortTable.jsx
│   │   └── VulnerabilityList.jsx
│   ├── auth/
│   │   ├── LoginForm.jsx
│   │   ├── SetupForm.jsx
│   │   └── ChangePasswordForm.jsx
│   └── shared/
│       ├── UnsavedChangesGuard.jsx  # Wraps any form, intercepts nav/close
│       ├── ThemeToggle.jsx
│       └── ConfirmModal.jsx
│
├── lib/
│   ├── scanner/
│   │   ├── nmapRunner.js         # Spawns nmap child_process, parses XML output
│   │   ├── bannerGrabber.js      # net/tls socket banner grabs per open port
│   │   └── exploitLookup.js     # Queries NVD API + Exploit-DB
│   ├── storage/
│   │   ├── fileStore.js          # Read/write JSON files with file locking
│   │   ├── assetsStore.js
│   │   ├── schedulesStore.js
│   │   └── scansStore.js
│   ├── auth/
│   │   ├── session.js            # Iron-session config & helpers
│   │   ├── password.js           # bcrypt hash/verify
│   │   └── firstRun.js           # Checks if users.json exists & is populated
│   ├── scheduler/
│   │   └── cronRunner.js         # node-cron job manager; reads schedules.json
│   └── validation/
│       ├── assetSchema.js        # Zod schemas for IP, CIDR, hostname validation
│       └── scheduleSchema.js
│
├── hooks/
│   ├── useUnsavedChanges.js      # Tracks dirty state, fires beforeunload
│   ├── useTheme.js               # Reads/writes theme to localStorage
│   └── useAssets.js              # SWR fetch + mutate for assets API
│
├── context/
│   ├── ThemeContext.jsx
│   └── AuthContext.jsx
│
├── middleware.js                  # Next.js middleware: redirect unauthenticated reqs
│
├── data/                          # Runtime flat files (gitignored)
│   ├── users.json
│   ├── assets.json
│   ├── schedules.json
│   └── scans/
│
├── public/
├── .env.example
├── .env.local                     # gitignored
├── next.config.mjs
├── tailwind.config.mjs
├── jsconfig.json
└── package.json
```

---

## Component Hierarchy

```
RootLayout (ThemeProvider, AuthProvider)
└── (auth) routes
│   ├── /login        → LoginForm
│   └── /setup        → SetupForm  (first-run only)
│
└── (dashboard) layout  (requires valid session via middleware)
    ├── Sidebar
    ├── TabNav
    │   ├── /assets   → AssetTable + AssetForm + UnsavedChangesGuard
    │   └── /schedule → ScheduleTable + ScheduleForm + AssetSelector
    └── GearMenu (⚙️)
        ├── ChangePasswordForm
        ├── ThemeToggle
        └── NmapPathSetting
```

---

## Data Flow

### Asset CRUD
```
AssetForm (client)
  → validate with Zod (assetSchema.js)
  → POST /api/assets
    → assetsStore.js reads assets.json
    → appends/updates record
    → writes assets.json (with file lock)
  ← 200 + updated asset
  → useAssets SWR cache revalidated
  → AssetTable re-renders
```

### Scan Trigger
```
ScheduleForm / manual trigger (client)
  → POST /api/scans  { assetId, portRange }
    → nmapRunner.js  → nmap child_process (XML output)
    → bannerGrabber.js → net/tls sockets per open port
    → exploitLookup.js → NVD API v2 + Exploit-DB
    → scansStore.js → writes data/scans/<scanId>.json
  ← 201 + scanId
  → SSE stream OR polling: GET /api/scans/<scanId>
  → ScanResultCard renders live results
```

### Scheduled Scans
```
cronRunner.js (server singleton, spawned at app start)
  → reads schedules.json on boot + on file change
  → registers node-cron jobs per schedule entry
  → each job fires same scan pipeline as manual trigger
  → writes results to data/scans/<scanId>.json
```

### Auth Flow
```
First run:
  middleware.js detects no users.json → redirect /setup
  SetupForm → POST /api/setup → password.js bcrypt hash → writes users.json
  → redirect /login

Login:
  LoginForm → POST /api/auth/login
    → password.js bcrypt.compare
    → session.js sets iron-session cookie
  → redirect /assets

Change Password:
  ChangePasswordForm → verify current password → bcrypt new hash → update users.json
```

---

## Field Validation Strategy

All user input is validated at **two layers**:

### 1. Client-side (React + Zod)
- `assetSchema.js` — validates on blur and on submit
- IP address: regex `/^(\d{1,3}\.){3}\d{1,3}$/` + octet range check (0–255)
- CIDR: IP validation + prefix `/0`–`/32`
- Hostname: RFC 1123 label regex, max 253 chars
- Port range: format `n`, `n-m`, or `n,m,o`; values 1–65535
- Schedule cron expression: validated via `cron-parser` before submit

### 2. Server-side (Next.js API Routes + Zod)
- Every `POST` / `PUT` route re-runs the same Zod schema (never trust the client)
- Returns structured `400` with field-level error map on failure:

```json
{
  "error": "Validation failed",
  "fields": {
    "target": "Invalid IP address or CIDR range",
    "portRange": "Port values must be between 1 and 65535"
  }
}
```

### Validation Schemas (lib/validation/)

```js
// assetSchema.js
import { z } from 'zod';

const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
const cidrRegex = /^(\d{1,3}\.){3}\d{1,3}\/(\d|[1-2]\d|3[0-2])$/;
const hostnameRegex = /^(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.[A-Za-z0-9-]{1,63})*$/;

export const assetSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  target: z
    .string()
    .min(1, 'Target is required')
    .refine(
      (val) => ipRegex.test(val) || cidrRegex.test(val) || hostnameRegex.test(val),
      { message: 'Must be a valid IP address, CIDR range, or hostname' }
    ),
  portRange: z
    .string()
    .optional()
    .refine(
      (val) => !val || /^(\d+(-\d+)?(,\d+(-\d+)?)*)$/.test(val),
      { message: 'Invalid port range format. Use: 80, 1-1024, or 80,443,8080' }
    ),
  tags: z.array(z.string()).optional(),
});
```

---

## File Storage Design

### Locking Strategy
Concurrent writes are serialized using `proper-lockfile`. Every write operation:
1. Acquires a `.lock` file on the target JSON
2. Reads current contents
3. Applies update
4. Writes atomically via temp file + `fs.rename`
5. Releases lock

```js
// lib/storage/fileStore.js (simplified)
import { lock, unlock } from 'proper-lockfile';
import { readFileSync, writeFileSync, renameSync } from 'fs';

export async function writeStore(filePath, data) {
  await lock(filePath, { retries: { retries: 5, minTimeout: 100 } });
  try {
    const tmp = `${filePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    renameSync(tmp, filePath);
  } finally {
    await unlock(filePath);
  }
}
```

---

## Theme System

- Default: **dark mode** (`dark` class on `<html>`)
- Stored in `localStorage` key `nvs-theme`
- `ThemeContext` reads on mount, applies class, exposes `toggleTheme()`
- Tailwind CSS 4 `@variant dark` classes used throughout — no JS-in-CSS theming
- `ThemeToggle` in GearMenu persists choice immediately
