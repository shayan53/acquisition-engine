# Suggested Backend Folder Structure

```text
backend/
  src/
    app.ts
    server.ts
    config/
      env.ts
    db/
      client.ts
      schema/
        search-jobs.ts
        leads.ts
        lead-prep.ts
        lead-activity.ts
        crm-sync-events.ts
    routes/
      health.ts
      search-jobs.ts
      leads.ts
      search-runs.ts
    services/
      anthropic.ts
      search-discovery.ts
      lead-enrichment.ts
      crm-sync.ts
      dedupe.ts
    workers/
      queue.ts
      search-worker.ts
      enrichment-worker.ts
      prep-worker.ts
      crm-sync-worker.ts
    lib/
      logger.ts
      ids.ts
      dates.ts
```

## Frontend Integration Plan

Replace these browser-only concerns next:

- `localStorage` leads -> API-backed leads
- `localStorage` saved searches -> API-backed search jobs
- direct Anthropic browser call -> backend `generate-prep`
- manual `Mark Synced to CRM` placeholder -> real `/api/leads/:id/sync-crm`

