# ==============================================================================
# Step 19: Chaos Testing (Failure Handling & Graceful Degradation)
# File: backend/tests/test_chaos.py
#
# FOR BEGINNERS:
# In real production, things break:
# - Search finds 0 documents
# - Users submit empty or garbage text
# - The Gemini API key is invalid or rate-limited
#
# Chaos tests deliberately break things to prove our agent degrades gracefully
# instead of crashing with a 500 Internal Server Error.
# ==============================================================================

import shutil
from pathlib import Path
from fastapi.testclient import TestClient

from backend.ingestion.hybrid_store import HybridSearchStore
from backend.core.graph import IncidentTriageGraph
from backend.main import app

print("--- Running Chaos & Failure Handling Tests ---")

# ------------------------------------------------------------------------------
# Chaos Test 1: Empty Knowledge Base (0 Documents Indexed)
# ------------------------------------------------------------------------------
print("\n1. Chaos Test: Querying an EMPTY knowledge base (0 docs)...")
chaos_dir = "./chaos_qdrant_data"
if Path(chaos_dir).exists():
    shutil.rmtree(chaos_dir, ignore_errors=True)

empty_store = HybridSearchStore(collection_name="empty_chaos", storage_path=chaos_dir)
empty_agent = IncidentTriageGraph(hybrid_store=empty_store)

state_empty = empty_agent.invoke("CRITICAL: Unknown database failure 504")
print(f"   Output: {state_empty.final_output}")
assert "Unable to find matching runbooks" in state_empty.final_output

empty_store.close()
shutil.rmtree(chaos_dir, ignore_errors=True)

# ------------------------------------------------------------------------------
# Chaos Test 2: Garbage / Vague Input
# ------------------------------------------------------------------------------
print("\n2. Chaos Test: Submitting vague/garbage input ('!@#$% help')...")
chaos_store_2 = HybridSearchStore(collection_name="chaos_2", storage_path=chaos_dir)
agent_2 = IncidentTriageGraph(hybrid_store=chaos_store_2)

state_garbage = agent_2.invoke("!@#$% help")
print(f"   Step History[0]: {state_garbage.step_history[0]}")
assert len(state_garbage.step_history) >= 1

chaos_store_2.close()
shutil.rmtree(chaos_dir, ignore_errors=True)

# ------------------------------------------------------------------------------
# Chaos Test 3: Broken / Invalid Gemini API Key (Fallback Resilience)
# ------------------------------------------------------------------------------
print("\n3. Chaos Test: Simulating invalid Gemini API key...")
chaos_store_3 = HybridSearchStore(
    collection_name="chaos_3",
    storage_path=chaos_dir,
    google_api_key="INVALID_KEY_CHAOS_TEST"
)
agent_3 = IncidentTriageGraph(
    hybrid_store=chaos_store_3,
    google_api_key="INVALID_KEY_CHAOS_TEST"
)

state_bad_key = agent_3.invoke("Redis OOM 504 error")
print(f"   Degraded gracefully? Yes -> Output: {state_bad_key.final_output[:70]}...")
assert state_bad_key.final_output != ""

chaos_store_3.close()
shutil.rmtree(chaos_dir, ignore_errors=True)

# ------------------------------------------------------------------------------
# Chaos Test 4: FastAPI Input Validation (Blank Whitespace Payload)
# ------------------------------------------------------------------------------
print("\n4. Chaos Test: Sending blank whitespace payload to FastAPI...")
client = TestClient(app)
res = client.post("/api/triage/diagnose", json={"incident_report": "   "})
print(f"   HTTP Status Code: {res.status_code} (Expected 400)")
assert res.status_code == 400

print("\nSUCCESS: All 4 Chaos Tests passed! System degrades gracefully under failure.")
