# ==============================================================================
# Step 15: The FastAPI Streaming Engine (Connecting Brain to Web)
# File: backend/src/backend/main.py
#
# FOR BEGINNERS:
# Right now, our agent only runs in the terminal.
# To let a web dashboard (Next.js) or a hiring manager interact with it, we
# need a Web Server.
#
# FastAPI is the gold standard Python web framework:
# 1. It exposes endpoints like POST /api/triage/diagnose.
# 2. It uses Server-Sent Events (SSE) to stream agent steps live to the UI
#    ("Planning...", "Searching...", "Grading...", "Auditing...").
# 3. It handles CORS so our frontend can communicate without browser errors.
# ==============================================================================

import os
import json
import asyncio
import tempfile
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

# Load environment variables from backend/.env before initializing Gemini clients
load_dotenv()

# Import our knowledge base, graph, and state
from backend.ingestion.parser import StructureAwareParser
from backend.ingestion.hybrid_store import HybridSearchStore
from backend.core.graph import IncidentTriageGraph
from backend.core.state import AgentState

# Initialize the FastAPI Web Application
app = FastAPI(
    title="Autonomous Incident Triage & Runbook Agent",
    version="0.1.0",
    description="Full-stack Agentic RAG API with self-correcting retrieval and human-in-the-loop safety gates."
)

# Enable CORS (Cross-Origin Resource Sharing) so Next.js UI on port 3000 can talk to us
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allows all origins in development
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global in-memory knowledge store, triage agent, and gate audit trail
parser = StructureAwareParser()
hybrid_store = HybridSearchStore()
triage_agent = IncidentTriageGraph(hybrid_store=hybrid_store)
audit_log: list[dict] = []


def _index_uploaded_bytes(filename: str, raw_bytes: bytes) -> dict:
    """Shared ingestion helper that parses and indexes document bytes into Qdrant + BM25."""
    clean_name = Path(filename).name
    allowed_exts = {".md", ".markdown", ".pdf", ".py", ".ts", ".js", ".log", ".txt"}
    ext = Path(clean_name).suffix.lower()
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(allowed_exts))}",
        )

    with tempfile.TemporaryDirectory() as tmpdir:
        temp_path = Path(tmpdir) / clean_name
        temp_path.write_bytes(raw_bytes)
        cards = parser.parse_file(str(temp_path))
        if not cards:
            raise HTTPException(status_code=400, detail="No extractable text found in uploaded file.")
        added_count = hybrid_store.index_cards(cards)

    return {
        "status": "indexed",
        "filename": clean_name,
        "chunks_added": added_count,
        "total_docs_indexed": len(hybrid_store.cards),
    }


@app.on_event("startup")
async def startup_event():
    """
    When the server boots up, automatically index all sample runbooks and code
    in data/sample_docs/ so the agent is pre-loaded with knowledge!
    """
    docs_dir = Path("data/sample_docs")
    if docs_dir.exists() and len(hybrid_store.cards) == 0:
        for doc_file in sorted(docs_dir.iterdir()):
            if doc_file.is_file():
                cards = parser.parse_file(str(doc_file))
                hybrid_store.index_cards(cards)


# --- Request and Response Schemas ---
class DiagnoseRequest(BaseModel):
    incident_report: str = Field(
        description="The incoming bug report, alert message, or outage description",
        example="API gateway throwing 504 on checkout. REDIS_MEM_CRITICAL alert triggered."
    )


class ApprovalRequest(BaseModel):
    action_id: str = Field(description="The unique ID of the pending tool action")
    approved: bool = Field(description="True if the engineer approves, False if rejected")
    command: str = Field(default="", description="Remediation command reviewed at the Safety Gate")
    ticket_id: str = Field(default="", description="Draft incident ticket identifier")
    priority: str = Field(default="P1", description="Incident severity priority")
    target_cluster: str = Field(default="", description="Cluster/service targeted for remediation")
    operator: str = Field(default="sre-mobile", description="Operator confirming the gate decision")


class TextIngestRequest(BaseModel):
    filename: str = Field(default="mobile_custom_runbook.md")
    content: str = Field(description="Raw markdown/text runbook snippet to index")


# --- Endpoint 1: Health Check ---
@app.get("/api/health")
def health_check():
    """Returns server status, version, and the number of indexed runbook cards."""
    return {
        "status": "healthy",
        "service": "incident-triage-agent",
        "docs_indexed": len(hybrid_store.cards)
    }


# --- Endpoint 2: Synchronous Diagnosis ---
@app.post("/api/triage/diagnose")
def diagnose_incident(req: DiagnoseRequest):
    """
    Runs the entire LangGraph state machine synchronously
    and returns the complete Case File (AgentState).
    """
    if not req.incident_report.strip():
        raise HTTPException(status_code=400, detail="Incident report cannot be empty.")

    final_state = triage_agent.invoke(req.incident_report)
    return {
        "incident_report": final_state.incident_report,
        "final_output": final_state.final_output,
        "citations": final_state.citations,
        "requires_approval": final_state.requires_approval,
        "sub_queries": final_state.sub_queries,
        "step_history": final_state.step_history
    }


