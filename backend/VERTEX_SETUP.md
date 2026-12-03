# Vertex AI Search Setup for VAK-GMP SOP Grounding (~2 Minutes)

1. Generate the 3 GMP SOP PDFs locally (already generated in `backend/sop_corpus/`):
   ```powershell
   backend\.venv\Scripts\python.exe backend\scripts\generate_sop_corpus.py
   ```
2. Create a GCS bucket and upload the 3 PDFs (`SOP-CLN-204_Rev4_ACTIVE.pdf`, `SOP-CLN-204_Rev3_OBSOLETE.pdf`, `MFR-B409_Paracetamol_500mg.pdf`):
   ```powershell
   gcloud storage buckets create gs://vak-gmp-sops-demo --location=us-central1
   backend\.venv\Scripts\python.exe backend\scripts\upload_sops_to_gcs.py --bucket gs://vak-gmp-sops-demo
   ```
3. In Google Cloud Console -> **Agent Builder / AI Applications -> Data Stores -> Create Data Store -> Cloud Storage**:
   - Select `gs://vak-gmp-sops-demo/*.pdf` (unstructured documents with metadata/chunking).
   - Copy the resulting Data Store ID (e.g. `vak-gmp-sop-store_1740000000`).
4. Add to `backend/.env`:
   ```env
   GOOGLE_CLOUD_PROJECT=your-gcp-project-id
   VERTEX_DATASTORE_ID=vak-gmp-sop-store_1740000000
   VERTEX_SEARCH_LOCATION=global
   ```
5. Restart FastAPI. `query_gmp_sop` automatically queries Vertex AI Search (`source="vertex_ai_search"`), rejects `SOP-CLN-204_Rev3_OBSOLETE.pdf`, and falls back to `local_sop_index` cleanly whenever offline or unset.
