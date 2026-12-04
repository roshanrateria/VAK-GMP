param(
    [string]$ProjectId = $env:GOOGLE_CLOUD_PROJECT,
    [string]$Region = "us-central1",
    [string]$VertexDatastoreId = $env:VERTEX_DATASTORE_ID,
    [string]$GoogleApiKey = $env:GOOGLE_API_KEY,
    [string]$ApiKeySecretName = $env:GOOGLE_API_KEY_SECRET
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$BackendEnv = Join-Path $RepoRoot "backend\.env"

function Get-DotEnvValue([string]$FilePath, [string]$Key) {
    if (-not (Test-Path $FilePath)) { return "" }
    foreach ($line in Get-Content $FilePath) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) { continue }
        if ($trimmed.StartsWith("$Key=")) {
            return $trimmed.Substring($Key.Length + 1).Trim().Trim('"').Trim("'")
        }
    }
    return ""
}

if (-not $ProjectId) { $ProjectId = Get-DotEnvValue $BackendEnv "GOOGLE_CLOUD_PROJECT" }
if (-not $ProjectId) { $ProjectId = (& gcloud config get-value project 2>$null).Trim() }
if (-not $ProjectId) { throw "Set GOOGLE_CLOUD_PROJECT or pass -ProjectId." }

if (-not $VertexDatastoreId) { $VertexDatastoreId = Get-DotEnvValue $BackendEnv "VERTEX_DATASTORE_ID" }
if (-not $GoogleApiKey -and -not $ApiKeySecretName) {
    $GoogleApiKey = Get-DotEnvValue $BackendEnv "GOOGLE_API_KEY"
}
$UseVertex = Get-DotEnvValue $BackendEnv "GOOGLE_GENAI_USE_VERTEXAI"
if (-not $UseVertex) { $UseVertex = if ($env:GOOGLE_GENAI_USE_VERTEXAI) { $env:GOOGLE_GENAI_USE_VERTEXAI } else { "FALSE" } }
$VertexLocation = Get-DotEnvValue $BackendEnv "VERTEX_SEARCH_LOCATION"
if (-not $VertexLocation) { $VertexLocation = "global" }
$VisionModel = Get-DotEnvValue $BackendEnv "GEMINI_VISION_MODEL"
if (-not $VisionModel) { $VisionModel = if ($env:GEMINI_VISION_MODEL) { $env:GEMINI_VISION_MODEL } else { "gemini-2.5-flash" } }

Write-Host "Enabling required Google Cloud APIs & Vertex/Discovery Engine IAM..." -ForegroundColor Cyan
& gcloud services enable `
    run.googleapis.com `
    cloudbuild.googleapis.com `
    aiplatform.googleapis.com `
    discoveryengine.googleapis.com `
    --project $ProjectId
if ($LASTEXITCODE -ne 0) { throw "Failed to enable required Google Cloud APIs." }

$ProjectNumber = (& gcloud projects describe $ProjectId --format "value(projectNumber)").Trim()
if ($ProjectNumber) {
    $RuntimeSa = "$ProjectNumber-compute@developer.gserviceaccount.com"
    foreach ($role in @("roles/aiplatform.user", "roles/discoveryengine.viewer")) {
        & gcloud projects add-iam-policy-binding $ProjectId `
            --member "serviceAccount:$RuntimeSa" `
            --role $role `
            --quiet | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-Warning "Could not bind $role to $RuntimeSa (may already exist or lack IAM admin)."
        }
    }
}

Write-Host "Deploying VAK-GMP to Cloud Run project=$ProjectId region=$Region ..." -ForegroundColor Cyan

