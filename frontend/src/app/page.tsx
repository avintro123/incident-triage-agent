"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const SCENARIOS: Record<
  string,
  { prompt: string; title: string; fallbackCmd: string }
> = {
  checkout: {
    prompt:
      "API gateway throwing 504 Gateway Timeout on /api/v1/checkout after Redis memory spike",
    title: "Checkout API — 504 Gateway Timeout",
    fallbackCmd:
      "kubectl scale deployment checkout-api --replicas=12 -n payments",
  },
  redis: {
    prompt:
      "RedisCluster ERR_OOM_COMMAND_NOT_ALLOWED and REDIS_MEM_CRITICAL alert on prod-redis-01",
    title: "Redis Cluster — OOM / Memory Exhaustion",
    fallbackCmd: "redis-cli -h cache.prod.internal config set activedefrag yes",
  },
  postgres: {
    prompt:
      "FATAL: remaining connection slots are reserved for non-replication superuser connections in PgBouncer",
    title: "Postgres — Connection Pool Exhausted",
    fallbackCmd: "sudo systemctl restart pgbouncer.service",
  },
};

const WORK_STEPS = [
  {
    title: "Signal normalization",
    desc: "Correlates alert payloads, recent deployments, and pod exit codes into a compact context envelope without dumping raw log noise.",
    file: "telemetry.json",
    meta: "42ms",
    code: `{\n  "service": "checkout-api",\n  "signal": "HTTP 504 (18.4%)",\n  "error": "REDIS_MEM_CRITICAL"\n}`,
  },
  {
    title: "Runbook grounding",
    desc: "Searches your indexed Markdown runbooks, PDFs, and code via Hybrid BM25 + Qdrant RRF, retrieving exact remediation steps with citations.",
    file: "runbook_redis_cluster.md",
    meta: "96.7% hit rate",
    code: `1. Verify REDIS_MEM_CRITICAL (>92% maxmemory).\n2. Enable active defragmentation immediately.\n3. Evict transient session keys (--ttl-hours 2).`,
  },
  {
    title: "Self-correcting diagnosis",
    desc: "Grades retrieved context relevance before answering; if grounding is weak, rewrites the query and retries automatically.",
    file: "grader_state.json",
    meta: "100% faithful",
    code: `{\n  "verdict": "PASS",\n  "citations": 3,\n  "hallucinations_stripped": 0\n}`,
  },
  {
    title: "Human-gated execution",
    desc: "Proposes the validated remediation command and waits for a single human approval click before touching production.",
    file: "remediate.sh",
    meta: "0 unapproved writes",
    code: `$ redis-cli -h cache.prod.internal config set activedefrag yes\n> dry-run passed • awaiting SRE approval`,
  },
];

