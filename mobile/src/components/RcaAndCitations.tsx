import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { DOC_CATALOG, getRemediationSteps } from "../data/sandboxData";
import { COLORS, styles } from "../styles/theme";

interface RcaAndCitationsProps {
  diagnosis: string;
  latencyMs: number | null;
  proposedCmd: string;
  citations: string[];
  copiedId: string | null;
  onCopy: (id: string, value: string, label?: string) => void;
  onOpenKb: () => void;
  onOpenKbForCitation: (cite: string) => void;
}

export function RcaAndCitations({
  diagnosis,
  latencyMs,
  proposedCmd,
  citations,
  copiedId,
  onCopy,
  onOpenKb,
  onOpenKbForCitation,
}: RcaAndCitationsProps) {
  const [expandedCiteIdx, setExpandedCiteIdx] = useState<number | null>(0);
  const remediationSteps = getRemediationSteps(proposedCmd);

  return (
    <>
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

          <View style={styles.evalStatsRow}>
            <View style={styles.evalStatBox}>
              <Text style={styles.evalStatVal}>
                {latencyMs ? `${latencyMs}ms` : "1.8s"}
              </Text>
              <Text style={styles.evalStatLbl}>LATENCY</Text>
            </View>
            <View style={styles.evalStatBox}>
              <Text style={[styles.evalStatVal, { color: COLORS.secondary }]}>
                96.7%
              </Text>
              <Text style={styles.evalStatLbl}>EVAL HIT</Text>
            </View>
            <View style={styles.evalStatBox}>
              <Text style={[styles.evalStatVal, { color: COLORS.primary }]}>
                100%
              </Text>
              <Text style={styles.evalStatLbl}>GROUNDED</Text>
            </View>
          </View>

          <Text style={styles.diagnosisText}>{diagnosis}</Text>

          <View style={styles.stepsBlock}>
            <Text style={styles.sectionLabel}>PRESCRIBED ACTION STEPS (3)</Text>
            {remediationSteps.map((st, idx) => (
              <View key={idx} style={styles.actionStepCard}>
                <Text style={styles.actionStepTitle}>
                  {idx + 1}. {st.title}
                </Text>
                <View style={styles.codeBox}>
                  <Text style={styles.actionCmdText}>{st.cmd}</Text>
                  <TouchableOpacity
                    onPress={() => onCopy(`step-${idx}`, st.cmd, `Step ${idx + 1}`)}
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

      {citations.length > 0 && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>
              Retrieved Grounding Docs ({citations.length})
            </Text>
            <TouchableOpacity onPress={onOpenKb}>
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
                  onPress={() => setExpandedCiteIdx(expanded ? null : idx)}
                  style={styles.rowBetween}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.citationText}>{cite}</Text>
                    <Text style={styles.citationSub}>
                      {matchedDoc.score} • {matchedDoc.sectionTitle}
                    </Text>
                  </View>
                  <Text style={styles.expandGlyph}>{expanded ? "▲" : "▼"}</Text>
                </TouchableOpacity>

                {expanded && (
                  <View style={styles.citationExpanded}>
                    <Text style={styles.citationQuote}>"{matchedDoc.quote}"</Text>
                    <View style={styles.citationFooterBtns}>
                      <TouchableOpacity
                        onPress={() => onOpenKbForCitation(cite)}
                        style={styles.citationActionBtn}
                      >
                        <Text style={styles.citationActionText}>
                          Open Runbook →
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => onCopy(`cite-${idx}`, cite, "citation")}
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
    </>
  );
}
