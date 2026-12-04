import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { COLORS, styles } from "../styles/theme";
import { ApprovalStatus, GraphViewMode } from "../types/triage";

interface ExecutionGraphCardProps {
  cycleCount: number;
  latencyMs: number | null;
  docsIndexed: number;
  subQueries: string[];
  stepHistory: string[];
  citations: string[];
  approvalStatus: ApprovalStatus;
  simulatingRetry: boolean;
  copiedId: string | null;
  onCopy: (id: string, value: string, label?: string) => void;
  onSimulateRetry: () => void;
  onInspectCitation: (cite: string) => void;
}

export function ExecutionGraphCard({
  cycleCount,
  latencyMs,
  docsIndexed,
  subQueries,
  stepHistory,
  citations,
  approvalStatus,
  simulatingRetry,
  copiedId,
  onCopy,
  onSimulateRetry,
  onInspectCitation,
}: ExecutionGraphCardProps) {
  const [graphView, setGraphView] = useState<GraphViewMode>("timeline");

  const stateJson = JSON.stringify(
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
  );

  return (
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

      {subQueries.length > 0 && (
        <View style={styles.tagsWrap}>
          {subQueries.map((q, i) => (
            <View key={i} style={styles.tag}>
              <Text style={styles.tagText}>{q}</Text>
            </View>
          ))}
        </View>
      )}

      {graphView === "timeline" && (
        <View style={styles.timelineWrap}>
          {stepHistory.map((step, idx) => (
            <View key={idx} style={styles.timelineNode}>
              <View style={styles.timelineRail}>
                <View style={styles.timelineDot} />
                {idx < stepHistory.length - 1 && <View style={styles.timelineLine} />}
              </View>
              <View style={styles.timelineBody}>
                <View style={styles.rowBetween}>
                  <Text style={styles.stepIndex}>NODE 0{idx + 1}</Text>
                  {idx === 1 && (
                    <View style={styles.rrfBadge}>
                      <Text style={styles.rrfBadgeText}>BM25 + Qdrant RRF 0.94</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.stepText}>{step}</Text>
                {idx === 1 && (
                  <TouchableOpacity
                    onPress={() => onInspectCitation(citations[0] || "redis")}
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

          <View style={styles.terminalStream}>
            <Text style={styles.terminalLine}>
              [14:22:01.084] planner: parsed {subQueries.length || 3} search queries
            </Text>
            <Text style={styles.terminalLine}>
              [14:22:01.612] searcher: hybrid RRF top_k=4 ({docsIndexed} indexed)
            </Text>
            <Text style={[styles.terminalLine, { color: COLORS.secondary }]}>
              [14:22:02.190] auditor: grounded citations={citations.length} PASS
            </Text>
          </View>
        </View>
      )}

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
                simulatingRetry && { borderColor: COLORS.tertiary },
              ]}
            >
              <Text style={styles.dagNodeTitle}>03 Grader</Text>
              <Text style={styles.dagNodeSub}>
                {simulatingRetry ? "Re-querying..." : "Relevance PASS"}
              </Text>
            </View>
            <Text style={[styles.dagArrow, { color: COLORS.tertiary }]}>↺</Text>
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
            onPress={onSimulateRetry}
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

      {graphView === "json" && (
        <View style={styles.jsonBox}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionLabel}>LANGGRAPH STATE JSON</Text>
            <TouchableOpacity
              onPress={() => onCopy("json-state", stateJson, "JSON state")}
              style={styles.copyBtn}
            >
              <Text style={styles.copyBtnText}>
                {copiedId === "json-state" ? "Copied!" : "Copy JSON"}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.jsonCode}>{stateJson}</Text>
        </View>
      )}

      <View style={styles.graphFooter}>
        <Text style={styles.graphFooterText}>
          Pipeline: {latencyMs || 1840}ms • Indexed: {docsIndexed} chunks • Confidence: 94.2%
        </Text>
      </View>
    </View>
  );
}
