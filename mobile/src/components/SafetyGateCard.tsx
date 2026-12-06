import React, { useState } from "react";
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from "react-native";
import { formatCountdown } from "../data/sandboxData";
import { COLORS, styles } from "../styles/theme";
import { ApprovalStatus, TicketPriority } from "../types/triage";

interface SafetyGateCardProps {
  isSampleTrace: boolean;
  approvalStatus: ApprovalStatus;
  isSubmittingGate: boolean;
  auditReceipt: string | null;
  countdownSec: number;
  proposedCmd: string;
  citationsCount: number;
  ticketId: string;
  ticketSummary: string;
  ticketPriority: TicketPriority;
  targetCluster: string;
  copiedId: string | null;
  onCopy: (id: string, value: string, label?: string) => void;
  onApprove: () => void;
  onReject: () => void;
  onSavePayload: (
    cmd: string,
    summary: string,
    priority: TicketPriority,
    cluster: string
  ) => void;
}

export function SafetyGateCard({
  isSampleTrace,
  approvalStatus,
  isSubmittingGate,
  auditReceipt,
  countdownSec,
  proposedCmd,
  citationsCount,
  ticketId,
  ticketSummary,
  ticketPriority,
  targetCluster,
  copiedId,
  onCopy,
  onApprove,
  onReject,
  onSavePayload,
}: SafetyGateCardProps) {
  const [showModifyForm, setShowModifyForm] = useState(false);
  const [draftCmd, setDraftCmd] = useState(proposedCmd);
  const [draftTicket, setDraftTicket] = useState(ticketSummary);
  const [draftPriority, setDraftPriority] = useState<TicketPriority>(ticketPriority);
  const [draftCluster, setDraftCluster] = useState(targetCluster);

  const toggleEditor = () => {
    setDraftCmd(proposedCmd);
    setDraftTicket(ticketSummary);
    setDraftPriority(ticketPriority);
    setDraftCluster(targetCluster);
    setShowModifyForm((v) => !v);
  };

  const handleSave = () => {
    onSavePayload(
      draftCmd.trim() || proposedCmd,
      draftTicket.trim() || ticketSummary,
      draftPriority,
      draftCluster.trim() || targetCluster
    );
    setShowModifyForm(false);
  };

  return (
    <View
      style={[
        styles.card,
        styles.gateCard,
        approvalStatus === "approved" && { borderColor: COLORS.secondary },
        approvalStatus === "rejected" && { borderColor: COLORS.error },
      ]}
    >
      <View
        style={[
          styles.gateAccentBar,
          approvalStatus === "approved" && { backgroundColor: COLORS.secondary },
          approvalStatus === "rejected" && { backgroundColor: COLORS.error },
        ]}
      />

      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={styles.gateTitle}>Human-in-the-Loop Safety Gate</Text>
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
                color: COLORS.secondary,
                backgroundColor: "rgba(78, 222, 163, 0.16)",
              },
              approvalStatus === "rejected" && {
                color: COLORS.error,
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

      <View style={styles.codeBox}>
        <Text style={styles.codeText}>$ {proposedCmd}</Text>
        {citationsCount > 0 && (
          <TouchableOpacity
            onPress={() => onCopy("gate-cmd", proposedCmd, "command")}
            style={styles.copyBtn}
          >
            <Text style={styles.copyBtnText}>
              {copiedId === "gate-cmd" ? "Copied!" : "Copy"}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.gateMetaGrid}>
        <View style={styles.gateMetaBox}>
          <Text style={styles.gateMetaLabel}>
            DRAFT TICKET • {ticketId} [{ticketPriority}]
          </Text>
          <Text style={styles.gateMetaValue}>{ticketSummary}</Text>
        </View>
        <View style={styles.gateMetaBox}>
          <Text style={styles.gateMetaLabel}>TARGET CLUSTER & BLAST RADIUS</Text>
          <Text style={styles.gateMetaValue}>{targetCluster}</Text>
        </View>
      </View>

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
                    draftPriority === p && { color: COLORS.primary },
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
              onPress={handleSave}
              style={[
                styles.secondaryBtn,
                { borderColor: COLORS.primary, backgroundColor: COLORS.bgContainerHigh },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: COLORS.primary }]}>
                Save Changes
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <TouchableOpacity
        onPress={onApprove}
        disabled={citationsCount === 0 || approvalStatus === "approved" || isSubmittingGate}
        style={[
          styles.approveFullBtn,
          (citationsCount === 0 || approvalStatus === "approved" || isSubmittingGate) && {
            opacity: 0.55,
          },
        ]}
      >
        {isSubmittingGate ? (
          <ActivityIndicator color={COLORS.onSecondary} size="small" />
        ) : (
          <Text style={styles.approveBtnText}>
            {approvalStatus === "approved"
              ? "Executed & Mitigated"
              : "Approve & Execute"}
          </Text>
        )}
      </TouchableOpacity>

      {auditReceipt && (
        <Text style={styles.gateSub}>{auditReceipt}</Text>
      )}

      <View style={styles.gateSecondaryRow}>
        <TouchableOpacity
          onPress={onReject}
          disabled={isSubmittingGate}
          style={[styles.secondaryBtn, { borderColor: "rgba(255, 180, 171, 0.5)" }]}
        >
          <Text style={[styles.secondaryBtnText, { color: COLORS.error }]}>
            Reject & Override
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={toggleEditor} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>
            {showModifyForm ? "Close Editor" : "Modify Payload"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
