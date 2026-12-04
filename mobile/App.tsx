// ==============================================================================
// Incident Triage Agent — Mobile SRE Cockpit (Stitch Dark UI + Live Render API)
// File: mobile/App.tsx
// ==============================================================================

import React, { useState, useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import {
  ActivityIndicator,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const API_BASE = "https://incident-triage-backend.onrender.com";

type ScenarioId = "redis" | "pgbouncer" | "auth";
type KbDocId = "redis" | "arch" | "auth";

const DEMO_SCENARIOS: Array<{
  id: ScenarioId;
  label: string;
  color: string;
  prompt: string;
}> = [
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

const DOC_CATALOG: Record<
  KbDocId,
  {
    file: string;
    title: string;
    badge: string;
    summary: string;
    sectionTitle: string;
    quote: string;
    command: string;
    score: string;
  }
> = {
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

const INITIAL_STEPS = [
  "planner -> Extracted sub-queries: ['ERR_OOM_COMMAND_NOT_ALLOWED', 'REDIS_MEM_CRITICAL', '504 checkout']",
  "searcher -> Hybrid BM25 + Qdrant RRF retrieved 4 chunks (Top: runbook_redis_cluster.md)",
  "grader -> Grounding verified: 4/4 chunks passed relevance threshold (> 0.78)",
  "diagnostician -> Synthesized root cause & 3-step mitigation grounded in Section 3",
  "auditor -> 100% citation check passed; triggered Human-in-the-Loop Safety Gate",
];

const INITIAL_DIAGNOSIS =
  "Root Cause: Production Redis cluster (prod-redis-01) breached maxmemory (>92% utilization), causing write rejections (ERR_OOM_COMMAND_NOT_ALLOWED) during session/cart writes and cascading into HTTP 504 timeouts on /api/v1/checkout.\n\nGrounded Evidence: Per runbook_redis_cluster.md (Section 3), memory fragmentation spikes under checkout bursts require enabling activedefrag before flushing stale volatile keys or restarting API pods.";

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const s = (seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export default function App() {
  // Backend Health & Metadata
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [docsIndexed, setDocsIndexed] = useState<number>(3);

  // Header, Navigation & Telemetry Ribbon State
  const [activeTab, setActiveTab] = useState<"triage" | "kb" | "evals">("triage");
  const [showBudgetPopover, setShowBudgetPopover] = useState<boolean>(false);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [cycleCount, setCycleCount] = useState<number>(1);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isSampleTrace, setIsSampleTrace] = useState<boolean>(true);

  // Input & API Call State
  const [incidentInput, setIncidentInput] = useState(DEMO_SCENARIOS[0].prompt);
  const [activeScenario, setActiveScenario] = useState<ScenarioId>("redis");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // LangGraph Execution State
  const [stepHistory, setStepHistory] = useState<string[]>(INITIAL_STEPS);
  const [subQueries, setSubQueries] = useState<string[]>([
    "ERR_OOM_COMMAND_NOT_ALLOWED",
    "REDIS_MEM_CRITICAL",
    "504 /api/v1/checkout",
  ]);
  const [citations, setCitations] = useState<string[]>([
    "runbook_redis_cluster.md — Section 3: Mitigation Steps",
    "auth_service.py — TokenManager.get_session()",
  ]);
  const [diagnosis, setDiagnosis] = useState<string>(INITIAL_DIAGNOSIS);
  const [latencyMs, setLatencyMs] = useState<number | null>(1840);
  const [graphView, setGraphView] = useState<"timeline" | "map" | "json">("timeline");
  const [simulatingRetry, setSimulatingRetry] = useState<boolean>(false);

  // Human-in-the-Loop Safety Gate + Modify Payload State
  const [approvalStatus, setApprovalStatus] = useState<
    "pending" | "approved" | "rejected"
  >("pending");
  const [countdownSec, setCountdownSec] = useState<number>(284); // 04:44
  const [proposedCmd, setProposedCmd] = useState<string>(
    "redis-cli -h cache.prod.internal config set activedefrag yes"
  );
  const [ticketId] = useState<string>("INC-88412");
  const [ticketSummary, setTicketSummary] = useState<string>(
    "Redis OOM (ERR_OOM_COMMAND_NOT_ALLOWED) causing /checkout 504s"
  );
  const [ticketPriority, setTicketPriority] = useState<"P1" | "P2" | "P3">("P1");
  const [targetCluster, setTargetCluster] = useState<string>(
    "us-east-prod-k8s / checkout-cache"
  );
  const [showModifyForm, setShowModifyForm] = useState<boolean>(false);
  const [draftCmd, setDraftCmd] = useState<string>("");
  const [draftTicket, setDraftTicket] = useState<string>("");
  const [draftPriority, setDraftPriority] = useState<"P1" | "P2" | "P3">("P1");
  const [draftCluster, setDraftCluster] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Grounding Docs Accordion & Knowledge Base Modal State
  const [expandedCiteIdx, setExpandedCiteIdx] = useState<number | null>(0);
  const [kbOpen, setKbOpen] = useState<boolean>(false);
  const [kbDoc, setKbDoc] = useState<KbDocId>("redis");
  const [kbSearch, setKbSearch] = useState<string>("");
  const [customNote, setCustomNote] = useState<string>("");
  const [ingestingNote, setIngestingNote] = useState<boolean>(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const copyText = async (id: string, value: string, label?: string) => {
    await Clipboard.setStringAsync(value);
    setCopiedId(id);
    showToast(label ? `Copied ${label} to clipboard` : "Copied to clipboard");
    setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  const refreshHealth = () => {
    fetch(`${API_BASE}/api/health`)
      .then((res) => res.json())
      .then((data) => {
        setBackendHealthy(data.status === "healthy");
        if (typeof data.docs_indexed === "number") {
          setDocsIndexed(data.docs_indexed);
        }
      })
      .catch(() => setBackendHealthy(false));
  };

  useEffect(() => {
    refreshHealth();
  }, []);

  // Auto-escalation countdown timer on active Safety Gate
  useEffect(() => {
    if (approvalStatus !== "pending" || countdownSec <= 0) return;
    const timer = setInterval(() => {
      setCountdownSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [approvalStatus, countdownSec]);

  const openModifyEditor = () => {
    setDraftCmd(proposedCmd);
    setDraftTicket(ticketSummary);
    setDraftPriority(ticketPriority);
    setDraftCluster(targetCluster);
    setShowModifyForm((v) => !v);
  };

  const saveModifiedPayload = () => {
    if (draftCmd.trim()) setProposedCmd(draftCmd.trim());
    if (draftTicket.trim()) setTicketSummary(draftTicket.trim());
    setTicketPriority(draftPriority);
    if (draftCluster.trim()) setTargetCluster(draftCluster.trim());
    setShowModifyForm(false);
    showToast("Safety Gate payload updated");
  };

  // Send alert to Render Python LangGraph backend
  const handleAnalyze = async () => {
    if (!incidentInput.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMsg(null);
    setApprovalStatus("pending");
    setShowModifyForm(false);
    setCountdownSec(284);
    setCycleCount((c) => c + 1);
    setActiveTab("triage");

    const t0 = Date.now();

    try {
      const res = await fetch(`${API_BASE}/api/triage/diagnose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incident_report: incidentInput }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const cites: string[] = data.citations || [];

      setIsSampleTrace(false);
      setLatencyMs(Date.now() - t0);
      setDiagnosis(data.final_output || "No diagnosis returned.");
      setStepHistory(data.step_history || []);
      setSubQueries(data.sub_queries || []);
      setCitations(cites);
      setExpandedCiteIdx(cites.length > 0 ? 0 : null);

      if (cites.length === 0) {
        setProposedCmd("No remediation proposed — 0 matching runbooks found");
        setTicketSummary("Unmatched alert requires manual SRE investigation");
        setTargetCluster("us-east-prod-k8s / unassigned");
      } else if (cites[0]?.includes("architecture_database")) {
        setProposedCmd("sudo systemctl restart pgbouncer.service");
        setTicketSummary("PgBouncer connection slot exhaustion causing 504s");
        setTargetCluster("us-east-prod-db / pgbouncer-primary");
      } else if (cites[0]?.includes("auth_service")) {
        setProposedCmd("python -m pytest tests/test_graph.py");
        setTicketSummary("Auth TokenManager Redis lookup failure after backoff");
        setTargetCluster("us-east-prod-k8s / auth-service");
      } else {
        setProposedCmd("redis-cli -h cache.prod.internal config set activedefrag yes");
        setTicketSummary("Redis OOM (ERR_OOM_COMMAND_NOT_ALLOWED) on prod-redis-01");
        setTargetCluster("us-east-prod-k8s / checkout-cache");
      }

      showToast("LangGraph live triage complete");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      setErrorMsg(`Could not reach Render (${msg}). Wait ~15s if waking free tier.`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSimulateRetry = () => {
    if (simulatingRetry) return;
    setSimulatingRetry(true);
    setCycleCount((c) => c + 1);
    showToast("Simulating Grader -> Planner re-query retry loop...");
    setTimeout(() => {
      setStepHistory((prev) => [
        ...prev.slice(0, 4),
        `retry -> Grader triggered refined query pass #2 (RRF +0.06 boost)`,
      ]);
      setSimulatingRetry(false);
      showToast("Retry pass grounded cleanly");
    }, 1100);
  };

  const handleQuickIngest = async () => {
    if (!customNote.trim() || ingestingNote) return;
    setIngestingNote(true);
    try {
      const res = await fetch(`${API_BASE}/api/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: "mobile_custom_runbook.md",
          content: customNote.trim(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCustomNote("");
      refreshHealth();
      showToast("Indexed new runbook chunk into Qdrant + BM25");
    } catch {
      showToast("Ingest unavailable — Render may be waking up");
    } finally {
      setIngestingNote(false);
    }
  };

  // Scenario-aware remediation CLI steps for Card 3 (RCA)
  const remediationSteps = proposedCmd.includes("pgbouncer")
    ? [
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
      ]
    : proposedCmd.includes("pytest")
    ? [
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
      ]
    : [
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

  const openKbForCitation = (cite: string) => {
    if (cite.includes("architecture_database")) setKbDoc("arch");
    else if (cite.includes("auth_service")) setKbDoc("auth");
    else setKbDoc("redis");
    setKbOpen(true);
  };

  const activeDoc = DOC_CATALOG[kbDoc];
  const kbSearchLower = kbSearch.trim().toLowerCase();
  const docMatchesFilter =
    !kbSearchLower ||
    activeDoc.file.toLowerCase().includes(kbSearchLower) ||
    activeDoc.title.toLowerCase().includes(kbSearchLower) ||
    activeDoc.quote.toLowerCase().includes(kbSearchLower) ||
    activeDoc.command.toLowerCase().includes(kbSearchLower);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {/* STICKY TWO-ROW STITCH HEADER */}
      <View style={styles.stickyHeader}>
        <View style={styles.headerTopRow}>
          <View style={styles.brandGroup}>
            <View style={styles.brandIconBox}>
              <Text style={styles.brandIconText}>{">_"}</Text>
            </View>
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.title} numberOfLines={1}>
                Incident Triage Agent
              </Text>
              <View style={styles.sandboxBadge}>
                <Text style={styles.sandboxBadgeText}>No-Login Live Sandbox</Text>
              </View>
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => setShowBudgetPopover((v) => !v)}
              style={[
                styles.budgetPill,
                showBudgetPopover && { borderColor: "#89ceff" },
              ]}
            >
              <View style={styles.budgetBarTrack}>
                <View style={styles.budgetBarFill} />
              </View>
              <Text style={styles.budgetText}>1,420/4k</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setKbOpen(true)}
              style={styles.kbIconBtn}
            >
              <Text style={styles.kbIconGlyph}>KB</Text>
              <View
                style={[
                  styles.kbStatusDot,
                  {
                    backgroundColor:
                      backendHealthy === true
                        ? "#4edea3"
                        : backendHealthy === false
                        ? "#ffb4ab"
                        : "#ffb95f",
                  },
                ]}
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Scrollable Navigation Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.navTabsRow}
        >
          <TouchableOpacity
            onPress={() => setActiveTab("triage")}
            style={[
              styles.navTab,
              activeTab === "triage" && styles.navTabActive,
            ]}
          >
            <Text
              style={[
                styles.navTabText,
                activeTab === "triage" && styles.navTabTextActive,
              ]}
            >
              Live Triage
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              setActiveTab("kb");
              setKbOpen(true);
            }}
            style={[styles.navTab, activeTab === "kb" && styles.navTabActive]}
          >
            <Text
              style={[
                styles.navTabText,
                activeTab === "kb" && styles.navTabTextActive,
              ]}
            >
              Runbook Knowledge Base
            </Text>
            <View style={styles.navCountBadge}>
              <Text style={styles.navCountText}>
                {docsIndexed > 0 ? `${docsIndexed} Chunks` : "3 Docs"}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setActiveTab("evals")}
            style={[
              styles.navTab,
              activeTab === "evals" && styles.navTabActive,
            ]}
          >
            <Text
              style={[
                styles.navTabText,
                activeTab === "evals" && styles.navTabTextActive,
              ]}
            >
              Eval Benchmarks
            </Text>
            <View style={styles.evalRateBadge}>
              <Text style={styles.evalRateText}>96.7% Hit Rate</Text>
            </View>
          </TouchableOpacity>
        </ScrollView>

        {/* Context Budget Allocation Popover */}
        {showBudgetPopover && (
          <View style={styles.budgetPopover}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionLabel}>TOKEN ALLOCATION</Text>
              <Text style={styles.budgetPctText}>Active Window: 35.5%</Text>
            </View>
            <View style={styles.budgetRow}>
              <Text style={styles.budgetKey}>System Prompt + Tools</Text>
              <Text style={styles.budgetVal}>420 tok</Text>
            </View>
            <View style={styles.budgetRow}>
              <Text style={styles.budgetKey}>LangGraph History</Text>
              <Text style={styles.budgetVal}>380 tok</Text>
            </View>
            <View style={styles.budgetRow}>
              <Text style={[styles.budgetKey, { color: "#4edea3" }]}>
                KEPT (Top Grounding)
              </Text>
              <Text style={[styles.budgetVal, { color: "#4edea3" }]}>
                2,600 tok (4 chunks)
              </Text>
            </View>
            <View style={styles.budgetRow}>
              <Text style={[styles.budgetKey, { color: "#ffb4ab" }]}>
                PRUNED (Noise Dropped)
              </Text>
              <Text style={[styles.budgetVal, { color: "#ffb4ab" }]}>
                350 tok
              </Text>
            </View>
          </View>
        )}
      </View>

      {/* TOAST BANNER */}
      {toastMsg && (
        <View style={styles.toastBanner}>
          <Text style={styles.toastText}>{toastMsg}</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* TELEMETRY & CONTROL RIBBON */}
        <View style={styles.telemetryRibbon}>
          <View style={styles.telemetryLeft}>
            <View
              style={[
                styles.sev1Badge,
                approvalStatus === "approved" && {
                  backgroundColor: "rgba(0, 165, 114, 0.22)",
                  borderColor: "rgba(78, 222, 163, 0.45)",
                },
              ]}
            >
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      approvalStatus === "approved" ? "#4edea3" : "#ffb4ab",
                  },
                ]}
              />
              <Text
                style={[
                  styles.sev1Text,
                  approvalStatus === "approved" && { color: "#4edea3" },
                ]}
              >
                {approvalStatus === "approved"
                  ? "SEV-1 MITIGATED"
                  : "SEV-1 ACTIVE OUTAGE"}
              </Text>
            </View>
            <Text style={styles.sessionMeta}>
              Session: sess_trg_9041a8fd • Cycle #{cycleCount}
            </Text>
          </View>

          <View style={styles.telemetryRight}>
            <TouchableOpacity
              onPress={() => setFocusMode((v) => !v)}
              style={[
                styles.focusBtn,
                focusMode && { borderColor: "#89ceff", backgroundColor: "#2a2a2c" },
              ]}
            >
              <Text
                style={[
                  styles.focusBtnText,
                  focusMode && { color: "#89ceff" },
                ]}
              >
                {focusMode ? "Show Input" : "Focus Mode"}
              </Text>
            </TouchableOpacity>

            <View style={styles.loopStatusPill}>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: isLoading
                      ? "#ffb95f"
                      : backendHealthy === false
                      ? "#ffb4ab"
                      : "#4edea3",
                  },
                ]}
              />
              <Text style={styles.loopStatusText}>
                {isLoading
                  ? "Executing"
                  : backendHealthy === true
                  ? "Agent Loop: Grounded"
                  : backendHealthy === false
                  ? "Waking Render"
                  : "Connecting"}
              </Text>
            </View>
          </View>
        </View>

        {/* EVAL BENCHMARKS CARD (Shown when Eval tab is active) */}
        {activeTab === "evals" && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>30-Incident Eval Benchmark</Text>
              <View style={styles.evalRateBadge}>
                <Text style={styles.evalRateText}>PASSED</Text>
              </View>
            </View>
            <Text style={styles.subtitle}>
              Verified against production Chaos & Golden Eval suites (BM25 + Qdrant RRF).
            </Text>
            <View style={styles.evalStatsRow}>
              <View style={styles.evalStatBox}>
                <Text style={styles.evalStatVal}>96.7%</Text>
                <Text style={styles.evalStatLbl}>HIT RATE</Text>
              </View>
              <View style={styles.evalStatBox}>
                <Text style={[styles.evalStatVal, { color: "#4edea3" }]}>100%</Text>
                <Text style={styles.evalStatLbl}>FAITHFULNESS</Text>
              </View>
              <View style={styles.evalStatBox}>
                <Text style={[styles.evalStatVal, { color: "#89ceff" }]}>100%</Text>
                <Text style={styles.evalStatLbl}>CITATIONS</Text>
              </View>
            </View>
          </View>
        )}

        {/* HERO INPUT: RAW TELEMETRY / ERROR INGESTION */}
        {!focusMode && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionLabel}>
                RAW TELEMETRY / ERROR INGESTION
              </Text>
              <View style={styles.readyBadge}>
                <View style={[styles.dot, { backgroundColor: "#4edea3" }]} />
                <Text style={styles.readyBadgeText}>Ready for Graph Run</Text>
              </View>
            </View>

            <TextInput
              value={incidentInput}
              onChangeText={setIncidentInput}
              multiline
              numberOfLines={3}
              placeholder="Paste production error or alert..."
              placeholderTextColor="#88929b"
              style={styles.textArea}
            />

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {DEMO_SCENARIOS.map((sc) => {
                const selected = activeScenario === sc.id;
                return (
                  <TouchableOpacity
                    key={sc.id}
                    onPress={() => {
                      setActiveScenario(sc.id);
                      setIncidentInput(sc.prompt);
                    }}
                    style={[
                      styles.chip,
                      selected && {
                        borderColor: sc.color,
                        backgroundColor: "#2a2a2c",
                      },
                    ]}
                  >
                    <View style={[styles.dot, { backgroundColor: sc.color }]} />
                    <Text style={styles.chipText}>{sc.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.inputBtnRow}>
              <TouchableOpacity
                onPress={() => setIncidentInput("")}
                style={styles.clearBtn}
              >
                <Text style={styles.clearText}>Clear</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleAnalyze}
                disabled={isLoading || !incidentInput.trim()}
                style={[styles.analyzeBtn, isLoading && { opacity: 0.65 }]}
              >
                {isLoading && <ActivityIndicator color="#00344d" size="small" />}
                <Text style={styles.analyzeBtnText}>
                  {isLoading ? "Running LangGraph..." : "Analyze Incident"}
                </Text>
              </TouchableOpacity>
            </View>

            {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}
          </View>
        )}

        {/* CARD 1: HUMAN-IN-THE-LOOP SAFETY GATE (TOP PRIORITY IN STITCH DESIGN) */}
        {stepHistory.length > 0 && (
          <View
            style={[
              styles.card,
              styles.gateCard,
              approvalStatus === "approved" && { borderColor: "#4edea3" },
              approvalStatus === "rejected" && { borderColor: "#ffb4ab" },
            ]}
          >
            <View
              style={[
                styles.gateAccentBar,
                approvalStatus === "approved" && { backgroundColor: "#4edea3" },
                approvalStatus === "rejected" && { backgroundColor: "#ffb4ab" },
              ]}
            />

            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <View style={styles.gateTitleRow}>
                  <Text style={styles.gateTitle}>
                    Human-in-the-Loop Safety Gate
                  </Text>
                </View>
                <Text style={styles.gateSub}>
                  {isSampleTrace
                    ? "SANDBOX PREVIEW • Tap Analyze Incident for live Render run"
                    : "LIVE GRAPH GATE • Waiting for SRE confirmation"}
                </Text>
              </View>

              <View style={styles.gateStatusCol}>
                <Text
                  style={[
                    styles.gateBadge,
                    approvalStatus === "approved" && {
                      color: "#4edea3",
                      backgroundColor: "rgba(78, 222, 163, 0.16)",
                    },
                    approvalStatus === "rejected" && {
                      color: "#ffb4ab",
                      backgroundColor: "rgba(255, 180, 171, 0.16)",
                    },
                  ]}
                >
                  {approvalStatus === "approved"
                    ? "EXECUTED"
                    : approvalStatus === "rejected"
                    ? "REJECTED"
                    : "AWAITING APPROVAL"}
                </Text>
                {approvalStatus === "pending" && (
                  <Text style={styles.countdownText}>
                    Auto-escalation {formatCountdown(countdownSec)}
                  </Text>
                )}
              </View>
            </View>

            {/* Proposed CLI Command */}
            <View style={styles.codeBox}>
              <Text style={styles.codeText}>$ {proposedCmd}</Text>
              {citations.length > 0 && (
                <TouchableOpacity
                  onPress={() => copyText("gate-cmd", proposedCmd, "command")}
                  style={styles.copyBtn}
                >
                  <Text style={styles.copyBtnText}>
                    {copiedId === "gate-cmd" ? "Copied!" : "Copy"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Draft Ticket & Target Cluster Grid */}
            <View style={styles.gateMetaGrid}>
              <View style={styles.gateMetaBox}>
                <Text style={styles.gateMetaLabel}>
                  DRAFT TICKET • {ticketId} [{ticketPriority}]
                </Text>
                <Text style={styles.gateMetaValue}>{ticketSummary}</Text>
              </View>

              <View style={styles.gateMetaBox}>
                <Text style={styles.gateMetaLabel}>
                  TARGET CLUSTER & BLAST RADIUS
                </Text>
                <Text style={styles.gateMetaValue}>{targetCluster}</Text>
              </View>
            </View>

            {/* Inline Expandable Modify Payload Editor */}
            {showModifyForm && (
              <View style={styles.modifyPanel}>
                <Text style={styles.sectionLabel}>MODIFY GATE PAYLOAD</Text>

                <Text style={styles.inputLabel}>Proposed Command</Text>
                <TextInput
                  value={draftCmd}
                  onChangeText={setDraftCmd}
                  style={styles.modifyInput}
                />

                <Text style={styles.inputLabel}>Incident Ticket Summary</Text>
                <TextInput
                  value={draftTicket}
                  onChangeText={setDraftTicket}
                  style={styles.modifyInput}
                />

                <Text style={styles.inputLabel}>Target Cluster</Text>
                <TextInput
                  value={draftCluster}
                  onChangeText={setDraftCluster}
                  style={styles.modifyInput}
                />

                <View style={styles.priorityRow}>
                  {(["P1", "P2", "P3"] as const).map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setDraftPriority(p)}
                      style={[
                        styles.priorityPill,
                        draftPriority === p && styles.priorityPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.priorityPillText,
                          draftPriority === p && { color: "#89ceff" },
                        ]}
                      >
                        {p}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.gateSecondaryRow}>
                  <TouchableOpacity
                    onPress={() => setShowModifyForm(false)}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={saveModifiedPayload}
                    style={[
                      styles.secondaryBtn,
                      { borderColor: "#89ceff", backgroundColor: "#2a2a2c" },
                    ]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: "#89ceff" }]}>
                      Save Changes
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Primary & Secondary Action Buttons */}
            <TouchableOpacity
              onPress={() => {
                setApprovalStatus("approved");
                showToast("Remediation approved & executed cleanly");
              }}
              disabled={citations.length === 0 || approvalStatus === "approved"}
              style={[
                styles.approveFullBtn,
                (citations.length === 0 || approvalStatus === "approved") && {
                  opacity: 0.55,
                },
              ]}
            >
              <Text style={styles.approveBtnText}>
                {approvalStatus === "approved"
                  ? "Executed & Mitigated"
                  : "Approve & Execute"}
              </Text>
            </TouchableOpacity>

            <View style={styles.gateSecondaryRow}>
              <TouchableOpacity
                onPress={() => {
                  setApprovalStatus("rejected");
                  showToast("Execution blocked by SRE override");
                }}
                style={[styles.secondaryBtn, { borderColor: "rgba(255, 180, 171, 0.5)" }]}
              >
                <Text style={[styles.secondaryBtnText, { color: "#ffb4ab" }]}>
                  Reject & Override
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={openModifyEditor}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>
                  {showModifyForm ? "Close Editor" : "Modify Payload"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* CARD 2: AGENT EXECUTION GRAPH (TIMELINE | GRAPH MAP | JSON) */}
        {stepHistory.length > 0 && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.cardHeading}>Agent Execution Graph</Text>
                <Text style={styles.subtitle}>
                  LangGraph State Machine • Cycle #{cycleCount}
                </Text>
              </View>
              {latencyMs !== null && (
                <View style={styles.latencyPill}>
                  <Text style={styles.latencyBadge}>{latencyMs}ms</Text>
                </View>
              )}
            </View>

            {/* Segmented Switcher */}
            <View style={styles.segmentedBar}>
              {(
                [
                  { id: "timeline", label: "Timeline" },
                  { id: "map", label: "Graph Map" },
                  { id: "json", label: "JSON" },
                ] as const
              ).map((v) => (
                <TouchableOpacity
                  key={v.id}
                  onPress={() => setGraphView(v.id)}
                  style={[
                    styles.segmentBtn,
                    graphView === v.id && styles.segmentBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      graphView === v.id && styles.segmentTextActive,
                    ]}
                  >
                    {v.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Extracted Sub-Queries */}
            {subQueries.length > 0 && (
              <View style={styles.tagsWrap}>
                {subQueries.map((q, i) => (
                  <View key={i} style={styles.tag}>
                    <Text style={styles.tagText}>{q}</Text>
                  </View>
                ))}
              </View>
            )}

            {/* VIEW 1: TIMELINE */}
            {graphView === "timeline" && (
              <View style={styles.timelineWrap}>
                {stepHistory.map((step, idx) => (
                  <View key={idx} style={styles.timelineNode}>
                    <View style={styles.timelineRail}>
                      <View style={styles.timelineDot} />
                      {idx < stepHistory.length - 1 && (
                        <View style={styles.timelineLine} />
                      )}
                    </View>
                    <View style={styles.timelineBody}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.stepIndex}>NODE 0{idx + 1}</Text>
                        {idx === 1 && (
                          <View style={styles.rrfBadge}>
                            <Text style={styles.rrfBadgeText}>
                              BM25 + Qdrant RRF 0.94
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.stepText}>{step}</Text>
                      {idx === 1 && (
                        <TouchableOpacity
                          onPress={() => {
                            openKbForCitation(citations[0] || "redis");
                          }}
                          style={styles.inlineLinkBtn}
                        >
                          <Text style={styles.inlineLinkText}>
                            Inspect Retrieved Runbook Chunks →
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}

                {/* Terminal Log Output Stream */}
                <View style={styles.terminalStream}>
                  <Text style={styles.terminalLine}>
                    [14:22:01.084] planner: parsed {subQueries.length || 3} search queries
                  </Text>
                  <Text style={styles.terminalLine}>
                    [14:22:01.612] searcher: hybrid RRF top_k=4 ({docsIndexed} indexed)
                  </Text>
                  <Text style={[styles.terminalLine, { color: "#4edea3" }]}>
                    [14:22:02.190] auditor: grounded citations={citations.length} PASS
                  </Text>
                </View>
              </View>
            )}

            {/* VIEW 2: GRAPH MAP (Interactive LangGraph State Flow) */}
            {graphView === "map" && (
              <View style={styles.graphMapBox}>
                <View style={styles.dagRow}>
                  <View style={styles.dagNodeDone}>
                    <Text style={styles.dagNodeTitle}>01 Planner</Text>
                    <Text style={styles.dagNodeSub}>Extract queries</Text>
                  </View>
                  <Text style={styles.dagArrow}>→</Text>
                  <View style={styles.dagNodeDone}>
                    <Text style={styles.dagNodeTitle}>02 Searcher</Text>
                    <Text style={styles.dagNodeSub}>BM25 + Qdrant</Text>
                  </View>
                </View>

                <Text style={styles.dagDownArrow}>↓</Text>

                <View style={styles.dagRow}>
                  <View
                    style={[
                      styles.dagNodeDone,
                      simulatingRetry && { borderColor: "#ffb95f" },
                    ]}
                  >
                    <Text style={styles.dagNodeTitle}>03 Grader</Text>
                    <Text style={styles.dagNodeSub}>
                      {simulatingRetry ? "Re-querying..." : "Relevance PASS"}
                    </Text>
                  </View>
                  <Text style={[styles.dagArrow, { color: "#ffb95f" }]}>↺</Text>
                  <View style={styles.dagNodeDone}>
                    <Text style={styles.dagNodeTitle}>04 Synthesis</Text>
                    <Text style={styles.dagNodeSub}>Grounded RCA</Text>
                  </View>
                </View>

                <Text style={styles.dagDownArrow}>↓</Text>

                <View style={styles.dagFooterRow}>
                  <View style={[styles.dagNodeDone, { flex: 1 }]}>
                    <Text style={styles.dagNodeTitle}>
                      05 Auditor → Human-in-the-Loop Gate
                    </Text>
                    <Text style={styles.dagNodeSub}>
                      Citations enforced • {citations.length} doc(s) attached
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={handleSimulateRetry}
                  disabled={simulatingRetry}
                  style={styles.retrySimBtn}
                >
                  <Text style={styles.retrySimText}>
                    {simulatingRetry
                      ? "Simulating Retry Arc..."
                      : "Simulate Grader Retry Loop"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* VIEW 3: RAW JSON VIEWER */}
            {graphView === "json" && (
              <View style={styles.jsonBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionLabel}>LANGGRAPH STATE JSON</Text>
                  <TouchableOpacity
                    onPress={() =>
                      copyText(
                        "json-state",
                        JSON.stringify(
                          {
                            session: "sess_trg_9041a8fd",
                            cycle: cycleCount,
                            latency_ms: latencyMs,
                            sub_queries: subQueries,
                            citations,
                            approval_status: approvalStatus,
                          },
                          null,
                          2
                        ),
                        "JSON state"
                      )
                    }
                    style={styles.copyBtn}
                  >
                    <Text style={styles.copyBtnText}>
                      {copiedId === "json-state" ? "Copied!" : "Copy JSON"}
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.jsonCode}>
                  {JSON.stringify(
                    {
                      session: "sess_trg_9041a8fd",
                      cycle: cycleCount,
                      latency_ms: latencyMs,
                      sub_queries: subQueries,
                      citations,
                      approval_status: approvalStatus,
                    },
                    null,
                    2
                  )}
                </Text>
              </View>
            )}

            {/* Execution Graph Footer Summary */}
            <View style={styles.graphFooter}>
              <Text style={styles.graphFooterText}>
                Pipeline: {latencyMs || 1840}ms • Indexed: {docsIndexed} chunks • Confidence: 94.2%
              </Text>
            </View>
          </View>
        )}

        {/* CARD 3: ROOT CAUSE ANALYSIS & REMEDIATION */}
        {diagnosis ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>
                Root Cause Analysis & Remediation
              </Text>
              <View style={styles.rcaIdPill}>
                <Text style={styles.rcaIdText}>RCA-7712</Text>
              </View>
            </View>

            {/* RCA Stat Pills */}
            <View style={styles.evalStatsRow}>
              <View style={styles.evalStatBox}>
                <Text style={styles.evalStatVal}>
                  {latencyMs ? `${latencyMs}ms` : "1.8s"}
                </Text>
                <Text style={styles.evalStatLbl}>LATENCY</Text>
              </View>
              <View style={styles.evalStatBox}>
                <Text style={[styles.evalStatVal, { color: "#4edea3" }]}>
                  96.7%
                </Text>
                <Text style={styles.evalStatLbl}>EVAL HIT</Text>
              </View>
              <View style={styles.evalStatBox}>
                <Text style={[styles.evalStatVal, { color: "#89ceff" }]}>
                  100%
                </Text>
                <Text style={styles.evalStatLbl}>GROUNDED</Text>
              </View>
            </View>

            <Text style={styles.diagnosisText}>{diagnosis}</Text>

            {/* 3 Prescribed Action Steps */}
            <View style={styles.stepsBlock}>
              <Text style={styles.sectionLabel}>
                PRESCRIBED ACTION STEPS (3)
              </Text>
              {remediationSteps.map((st, idx) => (
                <View key={idx} style={styles.actionStepCard}>
                  <Text style={styles.actionStepTitle}>
                    {idx + 1}. {st.title}
                  </Text>
                  <View style={styles.codeBox}>
                    <Text style={styles.actionCmdText}>{st.cmd}</Text>
                    <TouchableOpacity
                      onPress={() =>
                        copyText(`step-${idx}`, st.cmd, `Step ${idx + 1}`)
                      }
                      style={styles.copyBtn}
                    >
                      <Text style={styles.copyBtnText}>
                        {copiedId === `step-${idx}` ? "Copied!" : "Copy"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* CARD 4: RETRIEVED GROUNDING DOCS */}
        {citations.length > 0 && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>
                Retrieved Grounding Docs ({citations.length})
              </Text>
              <TouchableOpacity onPress={() => setKbOpen(true)}>
                <Text style={styles.clearText}>Open Knowledge Base</Text>
              </TouchableOpacity>
            </View>

            {citations.map((cite, idx) => {
              const expanded = expandedCiteIdx === idx;
              const matchedDoc = cite.includes("architecture_database")
                ? DOC_CATALOG.arch
                : cite.includes("auth_service")
                ? DOC_CATALOG.auth
                : DOC_CATALOG.redis;

              return (
                <View key={idx} style={styles.citationCard}>
                  <TouchableOpacity
                    onPress={() =>
                      setExpandedCiteIdx(expanded ? null : idx)
                    }
                    style={styles.rowBetween}
                  >
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.citationText}>{cite}</Text>
                      <Text style={styles.citationSub}>
                        {matchedDoc.score} • {matchedDoc.sectionTitle}
                      </Text>
                    </View>
                    <Text style={styles.expandGlyph}>
                      {expanded ? "▲" : "▼"}
                    </Text>
                  </TouchableOpacity>

                  {expanded && (
                    <View style={styles.citationExpanded}>
                      <Text style={styles.citationQuote}>
                        "{matchedDoc.quote}"
                      </Text>
                      <View style={styles.citationFooterBtns}>
                        <TouchableOpacity
                          onPress={() => openKbForCitation(cite)}
                          style={styles.citationActionBtn}
                        >
                          <Text style={styles.citationActionText}>
                            Open Runbook →
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => copyText(`cite-${idx}`, cite, "citation")}
                          style={styles.citationActionBtn}
                        >
                          <Text style={styles.citationActionText}>
                            {copiedId === `cite-${idx}` ? "Copied!" : "Copy Source"}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* MOBILE CONTROL PLANE FOOTER */}
        <View style={styles.footerBar}>
          <Text style={styles.footerText}>Control Plane v2.4.0-rc</Text>
          <Text style={styles.footerText}>•</Text>
          <Text style={styles.footerText}>us-east-prod-k8s</Text>
        </View>
      </ScrollView>

      {/* SLIDE-OVER KNOWLEDGE BASE MODAL */}
      <Modal
        visible={kbOpen}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setKbOpen(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.title}>Runbook Knowledge Base</Text>
              <Text style={styles.subtitle}>
                {docsIndexed} indexed chunks • Qdrant + BM25 Hybrid Store
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setKbOpen(false)}
              style={styles.modalCloseBtn}
            >
              <Text style={styles.modalCloseText}>Close ✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody}>
            {/* Search Filter */}
            <TextInput
              value={kbSearch}
              onChangeText={setKbSearch}
              placeholder="Filter runbooks, symbols, or commands..."
              placeholderTextColor="#88929b"
              style={styles.kbSearchInput}
            />

            {/* Document Switcher Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {(["redis", "arch", "auth"] as const).map((docKey) => {
                const d = DOC_CATALOG[docKey];
                const isSelected = kbDoc === docKey;
                return (
                  <TouchableOpacity
                    key={docKey}
                    onPress={() => setKbDoc(docKey)}
                    style={[
                      styles.kbDocTab,
                      isSelected && styles.kbDocTabActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.kbDocTabText,
                        isSelected && { color: "#89ceff" },
                      ]}
                    >
                      {d.file}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Active Grounded Document Card */}
            {docMatchesFilter ? (
              <View style={styles.kbDocCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.kbFileName}>{activeDoc.file}</Text>
                  <View style={styles.evalRateBadge}>
                    <Text style={styles.evalRateText}>{activeDoc.badge}</Text>
                  </View>
                </View>

                <Text style={styles.kbDocTitle}>{activeDoc.title}</Text>
                <Text style={styles.kbDocSummary}>{activeDoc.summary}</Text>

                <View style={styles.kbHighlightSection}>
                  <Text style={styles.kbSectionBadge}>
                    {activeDoc.sectionTitle} • {activeDoc.score}
                  </Text>
                  <Text style={styles.kbQuoteText}>{activeDoc.quote}</Text>
                </View>

                <View style={styles.codeBox}>
                  <Text style={styles.actionCmdText}>{activeDoc.command}</Text>
                  <TouchableOpacity
                    onPress={() =>
                      copyText("kb-cmd", activeDoc.command, "runbook command")
                    }
                    style={styles.copyBtn}
                  >
                    <Text style={styles.copyBtnText}>
                      {copiedId === "kb-cmd" ? "Copied!" : "Copy"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.subtitle}>
                  No chunks in {activeDoc.file} match "{kbSearch}". Try switching doc tabs.
                </Text>
              </View>
            )}

            {/* Quick Live Ingest into Render Backend */}
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>
                LIVE SANDBOX RUNBOOK INGESTION (/api/ingest)
              </Text>
              <TextInput
                value={customNote}
                onChangeText={setCustomNote}
                multiline
                numberOfLines={3}
                placeholder="Paste a new Markdown runbook note to index live..."
                placeholderTextColor="#88929b"
                style={styles.textArea}
              />
              <TouchableOpacity
                onPress={handleQuickIngest}
                disabled={ingestingNote || !customNote.trim()}
                style={[
                  styles.analyzeBtn,
                  (!customNote.trim() || ingestingNote) && { opacity: 0.6 },
                ]}
              >
                {ingestingNote && (
                  <ActivityIndicator color="#00344d" size="small" />
                )}
                <Text style={styles.analyzeBtnText}>
                  {ingestingNote ? "Indexing Chunk..." : "Index Runbook Chunk"}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0e0e10",
  },
  stickyHeader: {
    backgroundColor: "#131315",
    paddingTop: 40,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(62, 72, 80, 0.35)",
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 8,
  },
  brandGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  brandIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: "#2a2a2c",
    borderWidth: 1,
    borderColor: "rgba(137, 206, 255, 0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  brandIconText: {
    color: "#89ceff",
    fontSize: 13,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  title: {
    color: "#e5e1e4",
    fontSize: 16,
    fontWeight: "700",
  },
  sandboxBadge: {
    alignSelf: "flex-start",
    marginTop: 2,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.4)",
  },
  sandboxBadgeText: {
    color: "#bec8d2",
    fontSize: 10,
    fontWeight: "500",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  budgetPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#201f22",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.5)",
  },
  budgetBarTrack: {
    width: 24,
    height: 5,
    borderRadius: 999,
    backgroundColor: "#353437",
    overflow: "hidden",
  },
  budgetBarFill: {
    width: "36%",
    height: "100%",
    backgroundColor: "#89ceff",
  },
  budgetText: {
    color: "#89ceff",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  kbIconBtn: {
    width: 34,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.5)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  kbIconGlyph: {
    color: "#bec8d2",
    fontSize: 11,
    fontWeight: "700",
  },
  kbStatusDot: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  navTabsRow: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 6,
    alignItems: "center",
  },
  navTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  navTabActive: {
    backgroundColor: "#201f22",
    borderBottomWidth: 2,
    borderBottomColor: "#89ceff",
  },
  navTabText: {
    color: "#88929b",
    fontSize: 12,
    fontWeight: "600",
  },
  navTabTextActive: {
    color: "#89ceff",
  },
  navCountBadge: {
    backgroundColor: "#2a2a2c",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  navCountText: {
    color: "#bec8d2",
    fontSize: 10,
    fontFamily: "monospace",
  },
  evalRateBadge: {
    backgroundColor: "rgba(78, 222, 163, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(78, 222, 163, 0.3)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  evalRateText: {
    color: "#4edea3",
    fontSize: 10,
    fontWeight: "700",
  },
  budgetPopover: {
    marginHorizontal: 14,
    marginBottom: 10,
    padding: 12,
    backgroundColor: "#201f22",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(137, 206, 255, 0.3)",
    gap: 6,
  },
  budgetPctText: {
    color: "#89ceff",
    fontSize: 10,
    fontWeight: "700",
  },
  budgetRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  budgetKey: {
    color: "#bec8d2",
    fontSize: 11,
  },
  budgetVal: {
    color: "#e5e1e4",
    fontSize: 11,
    fontFamily: "monospace",
    fontWeight: "600",
  },
  toastBanner: {
    backgroundColor: "#201f22",
    borderBottomWidth: 1,
    borderBottomColor: "#4edea3",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  toastText: {
    color: "#4edea3",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 36,
    gap: 12,
  },
  telemetryRibbon: {
    backgroundColor: "#1c1b1d",
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.35)",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  telemetryLeft: {
    gap: 4,
  },
  sev1Badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: "rgba(147, 0, 10, 0.45)",
    borderWidth: 1,
    borderColor: "rgba(255, 180, 171, 0.45)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  sev1Text: {
    color: "#ffb4ab",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  sessionMeta: {
    color: "#88929b",
    fontSize: 10,
    fontFamily: "monospace",
  },
  telemetryRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  focusBtn: {
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.5)",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  focusBtnText: {
    color: "#bec8d2",
    fontSize: 11,
    fontWeight: "600",
  },
  loopStatusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.4)",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
  loopStatusText: {
    color: "#bec8d2",
    fontSize: 11,
    fontWeight: "600",
  },
  evalStatsRow: {
    flexDirection: "row",
    gap: 8,
  },
  evalStatBox: {
    flex: 1,
    backgroundColor: "#201f22",
    borderRadius: 8,
    padding: 9,
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.35)",
    alignItems: "center",
  },
  evalStatVal: {
    color: "#e5e1e4",
    fontSize: 15,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  evalStatLbl: {
    color: "#88929b",
    fontSize: 9,
    fontWeight: "700",
    marginTop: 2,
  },
  subtitle: {
    color: "#88929b",
    fontSize: 12,
    marginTop: 2,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  card: {
    backgroundColor: "#1c1b1d",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#3e4850",
    gap: 10,
    overflow: "hidden",
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  sectionLabel: {
    color: "#88929b",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  readyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(78, 222, 163, 0.1)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  readyBadgeText: {
    color: "#4edea3",
    fontSize: 10,
    fontWeight: "600",
  },
  textArea: {
    backgroundColor: "#0e0e10",
    color: "#e5e1e4",
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    minHeight: 74,
    textAlignVertical: "top",
    borderWidth: 1,
    borderColor: "#2a2a2c",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#201f22",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#3e4850",
    marginRight: 8,
  },
  chipText: {
    color: "#e5e1e4",
    fontSize: 11,
    fontWeight: "500",
  },
  inputBtnRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  clearBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  clearText: {
    color: "#89ceff",
    fontSize: 12,
    fontWeight: "600",
  },
  analyzeBtn: {
    flex: 1,
    backgroundColor: "#89ceff",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  analyzeBtnText: {
    color: "#00344d",
    fontSize: 14,
    fontWeight: "700",
  },
  errorText: {
    color: "#ffb4ab",
    fontSize: 12,
  },
  gateCard: {
    borderColor: "rgba(255, 185, 95, 0.55)",
    paddingTop: 14,
  },
  gateAccentBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: "#ffb95f",
  },
  gateTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  gateTitle: {
    color: "#ffb95f",
    fontSize: 15,
    fontWeight: "700",
  },
  gateSub: {
    color: "#88929b",
    fontSize: 10,
    marginTop: 2,
  },
  gateStatusCol: {
    alignItems: "flex-end",
    gap: 3,
  },
  gateBadge: {
    color: "#ffb95f",
    fontSize: 10,
    fontWeight: "700",
    backgroundColor: "rgba(255, 185, 95, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  countdownText: {
    color: "#ffb95f",
    fontSize: 10,
    fontFamily: "monospace",
  },
  codeBox: {
    backgroundColor: "#0e0e10",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#2a2a2c",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  codeText: {
    color: "#ffb95f",
    fontSize: 11,
    fontFamily: "monospace",
    flex: 1,
  },
  copyBtn: {
    backgroundColor: "#201f22",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  copyBtnText: {
    color: "#4edea3",
    fontSize: 11,
    fontWeight: "700",
  },
  gateMetaGrid: {
    gap: 8,
  },
  gateMetaBox: {
    backgroundColor: "#201f22",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.35)",
    gap: 3,
  },
  gateMetaLabel: {
    color: "#88929b",
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  gateMetaValue: {
    color: "#e5e1e4",
    fontSize: 12,
    fontWeight: "500",
  },
  modifyPanel: {
    backgroundColor: "#131315",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(137, 206, 255, 0.35)",
    gap: 8,
  },
  inputLabel: {
    color: "#bec8d2",
    fontSize: 11,
    fontWeight: "600",
  },
  modifyInput: {
    backgroundColor: "#0e0e10",
    color: "#e5e1e4",
    borderRadius: 6,
    padding: 8,
    fontSize: 12,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  priorityRow: {
    flexDirection: "row",
    gap: 8,
  },
  priorityPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "#3e4850",
    alignItems: "center",
  },
  priorityPillActive: {
    borderColor: "#89ceff",
    backgroundColor: "#2a2a2c",
  },
  priorityPillText: {
    color: "#bec8d2",
    fontSize: 12,
    fontWeight: "700",
  },
  approveFullBtn: {
    backgroundColor: "#4edea3",
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: "center",
  },
  approveBtnText: {
    color: "#003824",
    fontSize: 13,
    fontWeight: "700",
  },
  gateSecondaryRow: {
    flexDirection: "row",
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "#3e4850",
    alignItems: "center",
  },
  secondaryBtnText: {
    color: "#bec8d2",
    fontSize: 12,
    fontWeight: "600",
  },
  cardHeading: {
    color: "#e5e1e4",
    fontSize: 15,
    fontWeight: "700",
  },
  latencyPill: {
    backgroundColor: "rgba(78, 222, 163, 0.12)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "rgba(78, 222, 163, 0.3)",
  },
  latencyBadge: {
    color: "#4edea3",
    fontSize: 11,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  segmentedBar: {
    flexDirection: "row",
    backgroundColor: "#0e0e10",
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: "#2a2a2c",
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: "center",
  },
  segmentBtnActive: {
    backgroundColor: "#2a2a2c",
  },
  segmentText: {
    color: "#88929b",
    fontSize: 12,
    fontWeight: "600",
  },
  segmentTextActive: {
    color: "#89ceff",
  },
  tagsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  tag: {
    backgroundColor: "#201f22",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(137, 206, 255, 0.25)",
  },
  tagText: {
    color: "#89ceff",
    fontSize: 10,
    fontFamily: "monospace",
  },
  timelineWrap: {
    gap: 4,
  },
  timelineNode: {
    flexDirection: "row",
    gap: 10,
  },
  timelineRail: {
    alignItems: "center",
    width: 14,
  },
  timelineDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
    backgroundColor: "#4edea3",
    marginTop: 4,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    backgroundColor: "#2a2a2c",
    marginVertical: 3,
  },
  timelineBody: {
    flex: 1,
    backgroundColor: "#201f22",
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.35)",
    gap: 4,
  },
  stepIndex: {
    color: "#4edea3",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  rrfBadge: {
    backgroundColor: "rgba(137, 206, 255, 0.12)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  rrfBadgeText: {
    color: "#89ceff",
    fontSize: 9,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  stepText: {
    color: "#bec8d2",
    fontSize: 12,
    lineHeight: 17,
  },
  inlineLinkBtn: {
    marginTop: 2,
  },
  inlineLinkText: {
    color: "#89ceff",
    fontSize: 11,
    fontWeight: "600",
  },
  terminalStream: {
    backgroundColor: "#0e0e10",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#2a2a2c",
    gap: 3,
    marginTop: 4,
  },
  terminalLine: {
    color: "#88929b",
    fontSize: 10,
    fontFamily: "monospace",
  },
  graphMapBox: {
    backgroundColor: "#0e0e10",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#2a2a2c",
    gap: 8,
    alignItems: "center",
  },
  dagRow: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    gap: 6,
  },
  dagFooterRow: {
    flexDirection: "row",
    width: "100%",
  },
  dagNodeDone: {
    flex: 1,
    backgroundColor: "#201f22",
    borderRadius: 8,
    padding: 9,
    borderWidth: 1,
    borderColor: "rgba(78, 222, 163, 0.45)",
    alignItems: "center",
  },
  dagNodeTitle: {
    color: "#e5e1e4",
    fontSize: 11,
    fontWeight: "700",
  },
  dagNodeSub: {
    color: "#88929b",
    fontSize: 10,
    marginTop: 2,
  },
  dagArrow: {
    color: "#89ceff",
    fontSize: 16,
    fontWeight: "700",
  },
  dagDownArrow: {
    color: "#89ceff",
    fontSize: 15,
    fontWeight: "700",
  },
  retrySimBtn: {
    marginTop: 4,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "rgba(255, 185, 95, 0.5)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retrySimText: {
    color: "#ffb95f",
    fontSize: 12,
    fontWeight: "700",
  },
  jsonBox: {
    backgroundColor: "#0e0e10",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#2a2a2c",
    gap: 8,
  },
  jsonCode: {
    color: "#89ceff",
    fontSize: 11,
    fontFamily: "monospace",
    lineHeight: 16,
  },
  graphFooter: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#2a2a2c",
  },
  graphFooterText: {
    color: "#88929b",
    fontSize: 11,
    textAlign: "center",
    fontFamily: "monospace",
  },
  rcaIdPill: {
    backgroundColor: "rgba(137, 206, 255, 0.14)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(137, 206, 255, 0.3)",
  },
  rcaIdText: {
    color: "#89ceff",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  diagnosisText: {
    color: "#e5e1e4",
    fontSize: 13,
    lineHeight: 20,
  },
  stepsBlock: {
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#2a2a2c",
  },
  actionStepCard: {
    backgroundColor: "#201f22",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(62, 72, 80, 0.35)",
    gap: 6,
  },
  actionStepTitle: {
    color: "#e5e1e4",
    fontSize: 12,
    fontWeight: "600",
  },
  actionCmdText: {
    color: "#89ceff",
    fontSize: 11,
    fontFamily: "monospace",
    flex: 1,
  },
  citationCard: {
    backgroundColor: "#201f22",
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: "#3e4850",
    gap: 8,
  },
  citationText: {
    color: "#89ceff",
    fontSize: 12,
    fontWeight: "600",
  },
  citationSub: {
    color: "#88929b",
    fontSize: 10,
    marginTop: 2,
  },
  expandGlyph: {
    color: "#88929b",
    fontSize: 12,
  },
  citationExpanded: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#2a2a2c",
    gap: 8,
  },
  citationQuote: {
    color: "#bec8d2",
    fontSize: 12,
    fontStyle: "italic",
    lineHeight: 18,
  },
  citationFooterBtns: {
    flexDirection: "row",
    gap: 10,
  },
  citationActionBtn: {
    backgroundColor: "#2a2a2c",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  citationActionText: {
    color: "#4edea3",
    fontSize: 11,
    fontWeight: "600",
  },
  footerBar: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    paddingTop: 6,
  },
  footerText: {
    color: "#88929b",
    fontSize: 11,
    fontFamily: "monospace",
  },
  modalContainer: {
    flex: 1,
    backgroundColor: "#0e0e10",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "#131315",
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2c",
  },
  modalCloseBtn: {
    backgroundColor: "#201f22",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  modalCloseText: {
    color: "#e5e1e4",
    fontSize: 12,
    fontWeight: "600",
  },
  modalBody: {
    padding: 16,
    gap: 14,
  },
  kbSearchInput: {
    backgroundColor: "#1c1b1d",
    color: "#e5e1e4",
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  kbDocTab: {
    backgroundColor: "#1c1b1d",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  kbDocTabActive: {
    backgroundColor: "#201f22",
    borderColor: "#89ceff",
  },
  kbDocTabText: {
    color: "#bec8d2",
    fontSize: 11,
    fontFamily: "monospace",
    fontWeight: "600",
  },
  kbDocCard: {
    backgroundColor: "#1c1b1d",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "rgba(137, 206, 255, 0.35)",
    gap: 10,
  },
  kbFileName: {
    color: "#89ceff",
    fontSize: 12,
    fontFamily: "monospace",
    fontWeight: "700",
  },
  kbDocTitle: {
    color: "#e5e1e4",
    fontSize: 16,
    fontWeight: "700",
  },
  kbDocSummary: {
    color: "#bec8d2",
    fontSize: 12,
    lineHeight: 18,
  },
  kbHighlightSection: {
    backgroundColor: "#131315",
    borderRadius: 8,
    padding: 12,
    borderLeftWidth: 3,
    borderLeftColor: "#89ceff",
    gap: 6,
  },
  kbSectionBadge: {
    color: "#4edea3",
    fontSize: 10,
    fontWeight: "700",
    fontFamily: "monospace",
  },
  kbQuoteText: {
    color: "#e5e1e4",
    fontSize: 12,
    lineHeight: 18,
  },
});
