---
name: cloudflare-worker-d1
description: Implement or check Workers and D1 requests, bindings and local schema changes.
---

# Cloudflare worker d1

Read the Worker configuration, migration history and package scripts. Separate dev and production bindings. Use a disposable local database and explicit local mode. Apply the migration to both empty and populated fixtures, then rerun and verify constraints and recovery.

Create clients per request. In a concurrency test cancel one request and prove the other completes. Cover authorization failures and missing bindings without logging customer data. Record the required deployment order. Remote operations require separate approval.
