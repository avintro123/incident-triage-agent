import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { COLORS, styles } from "../styles/theme";
import { NavTabId } from "../types/triage";

interface HeaderBarProps {
  backendHealthy: boolean | null;
  docsIndexed: number;
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  showBudgetPopover: boolean;
  onToggleBudget: () => void;
  onOpenKb: () => void;
}

export function HeaderBar({
  backendHealthy,
  docsIndexed,
  activeTab,
  onSelectTab,
  showBudgetPopover,
  onToggleBudget,
  onOpenKb,
}: HeaderBarProps) {
  return (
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
            onPress={onToggleBudget}
            style={[
              styles.budgetPill,
              showBudgetPopover && { borderColor: COLORS.primary },
            ]}
          >
            <View style={styles.budgetBarTrack}>
              <View style={styles.budgetBarFill} />
            </View>
            <Text style={styles.budgetText}>1,420/4k</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={onOpenKb} style={styles.kbIconBtn}>
            <Text style={styles.kbIconGlyph}>KB</Text>
            <View
              style={[
                styles.kbStatusDot,
                {
                  backgroundColor:
                    backendHealthy === true
                      ? COLORS.secondary
                      : backendHealthy === false
                        ? COLORS.error
                        : COLORS.tertiary,
                },
              ]}
            />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.navTabsRow}
      >
        <TouchableOpacity
          onPress={() => onSelectTab("triage")}
          style={[styles.navTab, activeTab === "triage" && styles.navTabActive]}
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
            onSelectTab("kb");
            onOpenKb();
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
          onPress={() => onSelectTab("evals")}
          style={[styles.navTab, activeTab === "evals" && styles.navTabActive]}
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
            <Text style={[styles.budgetKey, { color: COLORS.secondary }]}>
              KEPT (Top Grounding)
            </Text>
            <Text style={[styles.budgetVal, { color: COLORS.secondary }]}>
              2,600 tok (4 chunks)
            </Text>
          </View>
          <View style={styles.budgetRow}>
            <Text style={[styles.budgetKey, { color: COLORS.error }]}>
              PRUNED (Noise Dropped)
            </Text>
            <Text style={[styles.budgetVal, { color: COLORS.error }]}>
              350 tok
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}
