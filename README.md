# Autonomous Engineering Runbook & Incident Triage Agent 🚨

**[Try the Live No-Login Sandbox Demo](https://incident-triage-agent-zeta.vercel.app/)**

![Incident Triage Agent Live Dashboard](screenshots/triage_dashboard_x.png)

A self-correcting, full-stack **Agentic RAG platform** that ingests messy technical documentation, architecture guides, source code, and production logs to diagnose outages, cite exact sources, and propose validated remediations with **Human-in-the-Loop (HITL)** approval gates.

---

## 🏗️ Architecture

```mermaid
flowchart TD
    UI["Next.js Live Dashboard (SSE Stream + HITL Gate)"] --> API["FastAPI Streaming Server (/api/triage/stream)"]
    API --> Router["Node 1: Query Router & Planner"]
    Router --> Searcher["Hybrid Search (BM25 + Qdrant RRF) + Reranker"]
    Searcher --> Grader{"Node 2: Self-Correcting Grader"}
    Grader -- "Low Relevance (retries < 3)" --> Searcher
    Grader -- "Passed" --> Diag["Node 3: Diagnostician & Tool Safety Gate"]
    Diag --> Auditor["Node 4: Citation & Hallucination Auditor"]
    Auditor --> UI
```

### Core Engineering Highlights

- **Structure-Aware Ingestion & Token Budgeting:** Parses Markdown headers, tables, code blocks, PDFs, and logs without breaking context boundaries (`parser.py`), paired with a dynamic token budget pruner (`tokenizer.py`) to prevent prompt overflow.
- **Hybrid Search (BM25 + Qdrant + RRF) & Reranker:** Combines dense vector embeddings with BM25 keyword matching via Reciprocal Rank Fusion so exact error codes (`ERR_OOM_COMMAND_NOT_ALLOWED`, `pg_terminate_backend`) and semantic queries both rank accurately (`hybrid_store.py`, `reranker.py`).
- **Cyclic LangGraph State Machine:** Orchestrates a stateful workflow with conditional query-rewrite retry loops (`grader.py`), autonomous log reads vs. human-gated write actions (`tools.py`), and claim-level hallucination stripping (`auditor.py`).
- **Real-Time Streaming UI:** Next.js + Tailwind CSS dark-mode SRE cockpit streaming live graph steps over Server-Sent Events (SSE) with one-click demo incidents, expandable citations, and interactive approval gates.

---

## 📊 Automated Evaluation Benchmarks

Evaluated across **30 realistic engineering incidents** spanning Redis cluster OOM crashes, PostgreSQL/PgBouncer pool exhaustion, and Python authentication service failures (`backend/src/backend/evals/run_evals.py`):

| Metric                     | Measured Score       | Notes                                                   |
| :------------------------- | :------------------- | :------------------------------------------------------ |
| **Retrieval Hit Rate**     | **96.7%** (`29/30`)  | Hybrid BM25 + Qdrant RRF across 19 indexed chunks       |
| **Citation Coverage**      | **100.0%** (`30/30`) | Every diagnosis attached verifiable source receipts     |
| **Answer Faithfulness**    | **100.0%** (`30/30`) | Zero unverified/hallucinated commands passed Auditor    |
| **Avg End-to-End Latency** | **10.4 ms**          | Deterministic local fallback mode (no LLM network wait) |

---

## 🚀 Quick Start

### Option 1: One-Command Docker Compose

```bash
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

### Option 2: Local Development

**1. Start the FastAPI Backend (Port 8000):**

```powershell
cd backend
$env:PYTHONPATH = "src"
.\.venv\Scripts\uvicorn.exe backend.main:app --reload --port 8000
```

**2. Start the Next.js Frontend (Port 3000):**

```powershell
cd frontend
npm run dev
```

### Run Automated Tests & Benchmarks

```powershell
cd backend
$env:PYTHONPATH = "src"
.\.venv\Scripts\python.exe src/backend/evals/run_evals.py
.\.venv\Scripts\python.exe tests/test_chaos.py
```

---

## 🛠️ Tech Stack

- **LLM & Embeddings:** Google Gemini (`gemini-2.5-flash`, `text-embedding-004`)
- **Orchestration:** LangGraph & LangChain
- **Retrieval:** Qdrant (Vector) + Rank-BM25 (Keyword) + Reciprocal Rank Fusion
- **Backend:** FastAPI, Uvicorn, Pydantic v2, `uv`
- **Frontend:** Next.js 16, React 19, Tailwind CSS v4, Lucide Icons
