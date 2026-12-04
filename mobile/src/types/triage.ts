export type ScenarioId = "redis" | "pgbouncer" | "auth";
export type KbDocId = "redis" | "arch" | "auth";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type TicketPriority = "P1" | "P2" | "P3";
export type GraphViewMode = "timeline" | "map" | "json";
export type NavTabId = "triage" | "kb" | "evals";

export interface DemoScenario {
  id: ScenarioId;
  label: string;
  color: string;
  prompt: string;
}

export interface KbDoc {
  file: string;
  title: string;
  badge: string;
  summary: string;
  sectionTitle: string;
  quote: string;
  command: string;
  score: string;
}

export interface RemediationStep {
  title: string;
  cmd: string;
}