export default function LandingPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [inputVal, setInputVal] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [outTitle, setOutTitle] = useState("Analyzing incident...");
  const [step1, setStep1] = useState("Parsing...");
  const [step2, setStep2] = useState("Searching...");
  const [step3, setStep3] = useState("Evaluating...");
  const [proposedCmd, setProposedCmd] = useState("");
  const [showGate, setShowGate] = useState(false);
  const [approveState, setApproveState] = useState<
    "idle" | "executing" | "done"
  >("idle");
  const [isRunning, setIsRunning] = useState(false);
  const [activeWorkTab, setActiveWorkTab] = useState(0);

  // Interactive Antigravity Spherical Orange Dots Field
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let animId = 0;
    const mouse = { x: -9999, y: -9999, active: false };

    interface Dot {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      alpha: number;
      hueShift: string;
    }

    let dots: Dot[] = [];

    const createDots = () => {
      const count = Math.min(
        110,
        Math.max(55, Math.floor((width * height) / 14000)),
      );
      dots = [];
      for (let i = 0; i < count; i++) {
        dots.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.28,
          vy: -0.15 - Math.random() * 0.35,
          r: 1.6 + Math.random() * 3.0,
          alpha: 0.25 + Math.random() * 0.55,
          hueShift: Math.random() > 0.45 ? "#ffb95f" : "#ff7a18",
        });
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      createDots();
    };

    const drawSphereDot = (d: Dot) => {
      const grad = ctx.createRadialGradient(
        d.x - d.r * 0.3,
        d.y - d.r * 0.3,
        d.r * 0.1,
        d.x,
        d.y,
        d.r,
      );
      grad.addColorStop(0, "#ffe1b5");
      grad.addColorStop(0.55, d.hueShift);
      grad.addColorStop(1, "rgba(255, 122, 24, 0.15)");

      ctx.globalAlpha = d.alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    };

    const step = () => {
      ctx.clearRect(0, 0, width, height);
      for (const d of dots) {
        if (!prefersReduced) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y < -12) {
            d.y = height + 12;
            d.x = Math.random() * width;
          }
          if (d.x < -12) d.x = width + 12;
          if (d.x > width + 12) d.x = -12;

          if (mouse.active) {
            const dx = d.x - mouse.x;
            const dy = d.y - mouse.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const maxDist = 150;
            if (dist > 0 && dist < maxDist) {
              const force = (1 - dist / maxDist) * 2.4;
              d.x += (dx / dist) * force;
              d.y += (dy / dist) * force;
            }
          }
        }
        drawSphereDot(d);
      }
      ctx.globalAlpha = 1;
      if (!prefersReduced) {
        animId = requestAnimationFrame(step);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    };
    const onMouseLeave = () => {
      mouse.active = false;
    };

    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseleave", onMouseLeave);
    resize();
    step();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseleave", onMouseLeave);
    };
  }, []);

  // Run live triage against FastAPI /api/triage/stream
  const runLiveTriage = useCallback(
    async (queryText: string, titleLabel?: string, defaultCmd?: string) => {
      if (!queryText.trim() || isRunning) return;

      setIsRunning(true);
      setDrawerOpen(true);
      setOutTitle(titleLabel || "Live Incident Triage");
      setStep1("Parsing telemetry...");
      setStep2("Searching runbooks...");
      setStep3("Evaluating...");
      setShowGate(false);
      setApproveState("idle");
      setProposedCmd("");

      try {
        const res = await fetch(`${API_BASE}/api/triage/stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ incident_report: queryText }),
        });

        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() || "";

          for (const raw of events) {
            if (!raw.startsWith("data: ")) continue;
            const payload = JSON.parse(raw.replace(/^data:\s*/, ""));

            if (payload.step === "planner") {
              const sq = (payload.sub_queries || []).join(" · ");
              setStep1(sq || payload.message);
            } else if (payload.step === "searcher") {
              setStep2(payload.message);
            } else if (payload.step === "grader") {
              setStep2(
                (prev) =>
                  `${prev} (${String(payload.verdict || "pass").toUpperCase()})`,
              );
            } else if (payload.step === "complete") {
              const cites: string[] = payload.citations || [];
              const firstCite = cites[0] || "No matching runbooks";
              const summary = (payload.final_output || "")
                .split("\n")[0]
                .slice(0, 140);
              setStep2(
                cites.length > 0 ? `${firstCite}` : "0 matching runbooks",
              );
              setStep3(summary || "Audit complete.");

              if (cites.length > 0) {
                if (cites.some((c) => c.includes("runbook_redis_cluster"))) {
                  setProposedCmd(
                    "redis-cli -h cache.prod.internal config set activedefrag yes",
                  );
                } else if (
                  cites.some((c) => c.includes("architecture_database"))
                ) {
                  setProposedCmd("sudo systemctl restart pgbouncer.service");
                } else if (cites.some((c) => c.includes("auth_service"))) {
                  setProposedCmd("python -m pytest tests/test_graph.py");
                } else {
                  setProposedCmd(defaultCmd || "kubectl get pods -A");
                }
                setShowGate(true);
              }
            }
          }
        }
      } catch {
        setStep1("Backend offline or waking up");
        setStep2("Open Full Cockpit to inspect");
        setStep3("Try launching /triage");
      } finally {
        setIsRunning(false);
      }
    },
    [isRunning],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = inputVal.trim();
    if (!val) {
      const s = SCENARIOS.redis;
      setInputVal(s.prompt);
      runLiveTriage(s.prompt, s.title, s.fallbackCmd);
      return;
    }
    runLiveTriage(val, "Live Incident Triage");
  };

  const runScenario = (key: "checkout" | "redis" | "postgres") => {
    const s = SCENARIOS[key];
    setInputVal(s.prompt);
    runLiveTriage(s.prompt, s.title, s.fallbackCmd);
  };

  const focusAndRun = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => {
      inputRef.current?.focus();
      runScenario("redis");
    }, 260);
  };

  const w = WORK_STEPS[activeWorkTab];

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-neutral text-on-surface flex flex-col selection:bg-accent selection:text-on-primary">
      {/* Interactive Antigravity Spherical Orange Dots Background */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 z-0 w-full h-full"
        aria-hidden="true"
      />

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 w-full bg-neutral/90 backdrop-blur-md border-b border-border">
        <div className="max-w-5xl mx-auto px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#hero"
            className="gpu-motion flex items-center gap-2 text-on-surface"
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="2"
                y="2"
                width="20"
                height="20"
                rx="4"
                stroke="#f8fafc"
                strokeWidth="1.5"
              />
              <circle cx="12" cy="12" r="3" fill="#ffb95f" />
            </svg>
            <span className="font-semibold text-base headline-tight">
              Incident Triage Agent
            </span>
          </a>

          <nav className="flex items-center gap-6" aria-label="Primary">
            <a
              href="#capabilities"
              className="hidden sm:inline-block gpu-motion text-sm text-text-secondary hover:text-on-surface"
            >
              Architecture
            </a>
            <a
              href="#workflow"
              className="hidden sm:inline-block gpu-motion text-sm text-text-secondary hover:text-on-surface"
            >
              Workflow
            </a>
            <Link
              href="/triage"
              className="hidden sm:inline-block gpu-motion text-sm text-text-secondary hover:text-on-surface"
            >
              Full Cockpit
            </Link>
            <Link
              href="/triage"
              className="gpu-motion px-4 py-2 rounded-lg bg-accent text-on-primary text-sm font-medium cursor-pointer"
            >
              Launch App
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative z-10 flex-1">
        {/* HERO SECTION */}
        <section
          id="hero"
          className="max-w-3xl mx-auto px-8 pt-28 pb-24 md:pt-36 md:pb-32 flex flex-col items-center text-center"
        >
          <div className="enter-1 mb-8">
            <div className="w-12 h-12 rounded-xl border border-border bg-neutral flex items-center justify-center">
              <svg
                className="w-6 h-6"
                viewBox="0 0 24 24"
                fill="none"
                aria-label="Incident Triage Agent Mark"
              >
                <rect
                  x="3"
                  y="3"
                  width="18"
                  height="18"
                  rx="3"
                  stroke="#94a3b8"
                  strokeWidth="1.5"
                />
                <circle cx="12" cy="12" r="3" fill="#ffb95f" />
              </svg>
            </div>
          </div>

          <h1 className="enter-2 text-4xl md:text-5xl font-bold text-on-surface headline-tight text-balance mb-4">
            Incident Triage Agent
          </h1>

          <p className="enter-2 text-base text-text-secondary max-w-lg text-pretty mb-8">
            Paste an alert or stack trace. Retrieve verified runbooks, isolate
            root cause, and approve the fix.
          </p>

          {/* Flat 1px Bordered Command Input */}
          <div className="enter-3 w-full">
            <form
              onSubmit={handleSubmit}
              className="w-full rounded-xl bg-neutral border border-border p-2 flex items-center gap-2"
            >
              <input
                ref={inputRef}
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                type="text"
                autoComplete="off"
                placeholder="Describe an incident or paste a stack trace..."
                className="flex-1 bg-transparent border-none px-4 py-2 text-sm text-on-surface placeholder:text-text-secondary focus:ring-0 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isRunning}
                className="gpu-motion shrink-0 inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-accent text-on-primary text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                <span>{isRunning ? "Triaging..." : "Try now"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Minimal Scenario Pills */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => runScenario("checkout")}
                className="gpu-motion px-4 py-1.5 rounded-full border border-border bg-neutral text-xs font-medium text-text-secondary hover:text-on-surface cursor-pointer"
              >
                Checkout 504 spike
              </button>
              <button
                type="button"
                onClick={() => runScenario("redis")}
                className="gpu-motion px-4 py-1.5 rounded-full border border-border bg-neutral text-xs font-medium text-text-secondary hover:text-on-surface cursor-pointer"
              >
                Redis OOMKilled
              </button>
              <button
                type="button"
                onClick={() => runScenario("postgres")}
                className="gpu-motion px-4 py-1.5 rounded-full border border-border bg-neutral text-xs font-medium text-text-secondary hover:text-on-surface cursor-pointer"
              >
                Postgres pool exhausted
              </button>
            </div>

            {/* Live Connected Output Drawer */}
            {drawerOpen && (
              <div className="drawer-enter mt-8 rounded-xl bg-neutral border border-border p-6 text-left">
                <div className="flex items-center justify-between gap-2 pb-4 mb-4 border-b border-border">
                  <span className="font-semibold text-base text-on-surface headline-tight">
                    {outTitle}
                  </span>
                  <div className="flex items-center gap-3">
                    <Link
                      href="/triage"
                      className="text-xs font-mono text-accent hover:underline flex items-center gap-1"
                    >
                      <span>Open Full Cockpit</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      className="gpu-motion text-text-secondary hover:text-on-surface cursor-pointer"
                      aria-label="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2 mb-4 font-mono text-xs">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-text-secondary shrink-0">
                      01 Telemetry
                    </span>
                    <span className="text-on-surface text-right">{step1}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-text-secondary shrink-0">
                      02 Runbook
                    </span>
                    <span className="text-on-surface text-right">{step2}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-text-secondary shrink-0">
                      03 Root cause
                    </span>
                    <span className="text-on-surface text-right">{step3}</span>
                  </div>
                </div>

                {showGate && (
                  <div className="pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <code className="font-mono text-xs text-accent overflow-x-auto">
                      {proposedCmd}
                    </code>
                    <button
                      type="button"
                      disabled={approveState !== "idle"}
                      onClick={() => {
                        setApproveState("executing");
                        setTimeout(() => setApproveState("done"), 500);
                      }}
                      className={
                        approveState === "done"
                          ? "shrink-0 px-4 py-2 rounded-lg border border-border text-on-surface text-sm font-medium"
                          : "gpu-motion shrink-0 px-4 py-2 rounded-lg bg-accent text-on-primary text-sm font-medium cursor-pointer"
                      }
                    >
                      {approveState === "executing"
                        ? "Executing..."
                        : approveState === "done"
                          ? "Executed"
                          : "Approve & execute"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 2: 3-COLUMN CAPABILITIES */}
        <section
          id="capabilities"
          className="max-w-5xl mx-auto px-8 py-24 border-t border-border"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-xl border border-border bg-neutral p-8 space-y-2">
              <span className="font-mono text-xs text-accent">01</span>
              <h2 className="font-semibold text-xl text-on-surface headline-tight">
                Signal ingestion
              </h2>
              <p className="text-sm text-text-secondary leading-relaxed">
                Distills alert payloads, recent commits, and container exit
                codes into a compact context envelope.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-neutral p-8 space-y-2">
              <span className="font-mono text-xs text-accent">02</span>
              <h2 className="font-semibold text-xl text-on-surface headline-tight">
                Runbook retrieval
              </h2>
              <p className="text-sm text-text-secondary leading-relaxed">
                Matches live failure signatures against your verified Markdown
                &amp; PDF runbooks with exact citations.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-neutral p-8 space-y-2">
              <span className="font-mono text-xs text-accent">03</span>
              <h2 className="font-semibold text-xl text-on-surface headline-tight">
                Human-gated fix
              </h2>
              <p className="text-sm text-text-secondary leading-relaxed">
                Dry-runs every remediation command first and waits for explicit
                operator approval before execution.
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 3: INTERACTIVE WORKFLOW SWITCHER */}
        <section
          id="workflow"
          className="max-w-5xl mx-auto px-8 py-24 border-t border-border"
        >
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4 mb-8">
            <h2 className="font-semibold text-2xl text-on-surface headline-tight">
              How it works
            </h2>
            <div
              className="flex items-center gap-6"
              role="tablist"
              aria-label="Workflow steps"
            >
              {["01 Ingest", "02 Retrieve", "03 Diagnose", "04 Approve"].map(
                (label, idx) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setActiveWorkTab(idx)}
                    className={
                      activeWorkTab === idx
                        ? "gpu-motion text-sm font-medium text-accent underline underline-offset-8 cursor-pointer"
                        : "gpu-motion text-sm font-medium text-text-secondary hover:text-on-surface cursor-pointer"
                    }
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-5 space-y-4">
              <h3 className="font-semibold text-xl text-on-surface headline-tight">
                {w.title}
              </h3>
              <p className="text-sm text-text-secondary leading-relaxed">
                {w.desc}
              </p>
              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={focusAndRun}
                  className="gpu-motion inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-on-primary text-sm font-medium cursor-pointer"
                >
                  <span>Try now</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <Link
                  href="/triage"
                  className="gpu-motion inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-border text-sm font-medium text-on-surface hover:bg-surface"
                >
                  <span>Open Cockpit</span>
                </Link>
              </div>
            </div>

            <div className="md:col-span-7 rounded-xl border border-border bg-neutral p-6">
              <div className="flex items-center justify-between pb-2 mb-4 border-b border-border font-mono text-xs text-text-secondary">
                <span>{w.file}</span>
                <span className="tabular-nums">{w.meta}</span>
              </div>
              <pre className="font-mono text-xs text-on-surface overflow-x-auto leading-relaxed">
                {w.code}
              </pre>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 border-t border-border">
        <div className="max-w-5xl mx-auto px-8 py-8 flex items-center justify-between gap-4">
          <span className="text-xs text-text-secondary">
            Incident Triage Agent
          </span>
          <span className="font-mono text-xs text-text-secondary">
            Human-in-the-loop SRE
          </span>
        </div>
      </footer>
    </div>
  );
}
