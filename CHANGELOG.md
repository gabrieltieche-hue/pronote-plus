# Changelog

All notable changes to Pronote+ are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com).

## [Unreleased]
### Added
- MIT license, contributing guide, security policy and issue templates.

## [0.3.0] - 2026
### Added
- Real Pronote sign-in (student / parent / teacher) via Pawnote.
- Grades, averages, coefficients, period selector, class comparison.
- "What grade do I need on the next test?" simulator.
- Weekly timetable grid with course details.
- Upcoming homework list with search and subject filters.
- School life: absences, lateness, sanctions, observations.
- Messaging (read and send), settings, accessible toasts/modals/tabs.
- Dark / light / auto themes.
### Security
- AES-256-GCM encryption of Pronote credentials, signed JWT sessions,
  Helmet, CORS restrictions and rate limiting.
