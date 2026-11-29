# ==============================================================================
# Step 18: Automated Evaluation Suite (30-Incident Benchmark Runner)
# File: backend/src/backend/evals/run_evals.py
#
# FOR BEGINNERS:
# Why do we run Evals?
# Anyone can show a demo that works on 1 prompt. Real AI engineers prove their
# system works reliably across 30+ diverse incidents by measuring:
# 1. Retrieval Hit Rate: Did Hybrid Search pull the right source document?
# 2. Citation Rate: Did the Auditor attach valid source receipts?
# 3. Faithfulness Rate: Did the output avoid unverified/hallucinated claims?
# 4. Latency: How fast does each incident resolve on average?
# ==============================================================================

import json
import time
import shutil
from pathlib import Path

from backend.ingestion.parser import StructureAwareParser
from backend.ingestion.hybrid_store import HybridSearchStore
from backend.core.graph import IncidentTriageGraph


def run_benchmark():
    print("=" * 70)
    print("RUNNING 30-INCIDENT AUTOMATED EVALUATION SUITE")
    print("=" * 70)

    eval_qdrant_dir = "./eval_qdrant_data"
    if Path(eval_qdrant_dir).exists():
        shutil.rmtree(eval_qdrant_dir, ignore_errors=True)

    # 1. Ingest all sample engineering docs (Markdown + Python code)
    parser = StructureAwareParser()
    all_cards = []
    docs_dir = Path("data/sample_docs")
    for doc_file in sorted(docs_dir.iterdir()):
        if doc_file.is_file():
            all_cards.extend(parser.parse_file(str(doc_file)))

    store = HybridSearchStore(collection_name="eval_suite", storage_path=eval_qdrant_dir)
    store.index_cards(all_cards)
    print(f"Indexed {len(all_cards)} chunks across {len(list(docs_dir.iterdir()))} documents.\n")

    # 2. Load 30-incident benchmark dataset
    dataset_path = Path("src/backend/evals/dataset.json")
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))

    agent = IncidentTriageGraph(hybrid_store=store)

    retrieval_hits = 0
    citation_hits = 0
    faithful_count = 0
    total_latency_ms = 0.0
    detailed_results = []

    # 3. Evaluate every incident
    for item in dataset:
        t0 = time.perf_counter()
        state = agent.invoke(item["incident_report"])
        elapsed_ms = (time.perf_counter() - t0) * 1000
        total_latency_ms += elapsed_ms

        retrieved_sources = [c.source for c in state.retrieved_docs]
        hit = item["expected_source"] in retrieved_sources
        has_citations = len(state.citations) > 0
        is_faithful = "UNVERIFIED CLAIM REMOVED" not in state.final_output

        if hit:
            retrieval_hits += 1
        if has_citations:
            citation_hits += 1
        if is_faithful:
            faithful_count += 1

        status_icon = "PASS" if (hit and has_citations and is_faithful) else "MISS"
        print(
            f"[{item['id']}] {status_icon} | Expected: {item['expected_source']:<26} | "
            f"Hit: {str(hit):<5} | {elapsed_ms:.1f}ms"
        )

        detailed_results.append({
            "id": item["id"],
            "category": item["category"],
            "expected_source": item["expected_source"],
            "retrieved_sources": retrieved_sources,
            "retrieval_hit": hit,
            "has_citations": has_citations,
            "is_faithful": is_faithful,
            "latency_ms": round(elapsed_ms, 2),
        })

    total = len(dataset)
    hit_rate = (retrieval_hits / total) * 100
    citation_rate = (citation_hits / total) * 100
    faithfulness_rate = (faithful_count / total) * 100
    avg_latency = total_latency_ms / total

    summary = {
        "total_incidents": total,
        "retrieval_hit_rate_pct": round(hit_rate, 1),
        "citation_coverage_pct": round(citation_rate, 1),
        "faithfulness_pct": round(faithfulness_rate, 1),
        "avg_latency_ms": round(avg_latency, 1),
        "results": detailed_results,
    }

    Path("src/backend/evals/results.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )

    store.close()
    shutil.rmtree(eval_qdrant_dir, ignore_errors=True)

    print("\n" + "=" * 70)
    print("BENCHMARK SUMMARY")
    print("=" * 70)
    print(f"  Total Incidents Tested:  {total}")
    print(f"  Retrieval Hit Rate:      {hit_rate:.1f}% ({retrieval_hits}/{total})")
    print(f"  Citation Coverage:       {citation_rate:.1f}% ({citation_hits}/{total})")
    print(f"  Answer Faithfulness:     {faithfulness_rate:.1f}% ({faithful_count}/{total})")
    print(f"  Avg End-to-End Latency:  {avg_latency:.1f}ms")
    print("=" * 70)


if __name__ == "__main__":
    run_benchmark()
