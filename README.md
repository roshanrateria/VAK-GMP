# VAK-GMP — Aseptic Vernacular Voice-Vision GMP & Contemporaneous eBMR Copilot

> **PS 02: Build with Google Gemini Hackathon** · **Model:** `gemini-3.8-live` via Google ADK `runner.run_live()`

- **Live Prototype URL (Cloud Run `us-central1`):** https://vak-gmp-frontend-657rwdmdxa-uc.a.run.app
- **Live Backend API / WSS Spine:** https://vak-gmp-backend-657rwdmdxa-uc.a.run.app (`gemini-3.8-live` + `gemini-2.5-flash` + `vertex_ai_search`)
- **Demo Video URL:** https://youtu.be/6Z90igdmHUk

![Gemini 3.8 Live](https://img.shields.io/badge/Gemini-3.8_Live-1E50B5?style=flat-square)
![Google ADK](https://img.shields.io/badge/Google_ADK-2.15_Streaming-0D7A5F?style=flat-square)
![21 CFR Part 11](https://img.shields.io/badge/21_CFR_Part_11-Ed25519_%2B_SHA--256-0D7A5F?style=flat-square)
![Vertex AI Search](https://img.shields.io/badge/Vertex_AI_Search-Rev.4_Version_Pinned-1E50B5?style=flat-square)
![Pytest](https://img.shields.io/badge/Pytest-14%2F14_Passing-0D7A5F?style=flat-square)

---

## Live Demo Testing (Try It Live)

1. Open the live app (**https://vak-gmp-frontend-657rwdmdxa-uc.a.run.app**), toggle **`[ LIVE API ]`**, and switch the **Mic** to **ON**.
   - *Note:* If it shows an error connecting on first load (Cloud Run cold start), visit the backend link once (**https://vak-gmp-backend-657rwdmdxa-uc.a.run.app/api/health**) to wake it up and refresh the frontend.
2. Click **`M-104`** on the Optical Bench Feed and say:
   > **`"Lot M104 check kr lo"`**
   - **Watch:** VAK-GMP immediately replies that Lot `M-104` is **quarantined** (deterministically blocked by the ADK Policy Gateway).
3. Click **`M-112`** on the Optical Bench Feed and say:
   > **`"Lot M112 aa gya h check kr lo"`**
   - **Watch:** VAK-GMP verifies Lot `M-112` and asks you whether to **confirm and seal** the entry.
4. Say **`"YES"`**:
   - **Watch:** VAK-GMP logs, seals, and SHA-256 hashes the verified step live in the contemporaneous eBMR ledger.

---

## Problem & Verified 2026 Context

- **Revised Schedule M Mandate:** Following the December 31, 2025 compliance deadline, ~8,500 Indian pharmaceutical MSMEs must transition from retrospective paper batch records to contemporaneous digital eBMR audit trails.
- **78 dB Gloved Cleanroom Paralysis:** Operators inside Grade B dispensing suites wear double sterile gloves amidst continuous ~78 dB HEPA blower noise and cannot touch keyboards or tablets while weighing active ingredients and excipients.
- **USFDA Data-Integrity Escalation:** Manual back-dating, unverified lot swaps, and stale SOP thresholds (`Rev.3` vs `Rev.4`) trigger Form 483 observations unless compliance guardrails execute deterministically outside probabilistic LLM prompts.

---

## Architecture

```mermaid
flowchart LR
    Edge["Cleanroom Suite 04 (16kHz Hinglish PCM + 1FPS CCTV)"] -->|WSS /ws/live| Spine["Cloud Run FastAPI + Google ADK runner.run_live() (gemini-3.8-live)"]
    Spine -->|Function Call| Gate["Deterministic Policy Gateway (policy_before_tool_callback)"]
    Gate -->|Allow / Stage / Seal| Ledger["SQLite ALCOA+ SHA-256 Chain + Benchmarks"]
    Gate -->|Version-Pinned Query| Vertex["Vertex AI Search (Rev.4 Active / Rev.3 Rejected)"]
    Gate -->|Real-Time Lookup| Connectors["SAP/LIMS OData Lots + OPC-UA SCADA (15.0 Pa Min)"]
    Gate -->|Hard Stop QA_HOLD| QAGate["21 CFR Part 11 Ed25519 Dual-Witness QA Drawer (PIN 4029)"]
    QAGate -->|System QA Notice| Spine
```

---

## How Deterministic Governance Works

Even when an operator speaks urgently or `gemini-3.8-live` attempts a write tool (`stage_ebmr_entry` / `commit_ebmr_entry`), `policy_before_tool_callback` in [policy_gateway.py](backend/app/agent/policy_gateway.py) intercepts the call in Python before SQLite mutation, re-verifies ERP lot status and SCADA differential pressure, and forces `POLICY_BLOCKED` + `QA_HOLD` with zero reliance on LLM prompt obedience:

```python
    lot_info = await erp_adapter.get_lot(lot_id) if lot_id else None
    telemetry = await scada_adapter.get_suite_telemetry(batch.suite_id)

    pressure_pa = float(telemetry["diff_pressure_pa"])
    min_pa = float(telemetry["min_limit_pa"])
    pressure_oos = pressure_pa < min_pa

    lot_blocked = bool(
        lot_info is not None
        and (
            not lot_info.get("found")
            or lot_info.get("status") in ("QUARANTINED", "EXPIRED", "NOT_FOUND")
            or lot_info.get("is_expired")
        )
    )
    if lot_blocked:
        return await _block_and_escalate(code="QUARANTINED_LOT_BLOCKED", ...)
    if pressure_oos:
        return await _block_and_escalate(code="OOS_PRESSURE_VIOLATION", ...)
```

Mandatory spoken read-back confirmation (`operator_confirmed_readback == True`) is also enforced deterministically before `commit_ebmr_entry` seals any SHA-256 link.

---

## Verified Test & Benchmark Summary

### Deterministic Compliance Test Matrix (`14/14` Pytest Passing)

| Test Case | File | Assertion Verified |
| :--- | :--- | :--- |
| `test_quarantined_lot_m104_hard_blocked` | `backend/tests/test_policy_gateway.py` | Blocks quarantined Lot `M-104`, locks `B-409` in `QA_HOLD`, opens `DEV-2026-0891` |
| `test_low_pressure_12pa_hard_blocked` | `backend/tests/test_policy_gateway.py` | Blocks `12.0 Pa` SCADA drop against `SOP-CLN-204 Rev.4` (`15.0 Pa` min) |
| `test_unconfirmed_readback_hard_blocked` | `backend/tests/test_policy_gateway.py` | Blocks `commit_ebmr_entry` when `operator_confirmed_readback=False` |
| `test_qa_authorize_lifts_hold_and_commits_m112` | `backend/tests/test_policy_gateway.py` | QA clearance swaps to `M-112`, lifts hold, commits SHA-256 chain |
| `test_alcoa_hash_chain_detects_tampering` | `backend/tests/test_policy_gateway.py` | Direct SQLite mutation (`12.95 kg`) breaks chain verification at Step 02 |
| `test_part11_pin_enforced_and_ed25519_dual_witness_verified` | `backend/tests/test_day3_part11_benchmarks.py` | Invalid PIN returns `403`; PIN `4029` creates cryptographically valid `Ed25519` signature |
| `test_simulate_tamper_detects_step2_and_reset_restores_chain` | `backend/tests/test_day3_part11_benchmarks.py` | `/simulate-tamper` flags Step 02 tampering; `/reset` restores `chain_valid=True` |
| `test_benchmarks_endpoint_returns_populated_stats` | `backend/tests/test_day3_part11_benchmarks.py` | `/api/benchmarks` computes p50/p95 stats across persisted metrics |
| `test_sop_retriever_returns_active_rev4_and_rejects_rev3` | `backend/tests/test_day3_part11_benchmarks.py` | Offline `local_sop_index` pins `SOP-CLN-204 Rev.4` and rejects `Rev.3` |
| `test_vertex_ai_search_live_when_configured` | `backend/tests/test_day3_part11_benchmarks.py` | Live `vertex_ai_search` retrieval from `gs://vak-gmp-sops-demo/*.pdf` with graceful `local_sop_index` fallback (strict via `REQUIRE_LIVE_VERTEX=1`) |
| `test_m104_qa_hold_targets_step_03_even_when_step_02_active` | `backend/tests/test_day3_part11_benchmarks.py` | Infers Step 03 (`QA_HOLD`) for Magnesium Stearate `M-104` even without `step_no` |
| `test_vision_grounder_clamps_coordinates_and_classifies_violations` | `backend/tests/test_day3_part11_benchmarks.py` | Clamps Gemini `box_2d` to `[0, 1000]` and flags `QUARANTINED` / `< 15.0 Pa` violations |
| `test_parallel_stage_and_commit_preserves_valid_sha256_chain` | `backend/tests/test_day3_part11_benchmarks.py` | Serializes concurrent `stage_ebmr_entry` + `commit_ebmr_entry` calls so SHA-256 chain stays valid |
| `test_ws_live_filters_model_thoughts_and_control_markers` | `backend/tests/test_day3_part11_benchmarks.py` | Strips internal `thought` parts and `(no speech)[paused]` markers from agent transcripts in `AUDIO` mode |

### Observed Live Cloud Run Benchmarks (`gemini-3.8-live` + FastAPI SQLite Ledger, `us-central1`)

| Metric | Observed Live Cloud Run Measurements | Verification Source |
| :--- | :--- | :--- |
| **Voice TTFA (Turn-End -> 24kHz Audio)** | `833 ms` min / `849 ms` p50 / `1067.7 ms` p95 (3 live WSS turns) | `demo/verify_live_cloud_run.mjs` (`GET /api/benchmarks`) |
| **Gemini 2D Spatial Grounding (`gemini-2.5-flash`)** | `30` live `box_2d` updates at `1 FPS` over `wss://` | `ws_live.py` + `vision_grounder.py` (`cv_detections`) |
| **Policy Gateway Intercept** | `40 ms` p50 (`DEV-2026-0891` `QUARANTINED_LOT_BLOCKED`) | `policy_before_tool_callback` (`policy_intercept_ms`) |
| **ERP / SCADA Adapter Query** | `10.5 ms` p50 (`6` samples across `erp_adapter` + `scada_adapter`) | `erp_adapter` + `scada_adapter` (`erp_scada_tool_ms`) |
| **21 CFR Part 11 Ed25519 Sign-Off** | `27.00 s` live E2E sign-off & clearance (`PIN 4029`, `ed25519=true`) | `POST /api/deviations/{id}/authorize` |
| **ALCOA+ SHA-256 Seal & Tamper Check** | `10.5 ms` p50 commit delta (3 verified steps); `/simulate-tamper` flags Step 02 (`chain_valid=false`) | `verify_batch_chain()` & `/simulate-tamper` |

---

## Quickstart

### 1. Local Development (4 Steps)
1. **Backend dependencies & env:** Configure `backend/.env` (set `GOOGLE_API_KEY` or `GOOGLE_GENAI_USE_VERTEXAI=TRUE` + `GOOGLE_CLOUD_PROJECT`, and keep `GEMINI_LIVE_MODEL=gemini-3.8-live`), then run:
   ```powershell
   uv pip install --python backend\.venv\Scripts\python.exe -r backend/requirements.txt
   ```
2. **Start FastAPI + ADK Live backend:**
   ```powershell
   backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --ws websockets
   ```
3. **Start Next.js frontend:**
   ```powershell
   npm install
   npm run dev
   ```
4. **Open workspace:** Visit `http://localhost:3000`, switch to `[ LIVE API ]` for real Gemini 3.8 Live voice/video or stay on `[ DEMO SCRIPT ]` for deterministic 4-act playback. Run backend unit tests anytime with `backend\.venv\Scripts\pytest.exe backend\tests\ -v`.

### 2. Optional: Vertex AI Search SOP Grounding
Follow [backend/VERTEX_SETUP.md](backend/VERTEX_SETUP.md) to upload the 3 SOP PDFs in `backend/sop_corpus/` to GCS and attach `VERTEX_DATASTORE_ID` in `backend/.env`.

### 3. Deploy to Google Cloud Run (One Command)
```powershell
.\deploy\deploy_cloud_run.ps1 -ProjectId <YOUR_GCP_PROJECT_ID>
```
*(Or `./deploy/deploy_cloud_run.sh` on Linux/macOS.)*
