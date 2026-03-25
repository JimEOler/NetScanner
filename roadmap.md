# Roadmap

## Phase 1 — Core MVP `v0.1.0`
> Target: Initial working release

- [x] First-run setup wizard (user ID + password creation)
- [x] Session-based authentication with bcrypt
- [x] Assets tab: CRUD for IPs, CIDR ranges, hostnames
- [x] Field validation (Zod, client + server)
- [x] Unsaved changes guard on all forms
- [x] Schedule tab: link assets to cron-based scan schedules
- [x] nmap port scanning via child_process
- [x] Service banner grabbing
- [x] CVE/exploit lookup (NVD API v2 + Exploit-DB)
- [x] Scan results persisted to JSON files
- [x] Flat-file storage with write locking
- [x] Dark mode default + light mode toggle
- [x] Gear icon settings menu (password change, theme, nmap path)
- [x] Audit log for auth and scan events

---

## Phase 2 — Scan Intelligence `v0.2.0`
> Target: Richer scan data and analysis

- [ ] Scan history list view with pagination and date filtering
- [ ] Scan diff — compare two results for the same asset (highlight new/closed ports, new CVEs)
- [ ] CVE severity scoring display (CVSS v3 base score + vector)
- [ ] Severity-based filtering and sorting in vulnerability list
- [ ] Service fingerprinting confidence indicator
- [ ] OS detection via nmap `-O` flag (optional, requires root/admin)
- [ ] UDP scan support (optional toggle — slow, use with care)
- [ ] Export scan result to JSON download from UI
- [ ] Export scan result to PDF report

---

## Phase 3 — Asset Management `v0.3.0`
> Target: Organize and contextualize targets

- [ ] Asset tags / groups (e.g., "Servers", "DMZ", "Workstations")
- [ ] Asset search and filter in table view
- [ ] Bulk import assets from CSV
- [ ] Asset notes/description field
- [ ] Last scan date and status indicator on asset row
- [ ] Asset risk score rollup (based on highest CVE severity found)

---

## Phase 4 — Notifications & Alerting `v0.4.0`
> Target: Proactive alerting for new findings

- [ ] Email notification on scan completion (SMTP config in settings)
- [ ] Webhook notification (configurable URL + payload template)
- [ ] Alert on new critical/high CVE found vs. last scan
- [ ] Alert on newly opened ports detected
- [ ] Notification history in UI

---

## Phase 5 — Multi-User & Access Control `v0.5.0`
> Target: Support teams beyond single-user

- [ ] Multiple user accounts (admin and read-only roles)
- [ ] Admin can add/deactivate users from settings
- [ ] Per-user activity in audit log
- [ ] Session management: view and revoke active sessions

---

## Phase 6 — Reporting & Dashboard `v0.6.0`
> Target: Executive and operational visibility

- [ ] Dashboard home tab: scan activity summary, top vulnerable assets, recent CVEs
- [ ] Trend charts: open ports over time, CVE count over time per asset
- [ ] Scheduled report generation (PDF summary emailed on schedule)
- [ ] Print-friendly report view

---

## Backlog (Unscheduled)

- Integration with Rapid7/InsightIDR for enriched CVE context
- Azure AD / Entra ID SSO option (replace local auth)
- Docker Compose packaging for easy deployment
- REST API for external integrations (authenticated with API keys)
- IPv6 target support
- Custom nmap script (NSE) support
- Shodan API enrichment for internet-facing assets
- CVSS calculator widget in vulnerability detail view

---

## Field Validation Enhancements (Tracked Separately)

| Field | Current | Planned |
|---|---|---|
| IP address | Regex + octet range | Warn if RFC 1918 vs public; flag broadcast/loopback |
| CIDR range | Regex | Warn if subnet > /16 (large scan warning) |
| Hostname | RFC 1123 regex | DNS pre-resolution check with feedback |
| Port range | Format + value bounds | Warn on >500 ports (performance notice) |
| Cron expression | `cron-parser` parse | Human-readable preview ("Every Monday at 2:00 AM") |
| Username | Min length | Reserved names blocklist, no spaces |
| Password | Min 8 chars | Strength meter, complexity requirements configurable |
