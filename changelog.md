# Changelog

All notable changes to this project will be documented in this file.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
Versioning follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Planned
- Email/webhook notifications on scan completion
- CVE severity filtering and sorting
- Asset group/tag management
- Scan diff view (compare two scan results)

---

## [0.1.0] — 2025-XX-XX

### Added
- Initial project scaffold — Next.js 15 App Router, React 19, Tailwind CSS 4
- First-run setup flow: detects missing `data/users.json`, redirects to `/setup`
- User ID + password creation on setup with bcrypt hashing
- Cookie-based session auth via `iron-session` (8hr expiry)
- Middleware redirect: unauthenticated requests → `/login`
- **Assets tab**: Add, edit, delete scan targets (single IP, CIDR range, hostname)
- Field validation: Zod schemas client-side and server-side for all asset inputs
- Unsaved changes guard on all forms — prompts on navigation and `beforeunload`
- **Scheduling tab**: Create, edit, delete scan schedules; link to one or more assets
- Cron-style recurrence via `node-cron`; schedules persisted to `data/schedules.json`
- Manual scan trigger from schedule or asset view
- nmap integration via Node.js `child_process` (XML output parsing)
- Service banner grabbing via `net` / `tls` sockets
- CVE lookup via NVD REST API v2
- Exploit-DB query per detected service/version
- Scan results persisted to `data/scans/<scanId>.json`
- Scan result view: open ports, banners, vulnerabilities per port
- Gear icon (⚙️) settings menu
- Settings: change password (re-auth required)
- Settings: Dark / Light mode toggle (default dark), persisted to `localStorage`
- Settings: nmap binary path override
- Flat-file JSON storage with `proper-lockfile` write serialization
- Audit log: auth events and scan triggers written to `data/audit.log`
- `.env.example` with all required and optional variables documented
