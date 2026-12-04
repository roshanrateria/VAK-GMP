#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKEND_ENV="${REPO_ROOT}/backend/.env"

get_dotenv_val() {
  local key="$1"
  if [[ -f "${BACKEND_ENV}" ]]; then
    grep -E "^${key}=" "${BACKEND_ENV}" | tail -n 1 | cut -d '=' -f2- | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"//' -e 's/"$//' || true
  fi
}

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-$(get_dotenv_val GOOGLE_CLOUD_PROJECT)}"
if [[ -z "${PROJECT_ID}" ]]; then
  PROJECT_ID="$(gcloud config get-value project 2>/dev/null || true)"
fi
if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: Set GOOGLE_CLOUD_PROJECT before deploying." >&2
  exit 1
fi

REGION="${GOOGLE_CLOUD_REGION:-us-central1}"
USE_VERTEX="${GOOGLE_GENAI_USE_VERTEXAI:-$(get_dotenv_val GOOGLE_GENAI_USE_VERTEXAI)}"
USE_VERTEX="${USE_VERTEX:-FALSE}"
VERTEX_DATASTORE_ID="${VERTEX_DATASTORE_ID:-$(get_dotenv_val VERTEX_DATASTORE_ID)}"
VERTEX_SEARCH_LOCATION="${VERTEX_SEARCH_LOCATION:-$(get_dotenv_val VERTEX_SEARCH_LOCATION)}"
VERTEX_SEARCH_LOCATION="${VERTEX_SEARCH_LOCATION:-global}"
GOOGLE_API_KEY="${GOOGLE_API_KEY:-$(get_dotenv_val GOOGLE_API_KEY)}"
GOOGLE_API_KEY_SECRET="${GOOGLE_API_KEY_SECRET:-}"
GEMINI_VISION_MODEL="${GEMINI_VISION_MODEL:-$(get_dotenv_val GEMINI_VISION_MODEL)}"
GEMINI_VISION_MODEL="${GEMINI_VISION_MODEL:-gemini-2.5-flash}"

echo "Enabling required Google Cloud APIs & Vertex/Discovery Engine IAM..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  aiplatform.googleapis.com \
  discoveryengine.googleapis.com \
  --project "${PROJECT_ID}"

PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format 'value(projectNumber)' 2>/dev/null || true)"
if [[ -n "${PROJECT_NUMBER}" ]]; then
  RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
  for role in roles/aiplatform.user roles/discoveryengine.viewer; do
    gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
      --member="serviceAccount:${RUNTIME_SA}" \
      --role="${role}" \
      --quiet >/dev/null || echo "WARN: Could not bind ${role} to ${RUNTIME_SA}"
  done
fi

echo "Deploying VAK-GMP to Cloud Run project=${PROJECT_ID} region=${REGION} ..."

ENV_VARS="GEMINI_LIVE_MODEL=gemini-3.8-live,GEMINI_VISION_MODEL=${GEMINI_VISION_MODEL},GEMINI_LIVE_VOICE=Aoede,GOOGLE_GENAI_USE_VERTEXAI=${USE_VERTEX},GOOGLE_CLOUD_PROJECT=${PROJECT_ID},GOOGLE_CLOUD_LOCATION=${REGION},VERTEX_SEARCH_LOCATION=${VERTEX_SEARCH_LOCATION},MAX_LIVE_SESSION_SECONDS=300"
if [[ -n "${VERTEX_DATASTORE_ID}" ]]; then
  ENV_VARS="${ENV_VARS},VERTEX_DATASTORE_ID=${VERTEX_DATASTORE_ID}"
fi
if [[ -n "${GOOGLE_API_KEY}" && -z "${GOOGLE_API_KEY_SECRET}" ]]; then
  ENV_VARS="${ENV_VARS},GOOGLE_API_KEY=${GOOGLE_API_KEY}"
fi

DEPLOY_ARGS=(
  run deploy vak-gmp-backend
  --source "${REPO_ROOT}/backend"
  --project "${PROJECT_ID}"
  --region "${REGION}"
  --allow-unauthenticated
  --session-affinity
  --no-use-http2
  --timeout=3600
  --min-instances=0
  --max-instances=1
  --concurrency=80
  --memory=1Gi
  --cpu=1
  --set-env-vars "${ENV_VARS}"
)
if [[ -n "${GOOGLE_API_KEY_SECRET}" ]]; then
  DEPLOY_ARGS+=(--set-secrets "GOOGLE_API_KEY=${GOOGLE_API_KEY_SECRET}:latest")
fi

# Step 1: Deploy Backend
gcloud "${DEPLOY_ARGS[@]}"
BACKEND_URL="$(gcloud run services describe vak-gmp-backend --project "${PROJECT_ID}" --region "${REGION}" --format 'value(status.url)' | sed 's:/*$::')"
WSS_URL="${BACKEND_URL/https:\/\//wss:\/\/}/ws/live"

# Step 2: Deploy Frontend with runtime backend URLs
gcloud run deploy vak-gmp-frontend \
  --source "${REPO_ROOT}" \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=1 \
  --memory=512Mi \
  --set-env-vars "BACKEND_HTTP_URL=${BACKEND_URL},BACKEND_WS_URL=${WSS_URL}"

FRONTEND_URL="$(gcloud run services describe vak-gmp-frontend --project "${PROJECT_ID}" --region "${REGION}" --format 'value(status.url)' | sed 's:/*$::')"

# Step 3: Patch Backend CORS
gcloud run services update vak-gmp-backend \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --update-env-vars "^|^CORS_ORIGINS=${FRONTEND_URL},http://localhost:3000|FRONTEND_ORIGIN=${FRONTEND_URL}"

# Step 4: Live Smoke Probe
echo ""
echo "VAK-GMP Backend URL : ${BACKEND_URL}"
echo "VAK-GMP Frontend URL: ${FRONTEND_URL}"
curl -fsS "${BACKEND_URL}/api/health" && echo ""
curl -fsS "${BACKEND_URL}/api/batches/B-409" | head -c 280 && echo "..."
curl -fsS "${FRONTEND_URL}/api/runtime-config" && echo ""