# Step 1: Deploy Backend (vak-gmp-backend)
$backendEnvPairs = @(
    "GEMINI_LIVE_MODEL=gemini-3.8-live",
    "GEMINI_VISION_MODEL=$VisionModel",
    "GEMINI_LIVE_VOICE=Aoede",
    "GOOGLE_GENAI_USE_VERTEXAI=$UseVertex",
    "GOOGLE_CLOUD_PROJECT=$ProjectId",
    "GOOGLE_CLOUD_LOCATION=$Region",
    "VERTEX_SEARCH_LOCATION=$VertexLocation",
    "MAX_LIVE_SESSION_SECONDS=300"
)
if ($VertexDatastoreId) { $backendEnvPairs += "VERTEX_DATASTORE_ID=$VertexDatastoreId" }
if ($GoogleApiKey -and -not $ApiKeySecretName) { $backendEnvPairs += "GOOGLE_API_KEY=$GoogleApiKey" }

$backendArgs = @(
    "run", "deploy", "vak-gmp-backend",
    "--source", (Join-Path $RepoRoot "backend"),
    "--project", $ProjectId,
    "--region", $Region,
    "--allow-unauthenticated",
    "--session-affinity",
    "--no-use-http2",
    "--timeout=3600",
    "--min-instances=0",
    "--max-instances=1",
    "--concurrency=80",
    "--memory=1Gi",
    "--cpu=1",
    "--set-env-vars", ($backendEnvPairs -join ",")
)
if ($ApiKeySecretName) {
    $backendArgs += @("--set-secrets", "GOOGLE_API_KEY=${ApiKeySecretName}:latest")
}

& gcloud @backendArgs
if ($LASTEXITCODE -ne 0) { throw "Backend Cloud Run deploy failed." }

$BackendUrl = (& gcloud run services describe vak-gmp-backend --project $ProjectId --region $Region --format "value(status.url)").Trim().TrimEnd("/")
if (-not $BackendUrl) { throw "Failed to resolve vak-gmp-backend URL." }
$WssUrl = ($BackendUrl -replace "^https://", "wss://") + "/ws/live"

# Step 2: Deploy Frontend (vak-gmp-frontend) with runtime backend URLs
& gcloud run deploy vak-gmp-frontend `
    --source $RepoRoot `
    --project $ProjectId `
    --region $Region `
    --allow-unauthenticated `
    --min-instances=0 `
    --max-instances=1 `
    --memory=512Mi `
    --set-env-vars "BACKEND_HTTP_URL=$BackendUrl,BACKEND_WS_URL=$WssUrl"
if ($LASTEXITCODE -ne 0) { throw "Frontend Cloud Run deploy failed." }

$FrontendUrl = (& gcloud run services describe vak-gmp-frontend --project $ProjectId --region $Region --format "value(status.url)").Trim().TrimEnd("/")

# Step 3: Patch Backend CORS with Frontend URL
& gcloud run services update vak-gmp-backend `
    --project $ProjectId `
    --region $Region `
    --update-env-vars "^|^CORS_ORIGINS=$FrontendUrl,http://localhost:3000|FRONTEND_ORIGIN=$FrontendUrl"
if ($LASTEXITCODE -ne 0) { throw "CORS update failed." }

# Step 4: Live Smoke Probe
Write-Host ""
Write-Host "VAK-GMP Backend URL : $BackendUrl" -ForegroundColor Green
Write-Host "VAK-GMP Frontend URL: $FrontendUrl" -ForegroundColor Green

$health = Invoke-RestMethod "$BackendUrl/api/health"
$batch = Invoke-RestMethod "$BackendUrl/api/batches/B-409"
$runtimeCfg = Invoke-RestMethod "$FrontendUrl/api/runtime-config"

Write-Host "Health        : model=$($health.model) sop_source=$($health.sop_source) cap=$($health.max_live_session_seconds)s"
Write-Host "Batch B-409   : status=$($batch.batch.status) steps=$($batch.ebmr_entries.Count) chain_valid=$($batch.chain_valid)"
Write-Host "RuntimeConfig : httpUrl=$($runtimeCfg.httpUrl) wsUrl=$($runtimeCfg.wsUrl)"
