#!/usr/bin/env bash
# Puts the menu scraper + OCR (menu-scraper/) on Google Cloud Run. Run it in Google Cloud Shell, from the folder
# that holds menu-scraper/. It scales to zero and never runs more than one copy, to keep it inside the free tier.
# Safe to run again (that's also how to update): the key already on the service is kept.
set -euo pipefail

PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-australia-southeast1}"
NAME=menu-hauler-scraper
SRC="$(cd "$(dirname "$0")" && pwd)/menu-scraper"
[ -d "$SRC" ] || SRC="$(cd "$(dirname "$0")/.." && pwd)/menu-scraper"
[ -f "$SRC/Dockerfile" ] || { echo "Can't find menu-scraper/Dockerfile"; exit 1; }
[ -n "$PROJECT" ] || { echo "No project picked. Run: PROJECT=your-project-id bash cloudrun.sh"; exit 1; }
echo "Project: $PROJECT   Region: $REGION"

gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJECT"

# the account that builds the container needs the Cloud Run Builder role
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:${NUMBER}-compute@developer.gserviceaccount.com" \
  --role=roles/run.builder --condition=None --quiet >/dev/null

KEY=$(gcloud run services describe "$NAME" --project "$PROJECT" --region "$REGION" --format=json 2>/dev/null |
  python3 -c 'import json,sys; print(next((e.get("value","") for e in json.load(sys.stdin)["spec"]["template"]["spec"]["containers"][0].get("env",[]) if e["name"]=="API_KEY"),""))' 2>/dev/null || true)
[ -n "$KEY" ] || KEY=$(openssl rand -hex 32)

# --no-invoker-iam-check: the website calls it over the internet; the app refuses anything without API_KEY.
# (--allow-unauthenticated needs an "allUsers" grant, which the organisation's sharing policy blocks: 403.)
gcloud run deploy "$NAME" --source "$SRC" --project "$PROJECT" --region "$REGION" \
  --no-invoker-iam-check --execution-environment gen2 \
  --memory 2Gi --cpu 1 --cpu-boost --min-instances 0 --max-instances 1 --concurrency 2 --timeout 180 \
  --set-env-vars "ENABLE_BROWSER=1,ENABLE_OCR=1,LOG_LEVEL=INFO,API_KEY=$KEY"

URL=$(gcloud run services describe "$NAME" --project "$PROJECT" --region "$REGION" --format='value(status.url)')
echo
echo "Checking it..."
curl -fsS -m 180 "$URL/health" && echo
echo "Without the key it should say 401: $(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{"url":"https://example.com"}' "$URL/v1/menu")"
echo
echo "Now set these two on the Cloudflare Worker 'menurunner' (Settings > Variables and Secrets):"
echo "  SERVER_URL = $URL"
echo "  SERVER_KEY = $KEY"
