# Architecture Guide: PostgreSQL Database Connection Pooling

## 1. Connection Pool Architecture
The production core API connects to PostgreSQL through an intermediate PgBouncer pooler operating in transaction mode.

### Configuration Limits
* `max_client_conn`: 5000 (Maximum simultaneous frontend client connections)
* `default_pool_size`: 60 (Server connections allocated per database user)
* `reserve_pool_size`: 15 (Emergency reserve connections for burst queries)
* `query_timeout`: 15000ms (15 seconds before terminating long-running queries)

## 2. Common Failures and Resolution

### Error: `FATAL: remaining connection slots are reserved for non-replication superuser connections`
* **Root Cause:** Application backend leaked open sessions without closing connections during uncaught exceptions.
* **Resolution Query:**
  ```sql
  -- Identify long-running idle transactions
  SELECT pid, now() - pg_stat_activity.query_start AS duration, query, state
  FROM pg_stat_activity
  WHERE state = 'idle in transaction' AND (now() - pg_stat_activity.query_start) > interval '2 minutes';

  -- Terminate culprit backend session safely
  SELECT pg_terminate_backend(pid) FROM pg_stat_activity 
  WHERE state = 'idle in transaction' AND query LIKE '%SELECT * FROM orders%';
  ```

### Error: `504 Gateway Timeout` from PgBouncer
* If PgBouncer queue depth exceeds 200, restart pooler daemon:
  ```bash
  sudo systemctl restart pgbouncer.service
  ```
