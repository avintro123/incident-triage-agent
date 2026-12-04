import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { DEMO_SCENARIOS } from "../data/sandboxData";
import { COLORS, styles } from "../styles/theme";
import { ApprovalStatus, NavTabId, ScenarioId } from "../types/triage";

interface TelemetryAndInputProps {
  approvalStatus: ApprovalStatus;
  cycleCount: number;
  focusMode: boolean;
  onToggleFocus: () => void;
  isLoading: boolean;
  backendHealthy: boolean | null;
  activeTab: NavTabId;
  incidentInput: string;
  onChangeInput: (val: string) => void;
  activeScenario: ScenarioId;
  onSelectScenario: (id: ScenarioId, prompt: string) => void;
  onAnalyze: () => void;
  errorMsg: string | null;
}

export function TelemetryAndInput({
  approvalStatus,
  cycleCount,
  focusMode,
  onToggleFocus,
  isLoading,
  backendHealthy,
  activeTab,
  incidentInput,
  onChangeInput,
  activeScenario,
  onSelectScenario,
  onAnalyze,
  errorMsg,
}: TelemetryAndInputProps) {
  const isApproved = approvalStatus === "approved";

  return (
    <>
      <View style={styles.telemetryRibbon}>
        <View style={styles.telemetryLeft}>
          <View
            style={[
              styles.sev1Badge,
              isApproved && {
                backgroundColor: "rgba(0, 165, 114, 0.22)",
                borderColor: "rgba(78, 222, 163, 0.45)",
              },
            ]}
          >
            <View
              style={[
                styles.dot,
                { backgroundColor: isApproved ? COLORS.secondary : COLORS.error },
              ]}
            />
            <Text
              style={[styles.sev1Text, isApproved && { color: COLORS.secondary }]}
            >
              {isApproved ? "SEV-1 MITIGATED" : "SEV-1 ACTIVE OUTAGE"}
            </Text>
          </View>
          <Text style={styles.sessionMeta}>
            Session: sess_trg_9041a8fd • Cycle #{cycleCount}
          </Text>
        </View>

        <View style={styles.telemetryRight}>
          <TouchableOpacity
            onPress={onToggleFocus}
            style={[
              styles.focusBtn,
              focusMode && {
                borderColor: COLORS.primary,
                backgroundColor: COLORS.bgContainerHigh,
              },
            ]}
          >
            <Text
              style={[
                styles.focusBtnText,
                focusMode && { color: COLORS.primary },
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
                    ? COLORS.tertiary
                    : backendHealthy === false
                    ? COLORS.error
                    : COLORS.secondary,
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
              <Text style={[styles.evalStatVal, { color: COLORS.secondary }]}>
                100%
              </Text>
              <Text style={styles.evalStatLbl}>FAITHFULNESS</Text>
            </View>
            <View style={styles.evalStatBox}>
              <Text style={[styles.evalStatVal, { color: COLORS.primary }]}>
                100%
              </Text>
              <Text style={styles.evalStatLbl}>CITATIONS</Text>
            </View>
          </View>
        </View>
      )}

      {!focusMode && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionLabel}>
              RAW TELEMETRY / ERROR INGESTION
            </Text>
            <View style={styles.readyBadge}>
              <View style={[styles.dot, { backgroundColor: COLORS.secondary }]} />
              <Text style={styles.readyBadgeText}>Ready for Graph Run</Text>
            </View>
          </View>

          <TextInput
            value={incidentInput}
            onChangeText={onChangeInput}
            multiline
            numberOfLines={3}
            placeholder="Paste production error or alert..."
            placeholderTextColor={COLORS.textMuted}
            style={styles.textArea}
          />

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {DEMO_SCENARIOS.map((sc) => {
              const selected = activeScenario === sc.id;
              return (
                <TouchableOpacity
                  key={sc.id}
                  onPress={() => onSelectScenario(sc.id, sc.prompt)}
                  style={[
                    styles.chip,
                    selected && {
                      borderColor: sc.color,
                      backgroundColor: COLORS.bgContainerHigh,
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
              onPress={() => onChangeInput("")}
              style={styles.clearBtn}
            >
              <Text style={styles.clearText}>Clear</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onAnalyze}
              disabled={isLoading || !incidentInput.trim()}
              style={[styles.analyzeBtn, isLoading && { opacity: 0.65 }]}
            >
              {isLoading && <ActivityIndicator color={COLORS.onPrimary} size="small" />}
              <Text style={styles.analyzeBtnText}>
                {isLoading ? "Running LangGraph..." : "Analyze Incident"}
              </Text>
            </TouchableOpacity>
          </View>

          {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}
        </View>
      )}
    </>
  );
}
