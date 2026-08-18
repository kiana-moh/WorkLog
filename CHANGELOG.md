# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-08-18

Initial release.

### Added

- Task-based time tracking (start/finish work against a task, not just clock in/out).
- GitHub issue integration: log time against real issues, with a read-only sync
  into a local cache.
- Per-employee payroll: pay computed from clocked time in integer cents, with a
  configurable daily overtime threshold and admin overtime approval.
- Admin dashboards: spend per day, spend per issue, and hours per employee over a
  configurable pay period.
- Weekly calendar and daily views with click-to-edit clock-in/out and task times.
- Append-only audit trail on every time edit.
- Microsoft Entra ID (Azure AD) single sign-on with role-based access.
- Self-hostable via Docker Compose (app, PostgreSQL, Nginx/TLS, cron, backups),
  with no cloud dependency.
