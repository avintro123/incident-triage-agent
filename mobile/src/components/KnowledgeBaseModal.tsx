import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DOC_CATALOG } from "../data/sandboxData";
import { COLORS, styles } from "../styles/theme";
import { KbDocId } from "../types/triage";

interface KnowledgeBaseModalProps {
  visible: boolean;
  docsIndexed: number;
  kbDoc: KbDocId;
  copiedId: string | null;
  ingestingNote: boolean;
  onSelectDoc: (doc: KbDocId) => void;
  onClose: () => void;
  onCopy: (id: string, value: string, label?: string) => void;
  onIngestNote: (note: string, clear: () => void) => void;
}

export function KnowledgeBaseModal({
  visible,
  docsIndexed,
  kbDoc,
  copiedId,
  ingestingNote,
  onSelectDoc,
  onClose,
  onCopy,
  onIngestNote,
}: KnowledgeBaseModalProps) {
  const [kbSearch, setKbSearch] = useState("");
  const [customNote, setCustomNote] = useState("");

  const activeDoc = DOC_CATALOG[kbDoc];
  const query = kbSearch.trim().toLowerCase();
  const docMatches =
    !query ||
    activeDoc.file.toLowerCase().includes(query) ||
    activeDoc.title.toLowerCase().includes(query) ||
    activeDoc.quote.toLowerCase().includes(query) ||
    activeDoc.command.toLowerCase().includes(query);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.modalContainer}>
        <View style={styles.modalHeader}>
          <View>
            <Text style={styles.title}>Runbook Knowledge Base</Text>
            <Text style={styles.subtitle}>
              {docsIndexed} indexed chunks • Qdrant + BM25 Hybrid Store
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
            <Text style={styles.modalCloseText}>Close ✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.modalBody}>
          <TextInput
            value={kbSearch}
            onChangeText={setKbSearch}
            placeholder="Filter runbooks, symbols, or commands..."
            placeholderTextColor={COLORS.textMuted}
            style={styles.kbSearchInput}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {(["redis", "arch", "auth"] as const).map((docKey) => {
              const d = DOC_CATALOG[docKey];
              const isSelected = kbDoc === docKey;
              return (
                <TouchableOpacity
                  key={docKey}
                  onPress={() => onSelectDoc(docKey)}
                  style={[styles.kbDocTab, isSelected && styles.kbDocTabActive]}
                >
                  <Text
                    style={[
                      styles.kbDocTabText,
                      isSelected && { color: COLORS.primary },
                    ]}
                  >
                    {d.file}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {docMatches ? (
            <View style={styles.kbDocCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.kbFileName}>{activeDoc.file}</Text>
                <View style={styles.evalRateBadge}>
                  <Text style={styles.evalRateText}>{activeDoc.badge}</Text>
                </View>
              </View>

              <Text style={styles.kbDocTitle}>{activeDoc.title}</Text>
              <Text style={styles.kbDocSummary}>{activeDoc.summary}</Text>

              <View style={styles.kbHighlightSection}>
                <Text style={styles.kbSectionBadge}>
                  {activeDoc.sectionTitle} • {activeDoc.score}
                </Text>
                <Text style={styles.kbQuoteText}>{activeDoc.quote}</Text>
              </View>

              <View style={styles.codeBox}>
                <Text style={styles.actionCmdText}>{activeDoc.command}</Text>
                <TouchableOpacity
                  onPress={() =>
                    onCopy("kb-cmd", activeDoc.command, "runbook command")
                  }
                  style={styles.copyBtn}
                >
                  <Text style={styles.copyBtnText}>
                    {copiedId === "kb-cmd" ? "Copied!" : "Copy"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.subtitle}>
                No chunks in {activeDoc.file} match "{kbSearch}". Try switching doc tabs.
              </Text>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>
              LIVE SANDBOX RUNBOOK INGESTION (/api/ingest)
            </Text>
            <TextInput
              value={customNote}
              onChangeText={setCustomNote}
              multiline
              numberOfLines={3}
              placeholder="Paste a new Markdown runbook note to index live..."
              placeholderTextColor={COLORS.textMuted}
              style={styles.textArea}
            />
            <TouchableOpacity
              onPress={() => onIngestNote(customNote, () => setCustomNote(""))}
              disabled={ingestingNote || !customNote.trim()}
              style={[
                styles.analyzeBtn,
                (!customNote.trim() || ingestingNote) && { opacity: 0.6 },
              ]}
            >
              {ingestingNote && (
                <ActivityIndicator color={COLORS.onPrimary} size="small" />
              )}
              <Text style={styles.analyzeBtnText}>
                {ingestingNote ? "Indexing Chunk..." : "Index Runbook Chunk"}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
