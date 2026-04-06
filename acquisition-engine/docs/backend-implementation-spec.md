# Acquisition Engine Backend Implementation Spec

## Goal

Turn the current browser-only acquisition app into a real automation system that:

1. runs saved searches on schedule
2. enriches new leads in the background
3. generates prep packages server-side
4. syncs approved leads into the CRM

Keep this app as the acquisition layer.
Keep the CRM as the system of record for pipeline, conversations, proposals, and follow-up.

## Recommended Stack

- API: `Node.js + TypeScript + Fastify`
- Database: `Postgres`
- Queue: `BullMQ + Redis`
- AI: `Anthropic API` server-side
- ORM / SQL layer: `Drizzle ORM` or `Kysely`
- Auth: simple admin session / API token initially

## High-Level Architecture

```mermaid
flowchart LR
  UI["Acquisition App (React/Vite)"]
  API["Backend API"]
  DB["Postgres"]
  Q["Redis / BullMQ"]
  SW["Search Worker"]
  EW["Enrichment Worker"]
  PW["Prep Worker"]
  CRM["Clarity CRM API"]
  AI["Anthropic API"]

  UI --> API
  API --> DB
  API --> Q
  Q --> SW
  Q --> EW
  Q --> PW
  SW --> DB
  EW --> DB
  PW --> DB
  PW --> AI
  API --> CRM
```

## System Boundaries

### Acquisition App owns

- saved searches
- lead discovery
- dedupe review
- enrichment review
- prep generation review
- CRM handoff approval

### CRM owns

- contact records
- opportunity records
- sales execution
- conversation history
- follow-up automation
- proposals and reporting

## User Flows

### Flow 1: Manual Search

1. user enters industry/location/count
2. frontend calls `POST /api/search-jobs/run-once`
3. backend runs search
4. backend normalizes + dedupes
5. backend inserts leads
6. enrichment jobs are queued
7. prep jobs are queued after enrichment
8. frontend refreshes lead queue

### Flow 2: Scheduled Search

1. user creates a saved search
2. scheduler picks up due searches
3. search worker runs query
4. results are normalized
5. duplicates are skipped or updated
6. new leads are inserted
7. enrichment + prep jobs run
8. leads show up as `Ready`

### Flow 3: CRM Handoff

1. user reviews lead in AI Prep Station
2. user clicks `Sync to CRM`
3. backend creates/updates CRM contact
4. backend optionally creates opportunity
5. sync event is stored
6. acquisition app marks lead `synced`

## Build Order

1. Postgres schema
2. Fastify backend scaffold
3. Leads API
4. Search jobs API
5. CRM sync endpoint
6. Server-side Anthropic prep endpoint
7. Queue + workers
8. Frontend API integration

