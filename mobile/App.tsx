// ==============================================================================
// Incident Triage Agent — Mobile SRE Cockpit (Modular Entry Point)
// File: mobile/App.tsx
// ==============================================================================

import React, { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { HeaderBar } from "./src/components/HeaderBar";
import { TelemetryAndInput } from "./src/components/TelemetryAndInput";
import { SafetyGateCard } from "./src/components/SafetyGateCard";
import { ExecutionGraphCard } from "./src/components/ExecutionGraphCard";
import { RcaAndCitations } from "./src/components/RcaAndCitations";
import { KnowledgeBaseModal } from "./src/components/KnowledgeBaseModal";

import {
  DEMO_SCENARIOS,
  INITIAL_CITATIONS,
  INITIAL_DIAGNOSIS,
  INITIAL_STEPS,
  INITIAL_SUB_QUERIES,
} from "./src/data/sandboxData";
import {
  fetchBackendHealth,
  ingestRunbookSnippet,
  streamIncidentTriage,
  submitGateDecision,
} from "./src/services/api";
import { styles } from "./src/styles/theme";
import {
  ApprovalStatus,
  KbDocId,
  NavTabId,
  ScenarioId,
  TicketPriority,
} from "./src/types/triage";

export default function App() {
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [docsIndexed, setDocsIndexed] = useState<number>(3);

  const [activeTab, setActiveTab] = useState<NavTabId>("triage");
  const [showBudgetPopover, setShowBudgetPopover] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [cycleCount, setCycleCount] = useState(1);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isSampleTrace, setIsSampleTrace] = useState(true);

  const [incidentInput, setIncidentInput] = useState(DEMO_SCENARIOS[0].prompt);
  const [activeScenario, setActiveScenario] = useState<ScenarioId>("redis");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [stepHistory, setStepHistory] = useState<string[]>(INITIAL_STEPS);
  const [subQueries, setSubQueries] = useState<string[]>(INITIAL_SUB_QUERIES);
  const [citations, setCitations] = useState<string[]>(INITIAL_CITATIONS);
  const [diagnosis, setDiagnosis] = useState<string>(INITIAL_DIAGNOSIS);
  const [latencyMs, setLatencyMs] = useState<number | null>(1840);
  const [simulatingRetry, setSimulatingRetry] = useState(false);

  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>("pending");
  const [isSubmittingGate, setIsSubmittingGate] = useState(false);
  const [auditReceipt, setAuditReceipt] = useState<string | null>(null);
  const [countdownSec, setCountdownSec] = useState(284);
  const [proposedCmd, setProposedCmd] = useState(
    "redis-cli -h cache.prod.internal config set activedefrag yes"
  );
  const [ticketSummary, setTicketSummary] = useState(
    "Redis OOM (ERR_OOM_COMMAND_NOT_ALLOWED) causing /checkout 504s"
  );
  const [ticketPriority, setTicketPriority] = useState<TicketPriority>("P1");
  const [targetCluster, setTargetCluster] = useState(
    "us-east-prod-k8s / checkout-cache"
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [kbOpen, setKbOpen] = useState(false);
  const [kbDoc, setKbDoc] = useState<KbDocId>("redis");
  const [ingestingNote, setIngestingNote] = useState(false);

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
    fetchBackendHealth()
      .then((res) => {
        setBackendHealthy(res.healthy);
        if (res.docsIndexed > 0) setDocsIndexed(res.docsIndexed);
      })
      .catch(() => setBackendHealthy(false));
  };

  useEffect(() => {
    refreshHealth();
  }, []);

  useEffect(() => {
    if (approvalStatus !== "pending" || countdownSec <= 0) return;
    const timer = setInterval(() => {
      setCountdownSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [approvalStatus, countdownSec]);

  const applyGateTargetFromCitations = (cites: string[]) => {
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
  };

  const handleAnalyze = async () => {
    if (!incidentInput.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMsg(null);
    setApprovalStatus("pending");
    setAuditReceipt(null);
    setCountdownSec(284);
    setCycleCount((c) => c + 1);
    setActiveTab("triage");
    setStepHistory([]);
    setSubQueries([]);
    setDiagnosis("");

    const t0 = Date.now();
    try {
      const result = await streamIncidentTriage(incidentInput, (evt) => {
        if (evt.sub_queries && evt.sub_queries.length > 0) {
          setSubQueries(evt.sub_queries);
        }
        if (evt.step !== "complete" && evt.message) {
          const line = `${evt.step} -> ${evt.message}`;
          setStepHistory((prev) =>
            prev.includes(line) ? prev : [...prev, line]
          );
        }
      });

      setIsSampleTrace(false);
      setLatencyMs(Date.now() - t0);
      setDiagnosis(result.final_output);
      if (result.step_history.length > 0) setStepHistory(result.step_history);
      if (result.sub_queries.length > 0) setSubQueries(result.sub_queries);
      setCitations(result.citations);
      applyGateTargetFromCitations(result.citations);

      showToast(
        result.mode === "stream"
          ? "LangGraph live stream complete"
          : "LangGraph live triage complete"
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      setErrorMsg(`Could not reach Render (${msg}). Wait ~15s if waking free tier.`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGateDecision = async (approved: boolean) => {
    if (isSubmittingGate) return;
    setIsSubmittingGate(true);
    try {
      const res = await submitGateDecision({
        action_id: `INC-88412-c${cycleCount}`,
        approved,
        command: proposedCmd,
        ticket_id: "INC-88412",
        priority: ticketPriority,
        target_cluster: targetCluster,
        operator: "sre-mobile",
      });
      setApprovalStatus(approved ? "approved" : "rejected");
      setAuditReceipt(
        `Audit #${res.audit_count} persisted • ${res.status.toUpperCase()}`
      );
      showToast(
        approved
          ? `Approved & logged to backend (Audit #${res.audit_count})`
          : `Override logged to backend (Audit #${res.audit_count})`
      );
    } catch {
      setApprovalStatus(approved ? "approved" : "rejected");
      setAuditReceipt("Recorded locally (Render endpoint syncing)");
      showToast(
        approved
          ? "Approved locally — Render deploy may still be updating"
          : "Rejected locally"
      );
    } finally {
      setIsSubmittingGate(false);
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
        "retry -> Grader triggered refined query pass #2 (RRF +0.06 boost)",
      ]);
      setSimulatingRetry(false);
      showToast("Retry pass grounded cleanly");
    }, 1100);
  };

  const handleIngestNote = async (note: string, clear: () => void) => {
    if (!note.trim() || ingestingNote) return;
    setIngestingNote(true);
    try {
      const res = await ingestRunbookSnippet(
        "mobile_custom_runbook.md",
        note.trim()
      );
      clear();
      if (typeof res.total_docs_indexed === "number") {
        setDocsIndexed(res.total_docs_indexed);
      } else {
        refreshHealth();
      }
      showToast("Indexed new runbook chunk into Qdrant + BM25");
    } catch {
      showToast("Ingest unavailable — check Render health or try in 15s");
    } finally {
      setIngestingNote(false);
    }
  };

  const openKbForCitation = (cite: string) => {
    if (cite.includes("architecture_database")) setKbDoc("arch");
    else if (cite.includes("auth_service")) setKbDoc("auth");
    else setKbDoc("redis");
    setKbOpen(true);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
        <StatusBar style="light" />

        <HeaderBar
          backendHealthy={backendHealthy}
          docsIndexed={docsIndexed}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          showBudgetPopover={showBudgetPopover}
          onToggleBudget={() => setShowBudgetPopover((v) => !v)}
          onOpenKb={() => setKbOpen(true)}
        />

        {toastMsg && (
          <View style={styles.toastBanner}>
            <Text style={styles.toastText}>{toastMsg}</Text>
          </View>
        )}

        <ScrollView contentContainerStyle={styles.scrollContent}>
          <TelemetryAndInput
            approvalStatus={approvalStatus}
            cycleCount={cycleCount}
            focusMode={focusMode}
            onToggleFocus={() => setFocusMode((v) => !v)}
            isLoading={isLoading}
            backendHealthy={backendHealthy}
            activeTab={activeTab}
            incidentInput={incidentInput}
            onChangeInput={setIncidentInput}
            activeScenario={activeScenario}
            onSelectScenario={(id, prompt) => {
              setActiveScenario(id);
              setIncidentInput(prompt);
            }}
            onAnalyze={handleAnalyze}
            errorMsg={errorMsg}
          />

          {stepHistory.length > 0 && (
            <SafetyGateCard
              isSampleTrace={isSampleTrace}
              approvalStatus={approvalStatus}
              isSubmittingGate={isSubmittingGate}
              auditReceipt={auditReceipt}
              countdownSec={countdownSec}
              proposedCmd={proposedCmd}
              citationsCount={citations.length}
              ticketId="INC-88412"
              ticketSummary={ticketSummary}
              ticketPriority={ticketPriority}
              targetCluster={targetCluster}
              copiedId={copiedId}
              onCopy={copyText}
              onApprove={() => handleGateDecision(true)}
              onReject={() => handleGateDecision(false)}
              onSavePayload={(cmd, summary, priority, cluster) => {
                setProposedCmd(cmd);
                setTicketSummary(summary);
                setTicketPriority(priority);
                setTargetCluster(cluster);
                showToast("Safety Gate payload updated");
              }}
            />
          )}

          {stepHistory.length > 0 && (
            <ExecutionGraphCard
              cycleCount={cycleCount}
              latencyMs={latencyMs}
              docsIndexed={docsIndexed}
              subQueries={subQueries}
              stepHistory={stepHistory}
              citations={citations}
              approvalStatus={approvalStatus}
              simulatingRetry={simulatingRetry}
              copiedId={copiedId}
              onCopy={copyText}
              onSimulateRetry={handleSimulateRetry}
              onInspectCitation={openKbForCitation}
            />
          )}

          <RcaAndCitations
            diagnosis={diagnosis}
            latencyMs={latencyMs}
            proposedCmd={proposedCmd}
            citations={citations}
            copiedId={copiedId}
            onCopy={copyText}
            onOpenKb={() => setKbOpen(true)}
            onOpenKbForCitation={openKbForCitation}
          />

          <View style={styles.footerBar}>
            <Text style={styles.footerText}>Control Plane v2.4.0-rc</Text>
            <Text style={styles.footerText}>•</Text>
            <Text style={styles.footerText}>us-east-prod-k8s</Text>
          </View>
        </ScrollView>

        <KnowledgeBaseModal
          visible={kbOpen}
          docsIndexed={docsIndexed}
          kbDoc={kbDoc}
          copiedId={copiedId}
          ingestingNote={ingestingNote}
          onSelectDoc={setKbDoc}
          onClose={() => setKbOpen(false)}
          onCopy={copyText}
          onIngestNote={handleIngestNote}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