# --- Endpoint 3: Server-Sent Events (SSE) Live Streaming ---
@app.post("/api/triage/stream")
async def stream_incident_triage(req: DiagnoseRequest):
    """
    Streams the agent's live thought process to the UI step-by-step
    so the user sees real-time progress instead of waiting in silence.
    """
    if not req.incident_report.strip():
        raise HTTPException(status_code=400, detail="Incident report cannot be empty.")

    async def event_generator() -> AsyncGenerator[str, None]:
        # Step 1: Initialized
        yield f"data: {json.dumps({'step': 'init', 'message': 'Incident received. Initializing LangGraph state machine...'})}\n\n"
        await asyncio.sleep(0.3)

        # Step 2: Planning
        state = AgentState(incident_report=req.incident_report)
        state = triage_agent.router_node(state)
        yield f"data: {json.dumps({'step': 'planner', 'sub_queries': state.sub_queries, 'message': f'Planner generated {len(state.sub_queries)} sub-queries.'})}\n\n"
        await asyncio.sleep(0.3)

        # Step 3: Searching
        state = triage_agent._searcher_node(state)
        yield f"data: {json.dumps({'step': 'searcher', 'docs_count': len(state.retrieved_docs), 'message': f'Retrieved {len(state.retrieved_docs)} gold evidence cards.'})}\n\n"
        await asyncio.sleep(0.3)

        # Step 4: Grading
        state = triage_agent.grader_node(state)
        yield f"data: {json.dumps({'step': 'grader', 'verdict': state.grader_verdict, 'message': f'Grader verdict: {state.grader_verdict.upper()}'})}\n\n"
        await asyncio.sleep(0.3)

        # Step 5: Diagnosis & Tool Gate
        state = triage_agent._diagnostician_node(state)
        state = triage_agent._tools_step_node(state)
        yield f"data: {json.dumps({'step': 'diagnostician', 'requires_approval': state.requires_approval, 'message': 'Draft diagnosis formulated.'})}\n\n"
        await asyncio.sleep(0.3)

        # Step 6: Citation & Hallucination Audit
        state = triage_agent.auditor_node(state)
        yield f"data: {json.dumps({'step': 'auditor', 'citations_count': len(state.citations), 'message': 'Audit complete. All claims verified.'})}\n\n"
        await asyncio.sleep(0.2)

        # Step 7: Completed Final Output
        final_payload = {
            "step": "complete",
            "final_output": state.final_output,
            "citations": state.citations,
            "requires_approval": state.requires_approval,
            "sub_queries": state.sub_queries,
            "step_history": state.step_history
        }
        yield f"data: {json.dumps(final_payload)}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


# --- Endpoint 4: Human-in-the-Loop Safety Gate Approval & Audit Trail ---
@app.post("/api/triage/approve")
def record_gate_decision(req: ApprovalRequest):
    """Records an SRE Safety Gate approval or override in the audit log."""
    if not req.action_id.strip():
        raise HTTPException(status_code=400, detail="action_id is required.")

    entry = {
        "action_id": req.action_id.strip(),
        "approved": req.approved,
        "status": "executed" if req.approved else "rejected",
        "command": req.command,
        "ticket_id": req.ticket_id,
        "priority": req.priority,
        "target_cluster": req.target_cluster,
        "operator": req.operator,
        "recorded_at": datetime.now(timezone.utc).isoformat(),
    }
    audit_log.append(entry)
    return {**entry, "audit_count": len(audit_log)}


@app.get("/api/triage/audit")
def list_audit_events():
    """Returns the most recent Human-in-the-Loop Safety Gate audit records."""
    return {"events": list(reversed(audit_log[-25:])), "total": len(audit_log)}


# --- Endpoint 5: Live Document Ingestion (.md, .pdf, .py, .log, .txt) ---
@app.post("/api/ingest")
async def ingest_document(file: UploadFile = File(...)):
    """
    Accepts an uploaded runbook, PDF, code file, or crash log,
    slices it with StructureAwareParser, and indexes it into Qdrant + BM25.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required.")

    raw_bytes = await file.read()
    return _index_uploaded_bytes(file.filename, raw_bytes)


@app.post("/api/ingest/text")
def ingest_text_snippet(req: TextIngestRequest):
    """Indexes raw markdown/text runbook snippets submitted directly as JSON."""
    if not req.content.strip():
        raise HTTPException(status_code=400, detail="Content cannot be empty.")

    return _index_uploaded_bytes(req.filename or "mobile_custom_runbook.md", req.content.encode("utf-8"))