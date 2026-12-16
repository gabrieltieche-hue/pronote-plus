# Security Policy

Pronote+ handles real Pronote credentials, so security reports are taken
seriously and reviewed first.

## Reporting a vulnerability

Please do **not** open a public issue for security problems. Use GitHub's
private vulnerability reporting on this repository (Security tab -> Report a
vulnerability), or contact the maintainer directly.

Include: affected version/commit, impact, and reproduction steps without real
credentials.

## Design notes

- Pronote passwords are encrypted at rest with AES-256-GCM.
- Sessions use signed JWTs; the API applies Helmet, CORS restrictions and
  rate limiting.
- No analytics, no ads, no Pronote+ account to create.

## Supported versions

Only the latest release on `main` is supported.
