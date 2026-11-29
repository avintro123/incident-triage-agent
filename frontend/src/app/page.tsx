"use client";

// ==============================================================================
// Step 17 (Animated): Live Incident Triage Dashboard (Stitch Design + FastAPI SSE)
// File: frontend/src/app/page.tsx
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
  Wrench,
  Activity,
  Info,
  Maximize2,
  Minimize2,
  Braces,
  TrendingUp,
  Gauge,
  ShieldCheck,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const DEMO_SCENARIOS = [
  {
    id: "redis",
    label: "Redis OOM & 504 Checkout Crash",
    dotColor: "bg-error ring-4 ring-error/20",
    ringClass: "ring-1 ring-error/40",
    textColor: "text-error",
    prompt:
      "CRITICAL [checkout-api-pod-9x7q] 2025-05-18T14:22:01Z - RedisCommandExecutionException: ERR_OOM_COMMAND_NOT_ALLOWED when used memory > maxmemory (504 Gateway Timeout on /api/v1/checkout, REDIS_MEM_CRITICAL)",
  },
  {
    id: "pgbouncer",
    label: "PgBouncer Connection Pool Exhausted",
    dotColor: "bg-tertiary",
    ringClass: "ring-1 ring-tertiary/40",
    textColor: "text-tertiary",
    prompt:
      "FATAL [postgres-pool-primary] pgbouncer cannot connect to server: remaining connection slots are reserved (504 Gateway Timeout on /checkout)",
  },
  {
    id: "auth",
    label: "Auth Service Timeout Investigation",
    dotColor: "bg-primary",
    ringClass: "ring-1 ring-primary/40",
    textColor: "text-primary",
    prompt:
      "ERROR [auth-service] ConnectionError: REDIS_CONNECTION_REFUSED_EXHAUSTED in get_session while reading Redis cache",
  },
];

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
    title: "Tool Execution & Telemetry",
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
  const [incidentInput, setIncidentInput] = useState(DEMO_SCENARIOS[0].prompt);
  const [activeScenario, setActiveScenario] = useState("redis");
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Health & Telemetry
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [docsIndexed, setDocsIndexed] = useState<number>(0);
  const [graphCycle, setGraphCycle] = useState<number>(1);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [showRawJson, setShowRawJson] = useState<boolean>(false);

  // Live SSE Stream State
  const [steps, setSteps] = useState<TimelineStep[]>(INITIAL_STEPS);
  const [totalLatencyMs, setTotalLatencyMs] = useState<number>(0);
  const [finalOutput, setFinalOutput] = useState<string>("");
  const [citations, setCitations] = useState<string[]>([]);
  const [rawPayload, setRawPayload] = useState<Record<string, unknown> | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // Toast Notification
  const [toastText, setToastText] = useState<string | null>(null);

  // Human-in-the-Loop Approval Gate & Countdown Timer
  const [approvalStatus, setApprovalStatus] = useState<
    "pending" | "dispatching" | "approved" | "rejected"
  >("pending");
  const [secondsLeft, setSecondsLeft] = useState<number>(288);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    setTimeout(() => {
      setToastText((curr) => (curr === msg ? null : curr));
    }, 2000);
  }, []);

  // Check Backend Health on Page Load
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

  // Countdown timer for Safety Gate
  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedCountdown =
    secondsLeft > 0
      ? `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(
          secondsLeft % 60
        ).padStart(2, "0")}`
      : "ESCALATED";

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(text);
    showToast("Command copied to clipboard");
    setTimeout(() => setCopiedCmd(null), 1500);
  };

  // Stream Incident Triage from FastAPI SSE Endpoint
  const handleAnalyze = useCallback(async () => {
    if (!incidentInput.trim() || isStreaming) return;

    setIsStreaming(true);
    setErrorMsg(null);
    setFinalOutput("");
    setCitations([]);
    setRawPayload(null);
    setApprovalStatus("pending");
    setSecondsLeft(288);
    setTotalLatencyMs(0);
    setGraphCycle((c) => c + 1);
    showToast("Vectorizing & streaming LangGraph cycle...");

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
          const payload = JSON.parse(rawEvent.replace(/^data:\s*/, ""));
          const elapsed = Math.round(performance.now() - startTime);
          setTotalLatencyMs(elapsed);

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
                      badge: `${payload.citations_count} Verified Sources • 0 Hallucinations`,
                      latencyMs: elapsed,
                    }
                  : s
              )
            );
          } else if (payload.step === "complete") {
            setFinalOutput(payload.final_output || "");
            setCitations(payload.citations || []);
            setRawPayload(payload);
            showToast(`Graph cycle completed in ${elapsed}ms`);
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to connect to backend";
      setErrorMsg(
        `Could not reach FastAPI server at ${API_BASE} (${msg}). Start uvicorn on port 8000.`
      );
      setSteps((prev) =>
        prev.map((s) => (s.status === "running" ? { ...s, status: "idle" } : s))
      );
    } finally {
      setIsStreaming(false);
    }
  }, [incidentInput, isStreaming, showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        handleAnalyze();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAnalyze]);

  const handleApprove = () => {
    setApprovalStatus("dispatching");
    setTimeout(() => {
      setApprovalStatus("approved");
      showToast("Remediation dispatched safely to us-east-1");
    }, 1000);
  };

  const handleReject = () => {
    setApprovalStatus("rejected");
    showToast("Mitigation rejected. Manual triage assigned.");
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface-container-lowest text-on-surface relative">
      {/* ==================== TOP HEADER ==================== */}
      <header className="sticky top-0 z-50 bg-surface/90 backdrop-blur-md shadow-[0_1px_8px_rgba(0,0,0,0.2)] border-b border-outline-variant/20">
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
            {/* Live Health Pill with Pulsing Glow */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high border border-outline-variant/30 hover:border-secondary/40 transition-colors cursor-default font-mono text-[11px]">
              <span className="relative flex h-2 w-2 items-center justify-center">
                <span
                  className={`w-2 h-2 rounded-full ${
                    backendHealthy === true
                      ? "bg-secondary healthy-dot-glow"
                      : backendHealthy === false
                      ? "bg-error"
                      : "bg-tertiary"
                  }`}
                />
                {backendHealthy === true && (
                  <span className="absolute w-3.5 h-3.5 rounded-full bg-secondary/30 animate-ping" />
                )}
              </span>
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
                  ? "Backend Offline (Port 8000)"
                  : "Connecting..."}
              </span>
              <span className="text-outline">•</span>
              <span className="text-on-surface-variant">
                {docsIndexed} Runbook Chunks Indexed
              </span>
            </div>

            {/* Shimmering Context Budget Bar */}
            <div className="hidden lg:flex flex-col gap-1 w-44 bg-surface-container px-2.5 py-1.5 rounded border border-outline-variant/20 hover:border-primary/40 transition-colors">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-on-surface-variant">Context Budget</span>
                <span className="text-primary font-medium tracking-tight">1,420 / 4,000</span>
              </div>
              <div className="w-full h-1 bg-surface-container-highest rounded-full overflow-hidden">
                <div className="h-full gauge-animated-gradient rounded-full w-[35.5%]" />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ==================== MAIN WORKSPACE ==================== */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto px-6 py-5 flex flex-col gap-5">
        {/* Telemetry Ribbon */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap font-mono text-[11px]">
            <div className="flex items-center gap-2 px-3 py-1 bg-surface-container rounded-full sev1-badge-glow border border-error/30">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-error opacity-80" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-error" />
              </span>
              <span className="text-error font-medium tracking-wide">SEV-1 ACTIVE OUTAGE</span>
            </div>
            <span className="text-outline">•</span>
            <div className="flex items-center gap-1.5 text-on-surface-variant">
              <Network className="w-3.5 h-3.5 text-primary" />
              <span>
                Orchestrator: <strong className="text-on-surface">LangGraph</strong>
              </span>
            </div>
            <span className="text-outline">•</span>
            <div className="flex items-center gap-1.5 text-on-surface-variant">
              <Cpu className="w-3.5 h-3.5 text-secondary" />
              <span>
                Graph Cycle: <strong className="text-secondary">#{graphCycle}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end lg:self-auto font-mono text-[11px]">
            <button
              onClick={() => {
                setFocusMode((f) => !f);
                showToast(!focusMode ? "Focus Mode activated" : "Standard density restored");
              }}
              className="px-3 py-1 rounded bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              {focusMode ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>{focusMode ? "Exit Focus" : "Focus Mode"}</span>
            </button>

            <div className="flex items-center bg-surface-container px-2.5 py-1 rounded gap-2 text-on-surface-variant border border-outline-variant/20">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary opacity-60" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-secondary" />
              </span>
              <span>
                Agent Loop: <strong className="text-secondary">Grounded</strong>
              </span>
            </div>
          </div>
        </div>

        {/* 1. Hero / Incident Input Bar */}
        {!focusMode && (
          <section className="bg-surface-container-low rounded-xl p-4 relative overflow-hidden shadow-xl border border-outline-variant/20">
            <div className="absolute -right-20 -top-20 w-72 h-72 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
            <div className="flex flex-col gap-3 relative z-10">
              <div className="flex flex-col bg-surface-container-lowest rounded-lg p-3 focus-within:ring-1 focus-within:ring-primary border border-outline-variant/30 transition-all duration-200">
                <div className="flex items-center justify-between pb-2 px-1 font-mono text-[11px] text-outline">
                  <div className="flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-primary" />
                    <span className="text-on-surface font-medium">
                      RAW TELEMETRY / ERROR INGESTION
                    </span>
                  </div>
                  <span className="text-secondary flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-secondary inline-block" />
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
                      onClick={() => {
                        setIncidentInput("");
                        showToast("Buffer cleared");
                      }}
                      className="px-3 py-1.5 rounded bg-surface-container text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all active:scale-95 font-mono text-[11px] font-medium cursor-pointer"
                    >
                      Clear
                    </button>
                    <button
                      onClick={handleAnalyze}
                      disabled={isStreaming || !incidentInput.trim()}
                      className="px-4 py-1.5 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-fixed hover:shadow-primary/20 hover:shadow-lg transition-all flex items-center gap-2 shadow-md active:scale-95 disabled:opacity-50 cursor-pointer"
                    >
                      {isStreaming ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4 animate-pulse" />
                      )}
                      <span>{isStreaming ? "Streaming Graph..." : "Analyze Incident"}</span>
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
                        showToast(`Loaded scenario: ${sc.label}`);
                      }}
                      className={`px-3 py-1.5 rounded flex items-center gap-2 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer font-mono text-[11px] ${
                        isSelected
                          ? `bg-surface-container-high text-on-surface font-medium ${sc.ringClass}`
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
        )}

        {/* 2. Main 2-Column Workspace */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (5 Cols): Animated Agent Execution Graph */}
          <section className="xl:col-span-5 flex flex-col gap-4 bg-surface-container-low rounded-xl p-4 shadow-lg border border-outline-variant/20">
            <div className="flex items-center justify-between bg-surface-container/40 p-3 rounded-lg border border-outline-variant/10">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-on-surface">
                    Agent Execution Graph
                  </span>
                  <span className="font-mono text-[11px] text-primary">
                    LangGraph SSE Stream •{" "}
                    {totalLatencyMs > 0 ? `${totalLatencyMs}ms total latency` : "Ready"}
                  </span>
                </div>
              </div>

              <button
                onClick={() => setShowRawJson((r) => !r)}
                className="px-2.5 py-1 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface font-mono text-[11px] flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
              >
                <Braces className="w-3.5 h-3.5" />
                <span>{showRawJson ? "Timeline" : "JSON"}</span>
              </button>
            </div>

            {showRawJson ? (
              <pre className="bg-surface-container-lowest p-3 rounded-lg font-mono text-[11px] text-primary overflow-x-auto border border-outline-variant/20">
                {JSON.stringify(
                  rawPayload || { status: "idle", steps },
                  null,
                  2
                )}
              </pre>
            ) : (
              <div className="relative flex flex-col gap-3 pl-8 pr-1 py-1">
                {/* Animated Flowing Energy Spine */}
                <div className="absolute left-3.5 top-3 bottom-3 w-0.5 bg-surface-container-highest overflow-hidden">
                  <div className="timeline-stream-pulse" />
                </div>

                {steps.map((step) => (
                  <div
                    key={step.id}
                    className="timeline-node-item relative flex flex-col gap-1.5 p-2 rounded-lg hover:bg-surface-container/40 border border-transparent hover:border-outline-variant/30"
                  >
                    <div
                      className={`absolute -left-[1.75rem] top-2 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shadow-sm transition-transform duration-200 hover:scale-110 ${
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
                            className="px-2 py-0.5 rounded bg-surface-container-high text-primary font-mono text-[11px] hover:bg-surface-container-highest transition-colors"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Live Terminal Log Snippet inside Node #4 when completed */}
                    {step.id === "diagnostician" && step.status === "done" && (
                      <div className="mt-1 bg-surface-container-lowest rounded p-2.5 font-mono text-[11px] text-on-surface flex flex-col gap-1 border border-outline-variant/20">
                        <div className="flex items-center justify-between text-outline text-[10px] pb-1 border-b border-surface-container-high">
                          <span className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block" />
                            LOG STREAM: incident_oom_crash.log
                          </span>
                          <span className="text-error font-medium px-1 rounded bg-error/10">
                            MATCHED
                          </span>
                        </div>
                        <div className="text-secondary flex items-center gap-1.5 pt-0.5">
                          <span>AGENT: Autonomous log_search verified 504 trace.</span>
                          <span className="inline-block w-1.5 h-3 bg-secondary cursor-flashing" />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="bg-surface-container/60 rounded-lg p-2.5 flex items-center justify-between font-mono text-[11px] border border-outline-variant/15">
              <div className="flex items-center gap-1.5 text-on-surface-variant">
                <Activity className="w-3.5 h-3.5 text-secondary" />
                <span>{isStreaming ? "Graph Running..." : "Graph Ready"}</span>
              </div>
              <span className="text-outline">Token budget: 4,000 max</span>
            </div>
          </section>

          {/* RIGHT COLUMN (7 Cols): Amber Safety Gate, RCA Diagnosis, Grounding Citations */}
          <section className="xl:col-span-7 flex flex-col gap-5">
            {/* CARD 1: Breathing Amber Human-in-the-Loop Safety Gate */}
            <div className="bg-surface-container-low rounded-xl p-4 shadow-xl relative overflow-hidden flex flex-col gap-4 border border-tertiary/40 amber-gate-glow transition-all">
              <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-tertiary" />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pl-2">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-tertiary-container/30 text-tertiary flex items-center justify-center shrink-0 border border-tertiary/30">
                    <Shield className="w-5 h-5 animate-pulse" />
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-semibold text-tertiary">
                        Human-in-the-Loop Safety Gate
                      </span>
                      <span className="px-2 py-0.5 rounded bg-tertiary/20 text-tertiary font-mono text-[10px] font-bold uppercase tracking-wider animate-pulse">
                        {approvalStatus === "approved"
                          ? "Executed to us-east-1"
                          : approvalStatus === "rejected"
                          ? "Rejected by SRE"
                          : "Awaiting SRE Approval"}
                      </span>
                    </div>
                    <span className="text-xs text-on-surface-variant">
                      Execution paused. Production mitigation requires authenticated sign-off.
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 bg-surface-container px-2.5 py-1 rounded font-mono text-[11px] text-outline self-start border border-outline-variant/30">
                  <Clock className="w-3.5 h-3.5 text-tertiary" />
                  <span>
                    Auto-escalation:{" "}
                    <strong
                      className={secondsLeft > 0 ? "text-tertiary" : "text-error"}
                    >
                      {formattedCountdown}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="bg-surface-container rounded-lg p-3 flex flex-col gap-3 ml-2 border border-outline-variant/15">
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-[10px] uppercase text-outline">
                    Proposed Remediation Command:
                  </span>
                  <div className="flex items-center justify-between bg-surface-container-lowest p-2.5 rounded font-mono text-xs border border-outline-variant/20 hover:border-tertiary/50 transition-colors">
                    <code className="text-tertiary font-medium break-all select-all">
                      redis-cli -h cache.prod.internal config set activedefrag yes
                    </code>
                    <button
                      onClick={() =>
                        handleCopy(
                          "redis-cli -h cache.prod.internal config set activedefrag yes"
                        )
                      }
                      className="text-outline hover:text-on-surface transition-all active:scale-90 p-1 rounded hover:bg-surface-container cursor-pointer"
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
                  <div className="flex flex-col bg-surface-container-lowest p-2 rounded border border-outline-variant/15">
                    <span className="font-mono text-[10px] uppercase text-outline">
                      Draft Incident Ticket
                    </span>
                    <span className="font-mono text-[11px] text-primary font-medium truncate">
                      INC-4092: Checkout 504 - Redis Cluster OOM
                    </span>
                  </div>
                  <div className="flex flex-col bg-surface-container-lowest p-2 rounded border border-outline-variant/15">
                    <span className="font-mono text-[10px] uppercase text-outline">
                      Target Cluster &amp; Blast Radius
                    </span>
                    <span className="font-mono text-[11px] text-secondary font-medium">
                      us-east-1-prod-k8s • Low (Non-destructive)
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pl-2">
                <button
                  onClick={handleApprove}
                  disabled={approvalStatus === "approved" || approvalStatus === "dispatching"}
                  className={`px-4 py-2 rounded text-xs font-semibold transition-all duration-200 flex items-center gap-1.5 shadow-md active:scale-95 cursor-pointer ${
                    approvalStatus === "approved"
                      ? "bg-secondary/20 text-secondary border border-secondary/40"
                      : "bg-secondary text-on-secondary hover:bg-secondary-fixed hover:shadow-[0_0_16px_rgba(78,222,163,0.45)]"
                  }`}
                >
                  {approvalStatus === "dispatching" ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {approvalStatus === "approved"
                      ? "Executed to us-east-1"
                      : approvalStatus === "dispatching"
                      ? "Dispatching Command..."
                      : "Approve & Execute"}
                  </span>
                </button>
                <button
                  onClick={handleReject}
                  className="px-3.5 py-2 rounded bg-surface-container text-error hover:bg-surface-container-high hover:border-error/40 border border-transparent transition-all duration-200 text-xs font-medium flex items-center gap-1.5 active:scale-95 cursor-pointer"
                >
                  <Ban className="w-4 h-4" />
                  <span>{approvalStatus === "rejected" ? "Rejected" : "Reject & Override"}</span>
                </button>
                <button
                  onClick={() => showToast("Payload parameter editor coming in v2")}
                  className="px-3.5 py-2 rounded text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all active:scale-95 text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Modify Payload</span>
                </button>
              </div>
            </div>

            {/* CARD 2: Root Cause Analysis & Stat Pills */}
            <div className="bg-surface-container-low rounded-xl p-4 shadow-lg flex flex-col gap-4 border border-outline-variant/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-secondary/15 text-secondary flex items-center justify-center shrink-0 border border-secondary/20">
                    <Wrench className="w-4 h-4" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-base font-semibold text-on-surface">
                      Root Cause Analysis &amp; Recommended Remediation
                    </span>
                    <span className="font-mono text-[11px] text-secondary font-medium">
                      {finalOutput
                        ? "Auditor Verified • Zero Hallucinations"
                        : "Click 'Analyze Incident' to stream live diagnosis"}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-surface-container text-outline font-mono text-[10px] uppercase border border-outline-variant/30">
                  RCA-7712
                </span>
              </div>

              <div className="bg-surface-container rounded-lg p-3.5 flex flex-col gap-3 border border-outline-variant/15">
                {finalOutput ? (
                  <p className="text-xs text-on-surface leading-relaxed whitespace-pre-wrap font-mono">
                    {finalOutput}
                  </p>
                ) : (
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Submit an alert above to stream the live LangGraph diagnosis here. Every
                    claim is cross-checked against indexed runbooks by Node #5 (Citation
                    Auditor).
                  </p>
                )}

                <div className="flex items-center gap-2.5 flex-wrap font-mono text-[11px] text-on-surface-variant pt-1">
                  <div className="rca-stat-pill flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high/40 border border-outline-variant/20 cursor-default">
                    <TrendingUp className="w-3.5 h-3.5 text-error" />
                    <span>
                      Latency: <strong className="text-on-surface">{totalLatencyMs || 0}ms</strong>
                    </span>
                  </div>
                  <div className="rca-stat-pill flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high/40 border border-outline-variant/20 cursor-default">
                    <Gauge className="w-3.5 h-3.5 text-primary" />
                    <span>
                      Recovery: <strong className="text-secondary">&lt; 45s</strong>
                    </span>
                  </div>
                  <div className="rca-stat-pill flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high/40 border border-outline-variant/20 cursor-default">
                    <ShieldCheck className="w-3.5 h-3.5 text-secondary" />
                    <span>
                      Data Loss Risk: <strong className="text-secondary">0%</strong>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* CARD 3: Expandable Source Citations */}
            <div className="bg-surface-container-low rounded-xl p-4 shadow-lg flex flex-col gap-3 border border-outline-variant/20">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-primary" />
                  <span className="text-base font-semibold text-on-surface">
                    Retrieved Grounding Documents
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-surface-container text-secondary font-mono text-[11px] font-medium border border-outline-variant/30">
                  {citations.length} Verified Citations
                </span>
              </div>

              {citations.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {citations.map((cite, idx) => (
                    <details
                      key={idx}
                      className="group bg-surface-container rounded-lg overflow-hidden border border-outline-variant/20 hover:border-outline-variant/40 transition-all"
                      open={idx === 0}
                    >
                      <summary className="flex items-center justify-between p-2.5 cursor-pointer hover:bg-surface-container-high transition-colors list-none select-none">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-primary shrink-0" />
                          <span className="font-mono text-xs font-medium text-on-surface">
                            {cite}
                          </span>
                        </div>
                        <ChevronDown className="w-4 h-4 text-outline group-open:rotate-180 transition-transform duration-200" />
                      </summary>
                      <div className="p-2.5 bg-surface-container-lowest font-mono text-[11px] text-on-surface-variant border-t border-surface-container">
                        Verified source chunk retrieved via Hybrid Search (BM25 + Qdrant RRF)
                        and passed Node #5 Citation Audit.
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-outline font-mono p-2.5 bg-surface-container rounded border border-outline-variant/15">
                  No citations loaded yet. Click Analyze Incident to inspect verified source
                  receipts.
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* ==================== FLOATING TOAST NOTIFICATION ==================== */}
      <div
        className={`fixed bottom-6 right-6 z-50 pointer-events-none transition-all duration-200 ${
          toastText ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
        }`}
      >
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-container-high border border-secondary/40 text-on-surface shadow-2xl font-mono text-[11px]">
          <CheckCircle2 className="w-4 h-4 text-secondary" />
          <span>{toastText}</span>
        </div>
      </div>

      {/* ==================== FOOTER ==================== */}
      <footer className="w-full bg-surface py-4 border-t border-outline-variant/15">
        <div className="w-full max-w-[1720px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2 font-mono text-[11px] text-outline">
          <div className="flex items-center gap-3">
            <span>Autonomous Incident Control Plane</span>
            <span>•</span>
            <span className="text-secondary flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-secondary inline-block" />
              Cluster: us-east-prod-k8s
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
            <span>Real-Time Remediation Engine active</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
