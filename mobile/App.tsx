// ==============================================================================
// Mobile Step 3: Incident Input Card, Demo Pills & Live API Call
// File: mobile/App.tsx
//
// WHAT WAS ADDED IN STEP 3:
// 1. DEMO_SCENARIOS: 3 one-tap alert presets (Redis, PgBouncer, Auth).
// 2. <TextInput> + Clear button so you can type or clear an incident alert.
// 3. `handleAnalyze()`: Sends your alert to Render (`/api/triage/diagnose`)
//    and displays the verified diagnosis right on your phone!
// ==============================================================================

import React, { useState, useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

const API_BASE = "https://incident-triage-backend.onrender.com";

// 3 realistic one-tap outage presets
const DEMO_SCENARIOS = [
  {
    id: "redis",
    label: "Redis OOM 504",
    color: "#ffb4ab",
    prompt:
      "CRITICAL: ERR_OOM_COMMAND_NOT_ALLOWED and REDIS_MEM_CRITICAL on prod-redis-01 (504 Gateway Timeout on /api/v1/checkout)",
  },
  {
    id: "pgbouncer",
    label: "PgBouncer Pool",
    color: "#ffb95f",
    prompt:
      "FATAL: remaining connection slots are reserved for non-replication superuser connections in PgBouncer",
  },
  {
    id: "auth",
    label: "Auth Timeout",
    color: "#89ceff",
    prompt:
      "ERROR [auth-service] ConnectionError: REDIS_CONNECTION_REFUSED_EXHAUSTED in TokenManager get_session",
  },
];

export default function App() {
  // Health state (from Step 2)
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [docsIndexed, setDocsIndexed] = useState<number>(0);

  // Input & API call state (Step 3)
  const [incidentInput, setIncidentInput] = useState(DEMO_SCENARIOS[0].prompt);
  const [activeScenario, setActiveScenario] = useState("redis");
  const [isLoading, setIsLoading] = useState(false);
  const [diagnosis, setDiagnosis] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Execution Trace & Citations state (Step 4)
  const [stepHistory, setStepHistory] = useState<string[]>([]);
  const [subQueries, setSubQueries] = useState<string[]>([]);
  const [citations, setCitations] = useState<string[]>([]);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  // Human-in-the-Loop Safety Gate + Tap-to-Copy state (new in Step 5)
  const [approvalStatus, setApprovalStatus] = useState<
    "pending" | "approved" | "rejected"
  >("pending");
  const [proposedCmd, setProposedCmd] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    fetch(`${API_BASE}/api/health`)
      .then((res) => res.json())
      .then((data) => {
        setBackendHealthy(data.status === "healthy");
        setDocsIndexed(data.docs_indexed ?? 0);
      })
      .catch(() => setBackendHealthy(false));
  }, []);

  // Sends the alert text to our Python LangGraph backend
  const handleAnalyze = async () => {
    if (!incidentInput.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMsg(null);
    setDiagnosis("");
    setStepHistory([]);
    setSubQueries([]);
    setCitations([]);
    setLatencyMs(null);
    setApprovalStatus("pending");
    setProposedCmd("");
    setCopied(false);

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
      setLatencyMs(Date.now() - t0);
      setDiagnosis(data.final_output || "No diagnosis returned.");
      setStepHistory(data.step_history || []);
      setSubQueries(data.sub_queries || []);
      setCitations(cites);

      if (cites.length === 0) {
        setProposedCmd("No remediation proposed — 0 matching runbooks found");
      } else if (cites[0]?.includes("architecture_database")) {
        setProposedCmd("sudo systemctl restart pgbouncer.service");
      } else if (cites[0]?.includes("auth_service")) {
        setProposedCmd("python -m pytest tests/test_graph.py");
      } else {
        setProposedCmd("redis-cli -h cache.prod.internal config set activedefrag yes");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      setErrorMsg(`Could not reach Render (${msg}). Try again in 15s.`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* STEP 2: HEADER + HEALTH PILL */}
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Incident Triage Agent</Text>
            <Text style={styles.subtitle}>Autonomous SRE Mobile Copilot</Text>
          </View>

          <View style={styles.healthPill}>
            <View
              style={[
                styles.dot,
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
            <Text style={styles.healthText}>
              {backendHealthy === true
                ? `Healthy • ${docsIndexed} chunks`
                : backendHealthy === false
                ? "Waking Render..."
                : "Connecting..."}
            </Text>
          </View>
        </View>

        {/* STEP 3: INPUT BOX + DEMO PILLS + ANALYZE BUTTON */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionLabel}>RAW TELEMETRY / ERROR ALERT</Text>
            <TouchableOpacity onPress={() => setIncidentInput("")}>
              <Text style={styles.clearText}>Clear</Text>
            </TouchableOpacity>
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
                    selected && { borderColor: sc.color, backgroundColor: "#2a2a2c" },
                  ]}
                >
                  <View style={[styles.dot, { backgroundColor: sc.color }]} />
                  <Text style={styles.chipText}>{sc.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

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

          {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}
        </View>

        {/* STEP 5: HUMAN-IN-THE-LOOP SAFETY GATE */}
        {stepHistory.length > 0 && (
          <View style={[styles.card, styles.gateCard]}>
            <View style={styles.rowBetween}>
              <Text style={styles.gateTitle}>Human-in-the-Loop Gate</Text>
              <Text style={styles.gateBadge}>
                {approvalStatus === "approved"
                  ? "EXECUTED"
                  : approvalStatus === "rejected"
                  ? "REJECTED"
                  : "AWAITING APPROVAL"}
              </Text>
            </View>

            <View style={styles.codeBox}>
              <Text style={styles.codeText}>{proposedCmd}</Text>
              {citations.length > 0 && (
                <TouchableOpacity
                  onPress={async () => {
                    await Clipboard.setStringAsync(proposedCmd);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  style={styles.copyBtn}
                >
                  <Text style={styles.copyBtnText}>
                    {copied ? "Copied!" : "Copy"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.gateActions}>
              <TouchableOpacity
                onPress={() => setApprovalStatus("approved")}
                disabled={citations.length === 0 || approvalStatus === "approved"}
                style={[
                  styles.approveBtn,
                  (citations.length === 0 || approvalStatus === "approved") && {
                    opacity: 0.5,
                  },
                ]}
              >
                <Text style={styles.approveBtnText}>
                  {approvalStatus === "approved"
                    ? "Executed"
                    : "Approve & Execute"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setApprovalStatus("rejected")}
                style={styles.rejectBtn}
              >
                <Text style={styles.rejectBtnText}>
                  {approvalStatus === "rejected" ? "Rejected" : "Reject"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* STEP 4: LANGGRAPH EXECUTION TRACE */}
        {stepHistory.length > 0 && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>LangGraph Execution Trace</Text>
              {latencyMs !== null && (
                <Text style={styles.latencyBadge}>{latencyMs}ms</Text>
              )}
            </View>

            {subQueries.length > 0 && (
              <View style={styles.tagsWrap}>
                {subQueries.map((q, i) => (
                  <View key={i} style={styles.tag}>
                    <Text style={styles.tagText}>{q}</Text>
                  </View>
                ))}
              </View>
            )}

            {stepHistory.map((step, idx) => (
              <View key={idx} style={styles.stepRow}>
                <Text style={styles.stepIndex}>0{idx + 1}</Text>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
          </View>
        )}

        {/* DIAGNOSIS & GROUNDING CITATIONS */}
        {diagnosis ? (
          <View style={styles.card}>
            <Text style={styles.cardHeading}>Verified Diagnosis</Text>
            <Text style={styles.diagnosisText}>{diagnosis}</Text>

            {citations.length > 0 && (
              <View style={styles.citationsBox}>
                <Text style={styles.sectionLabel}>
                  GROUNDING CITATIONS ({citations.length})
                </Text>
                {citations.map((c, i) => (
                  <View key={i} style={styles.citationPill}>
                    <Text style={styles.citationText}>{c}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0e0e10",
  },
  scrollContent: {
    padding: 16,
    paddingTop: 48,
    paddingBottom: 40,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    color: "#e5e1e4",
    fontSize: 20,
    fontWeight: "700",
  },
  subtitle: {
    color: "#88929b",
    fontSize: 12,
    marginTop: 2,
  },
  healthPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#201f22",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  healthText: {
    color: "#bec8d2",
    fontSize: 11,
    fontWeight: "600",
  },
  card: {
    backgroundColor: "#1c1b1d",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#3e4850",
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionLabel: {
    color: "#88929b",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  clearText: {
    color: "#89ceff",
    fontSize: 12,
    fontWeight: "600",
  },
  textArea: {
    backgroundColor: "#0e0e10",
    color: "#e5e1e4",
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    minHeight: 76,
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
    fontSize: 12,
    fontWeight: "500",
  },
  analyzeBtn: {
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
  cardHeading: {
    color: "#4edea3",
    fontSize: 15,
    fontWeight: "700",
  },
  diagnosisText: {
    color: "#e5e1e4",
    fontSize: 13,
    lineHeight: 20,
  },
  latencyBadge: {
    color: "#4edea3",
    fontSize: 12,
    fontWeight: "600",
  },
  tagsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  tag: {
    backgroundColor: "#2a2a2c",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  tagText: {
    color: "#89ceff",
    fontSize: 11,
  },
  stepRow: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 4,
    borderTopWidth: 1,
    borderTopColor: "#2a2a2c",
  },
  stepIndex: {
    color: "#4edea3",
    fontSize: 11,
    fontWeight: "700",
  },
  stepText: {
    color: "#bec8d2",
    fontSize: 12,
    flex: 1,
  },
  citationsBox: {
    gap: 6,
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#2a2a2c",
  },
  citationPill: {
    backgroundColor: "#201f22",
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#3e4850",
  },
  citationText: {
    color: "#89ceff",
    fontSize: 11,
  },
  gateCard: {
    borderColor: "#ffb95f",
  },
  gateTitle: {
    color: "#ffb95f",
    fontSize: 14,
    fontWeight: "700",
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
    fontSize: 12,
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
  gateActions: {
    flexDirection: "row",
    gap: 10,
  },
  approveBtn: {
    flex: 1,
    backgroundColor: "#4edea3",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  approveBtnText: {
    color: "#003824",
    fontSize: 13,
    fontWeight: "700",
  },
  rejectBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#201f22",
    borderWidth: 1,
    borderColor: "#ffb4ab",
    alignItems: "center",
  },
  rejectBtnText: {
    color: "#ffb4ab",
    fontSize: 13,
    fontWeight: "600",
  },
});
