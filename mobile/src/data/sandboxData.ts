import { DemoScenario, KbDoc, KbDocId, RemediationStep } from "../types/triage";

export const API_BASE = "https://incident-triage-backend.onrender.com";

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "redis",
    label: "Redis OOM & 504 Checkout Crash",
    color: "#ffb4ab",
    prompt:
      "CRITICAL [checkout-api-pod-9x7q] RedisCommandExecutionException: ERR_OOM_COMMAND_NOT_ALLOWED when used memory > maxmemory (504 Gateway Timeout on /api/v1/checkout, REDIS_MEM_CRITICAL)",
  },
  {
    id: "pgbouncer",
    label: "PgBouncer Connection Pool Exhausted",
    color: "#ffb95f",
    prompt:
      "FATAL [postgres-pool-primary] remaining connection slots are reserved for non-replication superuser connections in PgBouncer (504 Gateway Timeout on /checkout)",
  },
  {
    id: "auth",
    label: "Auth Service Timeout Investigation",
    color: "#89ceff",
    prompt:
      "ERROR [auth-service] ConnectionError: REDIS_CONNECTION_REFUSED_EXHAUSTED in TokenManager.get_session while reading Redis session cache",
  },
];

export const DOC_CATALOG: Record<KbDocId, KbDoc> = {
  redis: {
    file: "runbook_redis_cluster.md",
    title: "Redis Cluster High-Memory Mitigation Runbook",
    badge: "v3.4.1",
    summary:
      "Standard remediation procedures for Redis caching tiers experiencing critical OOM events under surge traffic.",
    sectionTitle: "Section 3: Mitigation Steps",
    quote:
      "When memory utilization exceeds 92% (REDIS_MEM_CRITICAL) and Redis rejects writes with ERR_OOM_COMMAND_NOT_ALLOWED, enable active defragmentation immediately before restarting checkout pods.",
    command: "redis-cli -h cache.prod.internal config set activedefrag yes",
    score: "RRF 0.96",
  },
  arch: {
    file: "architecture_database.md",
    title: "PostgreSQL & PgBouncer Connection Pooling Guide",
    badge: "v2.1.0",
    summary:
      "Architecture limits (max_client_conn: 5000, default_pool_size: 60) and SQL queries for terminating idle-in-transaction sessions.",
    sectionTitle: "Section 2: PgBouncer 504 & Slot Exhaustion",
    quote:
      "Identify long-running idle transactions via pg_stat_activity and safely call pg_terminate_backend(pid), or restart pgbouncer.service if wait queue depth exceeds 200.",
    command: "sudo systemctl restart pgbouncer.service",
    score: "RRF 0.94",
  },
  auth: {
    file: "auth_service.py",
    title: "TokenManager & Redis Session Cache Service",
    badge: "v1.8.4",
    summary:
      "JWT validation and Redis session lookup with exponential backoff (max_retries=3, cache_ttl=3600s).",
    sectionTitle: "TokenManager.get_session()",
    quote:
      "Retries failed Redis lookups with exponential backoff (0.1 * 2 ** attempt) before raising ConnectionError('REDIS_CONNECTION_REFUSED_EXHAUSTED').",
    command: "python -m pytest tests/test_graph.py",
    score: "RRF 0.91",
  },
};

export const INITIAL_STEPS = [
  "planner -> Extracted sub-queries: ['ERR_OOM_COMMAND_NOT_ALLOWED', 'REDIS_MEM_CRITICAL', '504 checkout']",
  "searcher -> Hybrid BM25 + Qdrant RRF retrieved 4 chunks (Top: runbook_redis_cluster.md)",
  "grader -> Grounding verified: 4/4 chunks passed relevance threshold (> 0.78)",
  "diagnostician -> Synthesized root cause & 3-step mitigation grounded in Section 3",
  "auditor -> 100% citation check passed; triggered Human-in-the-Loop Safety Gate",
];

export const INITIAL_SUB_QUERIES = [
  "ERR_OOM_COMMAND_NOT_ALLOWED",
  "REDIS_MEM_CRITICAL",
  "504 /api/v1/checkout",
];

export const INITIAL_CITATIONS = [
  "runbook_redis_cluster.md — Section 3: Mitigation Steps",
  "auth_service.py — TokenManager.get_session()",
];

export const INITIAL_DIAGNOSIS =
  "Root Cause: Production Redis cluster (prod-redis-01) breached maxmemory (>92% utilization), causing write rejections (ERR_OOM_COMMAND_NOT_ALLOWED) during session/cart writes and cascading into HTTP 504 timeouts on /api/v1/checkout.\n\nGrounded Evidence: Per runbook_redis_cluster.md (Section 3), memory fragmentation spikes under checkout bursts require enabling activedefrag before flushing stale volatile keys or restarting API pods.";

export function getRemediationSteps(proposedCmd: string): RemediationStep[] {
  if (proposedCmd.includes("pgbouncer")) {
    return [
      {
        title: "Inspect active/idle PostgreSQL transactions",
        cmd: "psql -c \"SELECT pid, state, wait_event FROM pg_stat_activity WHERE state='idle in transaction';\"",
      },
      {
        title: "Recycle exhausted PgBouncer connection pool",
        cmd: "sudo systemctl restart pgbouncer.service",
      },
      {
        title: "Verify /checkout 504 error rate drops below 0.1%",
        cmd: "kubectl logs -l app=checkout-api --tail=40 | grep -i 504",
      },
    ];
  }
  if (proposedCmd.includes("pytest")) {
    return [
      {
        title: "Check Redis reachability from auth-service pods",
        cmd: "kubectl exec deploy/auth-service -- redis-cli -h cache.prod.internal ping",
      },
      {
        title: "Run TokenManager & LangGraph verification suite",
        cmd: "python -m pytest tests/test_graph.py",
      },
      {
        title: "Monitor JWT session cache hit ratio",
        cmd: "redis-cli -h cache.prod.internal info stats | grep keyspace",
      },
    ];
  }
  return [
    {
      title: "Enable active memory defragmentation immediately",
      cmd: "redis-cli -h cache.prod.internal config set activedefrag yes",
    },
    {
      title: "Inspect top memory consumers & key eviction rate",
      cmd: "redis-cli -h cache.prod.internal --bigkeys",
    },
    {
      title: "Verify checkout pod readiness after memory relief",
      cmd: "kubectl rollout status deployment/checkout-api -n prod",
    },
  ];
}

export function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}
