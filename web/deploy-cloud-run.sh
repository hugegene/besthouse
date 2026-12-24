#!/usr/bin/env bash
# Puts the BestHouse website on Google Cloud Run, with the homes kept in Firestore.
# With no visitors nothing runs and nothing is charged (see README.md for the free amounts).
#
#   web/deploy-cloud-run.sh <google-cloud-project> [region]      default region: asia-southeast1 (Singapore)
#
# It shows what it will do and asks before doing anything. Run it again to update the website.
# The project must exist and have billing switched on.
set -euo pipefail
project=${1:?give the Google Cloud project id}
region=${2:-asia-southeast1}
service=besthouse
account="$service-website@$project.iam.gserviceaccount.com"
repo=${BESTHOUSE_REPO:-hugegene/besthouse} # where the plugin is installed from, shown on the "Add your home" page
cd "$(dirname "$0")/.."
g() { gcloud --project="$project" --quiet "$@"; }

number=$(gcloud projects describe "$project" --format='value(projectNumber)')
site=${BESTHOUSE_SITE_URL:-https://$service-$number.$region.run.app}

cat <<TEXT
This will, in the Google Cloud project "$project", using the account $(gcloud config get-value account 2>/dev/null):
  1. switch on Cloud Run, Cloud Build, Artifact Registry and Firestore
  2. create the Firestore database in $region if there is none (its place can never be changed)
  3. create the indexes the leaderboard needs
  4. create an account for the website that may only read and write the database
  5. build the website from this folder and make it PUBLIC at $site
     (at most 2 copies at once, none when there are no visitors)
TEXT
read -r -p 'Type "yes" to go on: ' answer
[ "$answer" = yes ] || { echo 'Nothing was done.'; exit 1; }

g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com

# In a new project it can take some minutes before Firestore lets even the owner in, so try for a while.
for try in $(seq 1 20); do
  g firestore databases describe --database='(default)' >/dev/null 2>&1 && break
  if out=$(g firestore databases create --database='(default)' --location="$region" --type=firestore-native 2>&1); then break; fi
  [ "$try" -lt 20 ] || { echo "$out" >&2; exit 1; }
  sleep 15
done

# Indexes: one per filter and order, from firestore.indexes.json. An index that is already there is fine.
node -e '
  for (const i of JSON.parse(require("fs").readFileSync("firestore.indexes.json")).indexes)
    console.log(i.fields.map((f) => `--field-config=field-path=${f.fieldPath},order=${f.order.toLowerCase()}`).join(" "));
' | while read -r fields; do
  # shellcheck disable=SC2086
  if ! out=$(g firestore indexes composite create --collection-group=homes --query-scope=collection $fields --async </dev/null 2>&1); then
    grep -qi 'already exists' <<<"$out" || { echo "$out" >&2; exit 1; }
  fi
done
# Long texts that are never searched need no index of their own.
for field in house_json result_json videos past_totals edit_key_hash; do
  g firestore indexes fields update "$field" --collection-group=homes --disable-indexes --async </dev/null
done

g iam service-accounts describe "$account" >/dev/null 2>&1 || {
  g iam service-accounts create "$service-website" --display-name='BestHouse website'
  sleep 10 # a new account takes a moment to be known everywhere
}
g projects add-iam-policy-binding "$project" --member="serviceAccount:$account" --role=roles/datastore.user --condition=None >/dev/null

deploy() {
  g run deploy "$service" --source=. --region="$region" --service-account="$account" --allow-unauthenticated \
    --min-instances=0 --max-instances=2 --concurrency=40 --cpu=1 --memory=512Mi --cpu-throttling --cpu-boost --timeout=60 \
    --set-env-vars="BESTHOUSE_STORE=firestore,BESTHOUSE_TRUST_PROXY=1,BESTHOUSE_SITE_URL=$site,BESTHOUSE_REPO=$repo"
}
# A short break in the internet connection should not end it: try up to three times.
deploy || { sleep 20; deploy; } || { sleep 20; deploy; }

# Old versions of the website would fill the free storage: keep the newest three.
policy=$(mktemp)
trap 'rm -f "$policy"' EXIT
cat > "$policy" <<'JSON'
[{"name":"keep-newest","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":3}},
 {"name":"delete-old","action":{"type":"Delete"},"condition":{"olderThan":"1d"}}]
JSON
g artifacts repositories set-cleanup-policies cloud-run-source-deploy --location="$region" --policy="$policy" --no-dry-run >/dev/null

echo "The website is at $site"
echo 'Waiting for the leaderboard indexes (the first time this takes some minutes) ...'
for _ in $(seq 1 60); do
  states=$(g firestore indexes composite list --format='value(state)')
  grep -q CREATING <<<"$states" || break
  sleep 15
done
if grep -q CREATING <<<"$states"; then echo 'They are still being built; until then the leaderboard shows an error.'; else echo 'The indexes are ready.'; fi
# When the scoring rules changed, the new version scores every home again. Keep asking until it is done.
echo 'Bringing the scores up to date ...'
for _ in $(seq 1 180); do
  answer=$(curl -s --max-time 60 -X POST "$site/api/rescore" || true)
  grep -q '"left":0[,}]' <<<"$answer" && break
  sleep 2
done
if grep -q '"left":0[,}]' <<<"$answer"; then echo "All homes are scored under the current rules: $answer"; else echo "Some homes are still waiting; the website goes on by itself: $answer"; fi
echo "Set a budget alert too: https://console.cloud.google.com/billing/budgets"
