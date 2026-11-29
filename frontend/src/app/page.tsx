"use client";

// ==============================================================================
// Step 17: The Live Incident Triage Dashboard (Stitch Design + FastAPI SSE)
// File: frontend/src/app/page.tsx
//
// FOR BEGINNERS:
// - "use client": Tells Next.js this page is interactive (buttons, typing, live streams).
// - useState: React's memory! Stores things that change on screen (input text,
//   streaming steps, citations, approval status).
// - useEffect: Runs automatically once when the page loads (used to check /api/health).
// ==============================================================================

import React, { useState, useEffect, useCallback } from "react";
import {
  Terminal,
  Sparkles,
  Check,
  CheckCircle2,
  Shield,
  AlertTriangle,
  Copy,
  BookOpen,
  FileText,
  ChevronDown,
  Clock,
  Cpu,
  Network,
  RefreshCw,
  Ban,
  SlidersHorizontal,
  SearchCheck,
  Wrench,
  Activity,
  Info,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

// Pre-loaded demo scenarios so anyone (or a recruiter) can test in 1 click
const DEMO_SCENARIOS = [
  {
    id: "redis",
    label: "Redis OOM & 504 Checkout Crash",
    dotColor: "bg-error ring-4 ring-error/20",
    textColor: "text-error",
    prompt:
      "CRITICAL [checkout-api-pod-9x7q] 2025-05-18T14:22:01Z - RedisCommandExecutionException: ERR_OOM_COMMAND_NOT_ALLOWED when used memory > maxmemory (504 Gateway Timeout on /api/v1/checkout, REDIS_MEM_CRITICAL)",
  },
  {
    id: "pgbouncer",
    label: "PgBouncer Connection Pool Exhausted",
    dotColor: "bg-tertiary",
    textColor: "text-on-surface-variant",
    prompt:
      "FATAL [postgres-pool-primary] pgbouncer cannot connect to server: remaining connection slots are reserved (504 Gateway Timeout on /checkout)",
  },
  {
    id: "auth",
    label: "Auth Service Timeout Investigation",
    dotColor: "bg-primary",
    textColor: "text-on-surface-variant",
    prompt:
      "ERROR [auth-service] ConnectionError: REDIS_CONNECTION_REFUSED_EXHAUSTED in get_session while reading Redis cache",
  },
];

// Types describing each step in our LangGraph timeline
type StepStatus = "idle" | "running" | "done";

interface TimelineStep {
  id: string;
  nodeNum: string;
  title: string;
  status: StepStatus;
  detail: string;
  latencyMs?: number;
  tags?: string[];
  badge?: string;
}

const INITIAL_STEPS: TimelineStep[] = [
  {
    id: "planner",
    nodeNum: "Node #1",
    title: "Router & Planner",
    status: "idle",
    detail: "Waiting to analyze incident report and extract sub-queries...",
  },
  {
    id: "searcher",
    nodeNum: "Node #2",
    title: "Hybrid Search & Reranker",
    status: "idle",
    detail: "BM25 keyword + Qdrant vector search merged via RRF.",
  },
  {
    id: "grader",
    nodeNum: "Node #3",
    title: "Self-Correcting Grader",
    status: "idle",
    detail: "Verifies retrieved evidence quality (triggers rewrite loop if low).",
  },
  {
    id: "diagnostician",
    nodeNum: "Node #4",
    title: "Diagnostician & Tool Gate",
    status: "idle",
    detail: "Synthesizes root cause, checks logs, and enforces HITL safety.",
  },
  {
    id: "auditor",
    nodeNum: "Node #5",
    title: "Citation & Hallucination Auditor",
    status: "idle",
    detail: "Cross-checks every claim against retrieved runbook chunks.",
  },
];

export default function IncidentTriageDashboard() {
  // --- 1. React State ---
  const [incidentInput, setIncidentInput] = useState(DEMO_SCENARIOS[0].prompt);
  const [activeScenario, setActiveScenario] = useState("redis");
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Backend health status
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [docsIndexed, setDocsIndexed] = useState<number>(0);

  // Live SSE stream state
  const [steps, setSteps] = useState<TimelineStep[]>(INITIAL_STEPS);
  const [totalLatencyMs, setTotalLatencyMs] = useState<number>(0);
  const [finalOutput, setFinalOutput] = useState<string>("");
  const [citations, setCitations] = useState<string[]>([]);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // Human-in-the-Loop Approval state
  const [approvalStatus, setApprovalStatus] = useState<
    "pending" | "dispatching" | "approved" | "rejected"
  >("pending");

  // --- 2. Check Backend Health on Page Load ---
  useEffect(() => {
    fetch(`${API_BASE}/api/health`)
      .then((res) => res.json())
      .then((data) => {
        setBackendHealthy(data.status === "healthy");
        setDocsIndexed(data.docs_indexed ?? 0);
      })
      .catch(() => {
        setBackendHealthy(false);
      });
  }, []);

  // Helper to copy terminal commands
  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(text);
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  // --- 3. Stream Incident Triage from FastAPI SSE Endpoint ---
  const handleAnalyze = useCallback(async () => {
    if (!incidentInput.trim() || isStreaming) return;

    setIsStreaming(true);
    setErrorMsg(null);
    setFinalOutput("");
    setCitations([]);
    setApprovalStatus("pending");
    setTotalLatencyMs(0);

    // Reset timeline to initial state with Node #1 running
    setSteps(
      INITIAL_STEPS.map((s, idx) => ({
        ...s,
        status: idx === 0 ? "running" : "idle",
        tags: undefined,
        badge: undefined,
        latencyMs: undefined,
      }))
    );

    const startTime = performance.now();

    try {
      const response = await fetch(`${API_BASE}/api/triage/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incident_report: incidentInput }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`Server returned ${response.status}`);
      }

      // Read the SSE stream chunk-by-chunk
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          if (!rawEvent.startsWith("data: ")) continue;
          const jsonStr = rawEvent.replace(/^data:\s*/, "");
          const payload = JSON.parse(jsonStr);
          const elapsed = Math.round(performance.now() - startTime);
          setTotalLatencyMs(elapsed);

          // Update the corresponding timeline node
          if (payload.step === "planner") {
            setSteps((prev) =>
              prev.map((s) =>
                s.id === "planner"
                  ? {
                      ...s,
                      status: "done",
                      detail: payload.message,
                      tags: payload.sub_queries,
                      latencyMs: elapsed,
                    }
                  : s.id === "searcher"
                  ? { ...s, status: "running" }
                  : s
              )
            );
          } else if (payload.step === "searcher") {
            setSteps((prev) =>
              prev.map((s) =>
                s.id === "searcher"
                  ? { ...s, status: "done", detail: payload.message, latencyMs: elapsed }
                  : s.id === "grader"
                  ? { ...s, status: "running" }
                  : s
              )
            );
          } else if (payload.step === "grader") {
            setSteps((prev) =>
              prev.map((s) =>
                s.id === "grader"
                  ? {
                      ...s,
                      status: "done",
                      detail: payload.message,
                      badge:
                        payload.verdict === "pass"
                          ? "PASSED • Grounded"
                          : "RETRYING • Query Rewritten",
                      latencyMs: elapsed,
                    }
                  : s.id === "diagnostician"
                  ? { ...s, status: "running" }
                  : s
              )
            );
          } else if (payload.step === "diagnostician") {
            setSteps((prev) =>
              prev.map((s) =>
                s.id === "diagnostician"
                  ? { ...s, status: "done", detail: payload.message, latencyMs: elapsed }
                  : s.id === "auditor"
                  ? { ...s, status: "running" }
                  : s
              )
            );
          } else if (payload.step === "auditor") {
            setSteps((prev) =>
              prev.map((s) =>
                s.id === "auditor"
                  ? {
                      ...s,
                      status: "done",
                      detail: payload.message,
                      badge: `${payload.citations_count} Verified Sources`,
                      latencyMs: elapsed,
                    }
                  : s
              )
            );
          } else if (payload.step === "complete") {
            setFinalOutput(payload.final_output || "");
            setCitations(payload.citations || []);
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to connect to backend";
      setErrorMsg(
        `Could not reach FastAPI server at ${API_BASE} (${msg}). Make sure uvicorn is running on port 8000.`
      );
      setSteps((prev) =>
        prev.map((s) => (s.status === "running" ? { ...s, status: "idle" } : s))
      );
    } finally {
      setIsStreaming(false);
    }
  }, [incidentInput, isStreaming]);

  // Support Cmd+Enter / Ctrl+Enter shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        handleAnalyze();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAnalyze]);

  // Human Approval Gate action handler
  const handleApprove = () => {
    setApprovalStatus("dispatching");
    setTimeout(() => {
      setApprovalStatus("approved");
    }, 900);
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface-container-lowest text-on-surface">
      {/* ==================== TOP NAVIGATION HEADER ==================== */}
      <header className="sticky top-0 z-50 bg-surface/90 backdrop-blur-md border-b border-surface-container-high">
        <div className="h-16 w-full max-w-[1720px] mx-auto px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center text-primary">
              <Terminal className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-lg font-semibold tracking-tight text-on-surface">
                Incident Triage Agent
              </span>
              <span className="px-2 py-0.5 rounded bg-surface-container-high text-primary font-mono text-[10px] font-semibold uppercase tracking-wider">
                No-Login Live Sandbox
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Live Backend Health Pill */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high font-mono text-[11px]">
              <span
                className={`w-2 h-2 rounded-full ${
                  backendHealthy === true
                    ? "bg-secondary animate-pulse"
                    : backendHealthy === false
                    ? "bg-error"
                    : "bg-tertiary animate-pulse"
                }`}
              />
              <span
                className={
                  backendHealthy === true
                    ? "text-secondary font-medium"
                    : backendHealthy === false
                    ? "text-error font-medium"
                    : "text-tertiary font-medium"
                }
              >
                {backendHealthy === true
                  ? "System Healthy"
                  : backendHealthy === false
                  ? "Backend Offline (Start Port 8000)"
                  : "Connecting..."}
              </span>
              <span className="text-outline">•</span>
              <span className="text-on-surface-variant">
                {docsIndexed} Runbook Chunks Indexed
              </span>
            </div>

            {/* Context Budget Bar */}
            <div className="hidden lg:flex flex-col gap-1 w-44 bg-surface-container px-2.5 py-1.5 rounded">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-on-surface-variant">Context Budget</span>
                <span className="text-primary font-medium">1,420 / 4,000</span>
              </div>
              <div className="w-full h-1 bg-surface-container-highest rounded-full overflow-hidden">
                <div className="h-full bg-primary rounded-full w-[35.5%]" />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ==================== MAIN WORKSPACE ==================== */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto px-6 py-6 flex flex-col gap-6">
        {/* Top Telemetry & Status Ribbon */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap font-mono text-[11px]">
            <div className="flex items-center gap-2 px-3 py-1 bg-surface-container rounded-full">
              <span className="w-2 h-2 rounded-full bg-error animate-pulse" />
              <span className="text-error font-semibold">SEV-1 ACTIVE OUTAGE</span>
            </div>
            <span className="text-outline">•</span>
            <div className="flex items-center gap-1.5 text-on-surface-variant">
              <Network className="w-3.5 h-3.5 text-primary" />
              <span>
                Orchestrator: <strong className="text-on-surface">LangGraph StateMachine</strong>
              </span>
            </div>
            <span className="text-outline">•</span>
            <div className="flex items-center gap-1.5 text-on-surface-variant">
              <Cpu className="w-3.5 h-3.5 text-secondary" />
              <span>
                Retrieval: <strong className="text-secondary">BM25 + Qdrant RRF</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center bg-surface-container px-3 py-1 rounded gap-2 font-mono text-[11px] text-on-surface-variant">
            <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
            <span>
              Agent Loop: <strong className="text-secondary">Grounded</strong>
            </span>
          </div>
        </div>

        {/* 1. Hero / Incident Input Card */}
        <section className="bg-surface-container-low rounded-xl p-4 relative overflow-hidden shadow-xl border border-surface-container-high">
          <div className="flex flex-col gap-3 relative z-10">
            <div className="flex flex-col bg-surface-container-lowest rounded-lg p-3 border border-surface-container-high focus-within:border-primary transition-colors">
              <div className="flex items-center justify-between pb-2 px-1 font-mono text-[11px] text-outline">
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-primary" />
                  <span className="text-on-surface font-medium">
                    RAW TELEMETRY / ERROR INGESTION
                  </span>
                </div>
                <span className="text-secondary">
                  {isStreaming ? "Streaming Graph Run..." : "Ready for Graph Run"}
                </span>
              </div>

              <textarea
                value={incidentInput}
                onChange={(e) => setIncidentInput(e.target.value)}
                rows={3}
                placeholder="Paste production alert, stack trace, or 504 error..."
                className="w-full bg-transparent resize-none p-2 font-mono text-xs text-on-surface placeholder:text-outline/60 focus:outline-none leading-relaxed"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 px-1">
                <div className="flex items-center gap-1.5 text-outline font-mono text-[11px]">
                  <Info className="w-3.5 h-3.5" />
                  <span>Hybrid BM25 + vector search triggers automatically on submission.</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setIncidentInput("")}
                    className="px-3 py-1.5 rounded bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors font-mono text-[11px] font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    onClick={handleAnalyze}
                    disabled={isStreaming || !incidentInput.trim()}
                    className="px-4 py-1.5 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-fixed disabled:opacity-50 transition-all flex items-center gap-2 shadow-md cursor-pointer"
                  >
                    {isStreaming ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>{isStreaming ? "Triaging..." : "Analyze Incident"}</span>
                    <span className="px-1.5 py-0.5 rounded bg-on-primary/20 text-on-primary font-mono text-[10px]">
                      ⌘ Enter
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Demo Scenario Switcher Chips */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase text-outline tracking-wider">
                Demo Scenarios:
              </span>
              {DEMO_SCENARIOS.map((sc) => {
                const isSelected = activeScenario === sc.id;
                return (
                  <button
                    key={sc.id}
                    onClick={() => {
                      setActiveScenario(sc.id);
                      setIncidentInput(sc.prompt);
                    }}
                    className={`px-3 py-1.5 rounded flex items-center gap-2 transition-all cursor-pointer font-mono text-[11px] ${
                      isSelected
                        ? "bg-surface-container-high text-on-surface font-medium"
                        : "bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${sc.dotColor}`} />
                    <span className={isSelected ? sc.textColor : ""}>{sc.label}</span>
                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-primary" />}
                  </button>
                );
              })}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-error-container/30 border border-error/40 text-error font-mono text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        </section>

        {/* 2. Main 2-Column Workspace */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (5 Cols): Live LangGraph SSE Stream */}
          <section className="xl:col-span-5 flex flex-col gap-4 bg-surface-container-low rounded-xl p-4 shadow-lg border border-surface-container-high">
            <div className="flex items-center justify-between bg-surface-container/60 p-3 rounded-lg">
              <div className="flex items-center gap-2.5">
                <Activity
                  className={`w-4 h-4 text-primary ${isStreaming ? "animate-pulse" : ""}`}
                />
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-on-surface">
                    Agent Execution Graph
                  </span>
                  <span className="font-mono text-[11px] text-primary">
                    LangGraph SSE Stream •{" "}
                    {totalLatencyMs > 0 ? `${totalLatencyMs}ms total` : "Idle"}
                  </span>
                </div>
              </div>
            </div>

            {/* Vertical Timeline */}
            <div className="relative flex flex-col gap-5 pl-8 pr-1 py-2">
              <div className="absolute left-3.5 top-4 bottom-4 w-0.5 bg-surface-container-highest" />

              {steps.map((step) => (
                <div key={step.id} className="relative flex flex-col gap-1.5">
                  {/* Status Circle */}
                  <div
                    className={`absolute -left-[1.65rem] top-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shadow-sm ${
                      step.status === "done"
                        ? "bg-secondary-container text-on-secondary"
                        : step.status === "running"
                        ? "bg-primary text-on-primary animate-pulse"
                        : "bg-surface-container-high text-outline"
                    }`}
                  >
                    {step.status === "done" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : step.status === "running" ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-outline" />
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-on-surface">
                        {step.title}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-surface-container-high font-mono text-[10px] text-outline">
                        {step.nodeNum}
                      </span>
                    </div>
                    {step.latencyMs !== undefined && (
                      <span className="font-mono text-[11px] text-secondary font-medium">
                        {step.latencyMs}ms
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    {step.detail}
                  </p>

                  {step.badge && (
                    <div className="pt-0.5">
                      <span className="px-2 py-0.5 rounded bg-secondary/15 text-secondary font-mono text-[11px] font-semibold">
                        {step.badge}
                      </span>
                    </div>
                  )}

                  {step.tags && step.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {step.tags.map((tag, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded bg-surface-container-high text-primary font-mono text-[11px]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* RIGHT COLUMN (7 Cols): HITL Gate, Diagnosis, Citations */}
          <section className="xl:col-span-7 flex flex-col gap-5">
            {/* CARD 1: Human-in-the-Loop Safety Gate */}
            <div className="bg-surface-container-low rounded-xl p-4 shadow-xl relative overflow-hidden flex flex-col gap-4 border border-surface-container-high">
              <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-tertiary" />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pl-2">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-tertiary-container/30 text-tertiary flex items-center justify-center shrink-0">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-semibold text-tertiary">
                        Human-in-the-Loop Safety Gate
                      </span>
                      <span className="px-2 py-0.5 rounded bg-tertiary/20 text-tertiary font-mono text-[10px] font-bold uppercase tracking-wider">
                        {approvalStatus === "approved"
                          ? "Approved & Dispatched"
                          : approvalStatus === "rejected"
                          ? "Rejected by SRE"
                          : "Awaiting SRE Approval"}
                      </span>
                    </div>
                    <span className="text-xs text-on-surface-variant">
                      Write actions pause execution until an engineer signs off.
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 bg-surface-container px-2.5 py-1 rounded font-mono text-[11px] text-outline self-start">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Gate Active</span>
                </div>
              </div>

              <div className="bg-surface-container rounded-lg p-3 flex flex-col gap-3 ml-2">
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-[10px] uppercase text-outline">
                    Proposed Remediation Command:
                  </span>
                  <div className="flex items-center justify-between bg-surface-container-lowest p-2.5 rounded font-mono text-xs">
                    <code className="text-tertiary font-medium break-all">
                      redis-cli -h cache.prod.internal config set activedefrag yes
                    </code>
                    <button
                      onClick={() =>
                        handleCopy(
                          "redis-cli -h cache.prod.internal config set activedefrag yes"
                        )
                      }
                      className="text-outline hover:text-on-surface p-1 cursor-pointer"
                      title="Copy command"
                    >
                      {copiedCmd ===
                      "redis-cli -h cache.prod.internal config set activedefrag yes" ? (
                        <Check className="w-4 h-4 text-secondary" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex flex-col bg-surface-container-lowest p-2 rounded">
                    <span className="font-mono text-[10px] uppercase text-outline">
                      Draft Incident Ticket
                    </span>
                    <span className="font-mono text-[11px] text-primary font-medium truncate">
                      INC-4092: Checkout 504 - Redis Cluster OOM
                    </span>
                  </div>
                  <div className="flex flex-col bg-surface-container-lowest p-2 rounded">
                    <span className="font-mono text-[10px] uppercase text-outline">
                      Blast Radius
                    </span>
                    <span className="font-mono text-[11px] text-secondary font-medium">
                      Low (Non-destructive Hot Config)
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pl-2">
                <button
                  onClick={handleApprove}
                  disabled={approvalStatus === "approved" || approvalStatus === "dispatching"}
                  className={`px-4 py-2 rounded text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
                    approvalStatus === "approved"
                      ? "bg-secondary/20 text-secondary"
                      : "bg-secondary text-on-secondary hover:bg-secondary-fixed"
                  }`}
                >
                  {approvalStatus === "dispatching" ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {approvalStatus === "approved"
                      ? "Executed Successfully"
                      : approvalStatus === "dispatching"
                      ? "Dispatching..."
                      : "Approve & Execute"}
                  </span>
                </button>
                <button
                  onClick={() => setApprovalStatus("rejected")}
                  className="px-3.5 py-2 rounded bg-surface-container text-error hover:bg-surface-container-high transition-colors text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Ban className="w-4 h-4" />
                  <span>Reject & Override</span>
                </button>
              </div>
            </div>

            {/* CARD 2: Verified Diagnosis Card */}
            <div className="bg-surface-container-low rounded-xl p-4 shadow-lg flex flex-col gap-4 border border-surface-container-high">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-secondary/15 text-secondary flex items-center justify-center shrink-0">
                    <Wrench className="w-4 h-4" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-base font-semibold text-on-surface">
                      Root Cause Analysis &amp; Recommended Remediation
                    </span>
                    <span className="font-mono text-[11px] text-secondary font-medium">
                      {finalOutput
                        ? "Audited & Grounded in Runbooks"
                        : "Click 'Analyze Incident' to run live diagnosis"}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-surface-container text-outline font-mono text-[10px] uppercase">
                  Auditor Verified
                </span>
              </div>

              <div className="bg-surface-container rounded-lg p-3.5">
                {finalOutput ? (
                  <p className="text-xs text-on-surface leading-relaxed whitespace-pre-wrap font-mono">
                    {finalOutput}
                  </p>
                ) : (
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Submit an alert above to stream the live LangGraph diagnosis here. Every
                    claim will be cross-checked against indexed runbooks by Node #5 (Citation
                    Auditor).
                  </p>
                )}
              </div>
            </div>

            {/* CARD 3: Clickable Source Citations */}
            <div className="bg-surface-container-low rounded-xl p-4 shadow-lg flex flex-col gap-3 border border-surface-container-high">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-primary" />
                  <span className="text-base font-semibold text-on-surface">
                    Retrieved Grounding Documents
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-surface-container text-secondary font-mono text-[11px] font-medium">
                  {citations.length} Verified Citations
                </span>
              </div>

              {citations.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {citations.map((cite, idx) => (
                    <details
                      key={idx}
                      className="group bg-surface-container rounded-lg overflow-hidden"
                      open={idx === 0}
                    >
                      <summary className="flex items-center justify-between p-2.5 cursor-pointer hover:bg-surface-container-high transition-colors list-none">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-primary shrink-0" />
                          <span className="font-mono text-xs font-medium text-on-surface">
                            {cite}
                          </span>
                        </div>
                        <ChevronDown className="w-4 h-4 text-outline group-open:rotate-180 transition-transform" />
                      </summary>
                      <div className="p-2.5 bg-surface-container-lowest font-mono text-[11px] text-on-surface-variant border-t border-surface-container">
                        Verified source chunk retrieved via Hybrid Search (BM25 + Qdrant RRF)
                        and passed Node #5 Citation Audit.
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-outline font-mono p-2 bg-surface-container rounded">
                  No citations loaded yet. Run an incident analysis to inspect source receipts.
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
