import { API_BASE } from "../data/sandboxData";
import { TicketPriority } from "../types/triage";

export interface StreamEvent {
  step: "init" | "planner" | "searcher" | "grader" | "diagnostician" | "auditor" | "complete";
  message?: string;
  sub_queries?: string[];
  docs_count?: number;
  verdict?: string;
  requires_approval?: boolean;
  citations_count?: number;
  final_output?: string;
  citations?: string[];
  step_history?: string[];
}

export interface TriageResult {
  final_output: string;
  citations: string[];
  requires_approval: boolean;
  sub_queries: string[];
  step_history: string[];
  mode: "stream" | "sync";
}

export interface GateDecisionPayload {
  action_id: string;
  approved: boolean;
  command: string;
  ticket_id: string;
  priority: TicketPriority;
  target_cluster: string;
  operator?: string;
}

export interface GateDecisionResponse {
  action_id: string;
  approved: boolean;
  status: "executed" | "rejected";
  recorded_at: string;
  audit_count: number;
}

export async function fetchBackendHealth(): Promise<{
  healthy: boolean;
  docsIndexed: number;
}> {
  const res = await fetch(`${API_BASE}/api/health`);
  const data = await res.json();
  return {
    healthy: data.status === "healthy",
    docsIndexed: typeof data.docs_indexed === "number" ? data.docs_indexed : 0,
  };
}

export async function diagnoseIncidentSync(
  incidentReport: string
): Promise<TriageResult> {
  const res = await fetch(`${API_BASE}/api/triage/diagnose`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ incident_report: incidentReport }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return {
    final_output: data.final_output || "No diagnosis returned.",
    citations: data.citations || [],
    requires_approval: Boolean(data.requires_approval),
    sub_queries: data.sub_queries || [],
    step_history: data.step_history || [],
    mode: "sync",
  };
}

/**
 * Streams LangGraph steps from POST /api/triage/stream using XMLHttpRequest
 * incremental progress events (compatible with React Native Hermes), falling
 * back cleanly to POST /api/triage/diagnose if streaming yields no terminal frame.
 */
export function streamIncidentTriage(
  incidentReport: string,
  onEvent: (event: StreamEvent) => void
): Promise<TriageResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/api/triage/stream`, true);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.setRequestHeader("Accept", "text/event-stream");
    xhr.timeout = 90000;

    let bufferIndex = 0;
    let partialBuffer = "";
    let finalResult: TriageResult | null = null;
    let settled = false;

    const drainBuffer = () => {
      const text = xhr.responseText || "";
      if (text.length <= bufferIndex) return;
      partialBuffer += text.slice(bufferIndex);
      bufferIndex = text.length;

      const frames = partialBuffer.split("\n\n");
      partialBuffer = frames.pop() ?? "";

      for (const frame of frames) {
        const lines = frame.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr) as StreamEvent;
            onEvent(parsed);
            if (parsed.step === "complete") {
              finalResult = {
                final_output: parsed.final_output || "No diagnosis returned.",
                citations: parsed.citations || [],
                requires_approval: Boolean(parsed.requires_approval),
                sub_queries: parsed.sub_queries || [],
                step_history: parsed.step_history || [],
                mode: "stream",
              };
            }
          } catch {
            // Ignore partial JSON frames until next progress chunk completes it
          }
        }
      }
    };

    const fallbackToSync = async () => {
      if (settled) return;
      settled = true;
      try {
        const syncData = await diagnoseIncidentSync(incidentReport);
        resolve(syncData);
      } catch (err) {
        reject(err);
      }
    };

    xhr.onprogress = drainBuffer;

    xhr.onload = () => {
      drainBuffer();
      if (settled) return;
      if (finalResult) {
        settled = true;
        resolve(finalResult);
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        fallbackToSync();
      } else {
        settled = true;
        reject(new Error(`HTTP ${xhr.status || "network error"}`));
      }
    };

    xhr.onerror = () => {
      if (finalResult && !settled) {
        settled = true;
        resolve(finalResult);
        return;
      }
      fallbackToSync();
    };

    xhr.ontimeout = () => {
      if (!settled) {
        settled = true;
        reject(new Error("Request timed out (90s)"));
      }
    };

    xhr.send(JSON.stringify({ incident_report: incidentReport }));
  });
}

export async function submitGateDecision(
  payload: GateDecisionPayload
): Promise<GateDecisionResponse> {
  const res = await fetch(`${API_BASE}/api/triage/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as GateDecisionResponse;
}

export async function ingestRunbookSnippet(
  filename: string,
  content: string
): Promise<{ total_docs_indexed?: number }> {
  const res = await fetch(`${API_BASE}/api/ingest/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, content }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { total_docs_indexed?: number };
}
