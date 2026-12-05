#!/usr/bin/env bash
set -euo pipefail

repo=${GH_REPO:-RachEma-ux/Fadi}
issue=692
marker='<!-- fadi-file-ci-692 -->'

main_sha=$(gh api "repos/$repo/commits/main" --jq .sha)
main_ci=$(gh run list --repo "$repo" --branch main --commit "$main_sha" --workflow CI --event push \
  --limit 1 --json status,conclusion,url)
pulls=$(gh pr list --repo "$repo" --state open --limit 100 \
  --json number,url,isDraft,baseRefName,mergeStateStatus,statusCheckRollup)

main_line=$(
  jq -r --arg sha "${main_sha:0:8}" '
    if length == 0 then "**CI de main** · `\($sha)` · exécution non trouvée"
    else .[0] | "**CI de main** · `\($sha)` · [\(if .conclusion == "" then .status else .conclusion end)](\(.url))"
    end' <<< "$main_ci"
)
rows=$(
  jq -r '
    sort_by(.number)[] |
    "| [#\(.number)](\(.url)) | `\(.baseRefName)` | \(if .isDraft then "Brouillon · " else "" end)\(.mergeStateStatus) | \([(.statusCheckRollup // [])[] | select((.status // .state) as $s | $s == "IN_PROGRESS" or $s == "QUEUED" or $s == "PENDING" or $s == "REQUESTED" or $s == "WAITING" or $s == "EXPECTED")] | length) | \([(.statusCheckRollup // [])[] | select((.conclusion // .state) as $s | $s == "FAILURE" or $s == "ERROR" or $s == "TIMED_OUT" or $s == "ACTION_REQUIRED")] | length) |"
  ' <<< "$pulls"
)
report=$(
  printf '%s\n\n' "$marker"
  printf '### Relevé GitHub de la file\n\n%s\n' "$main_line"
  printf '\n| PR | Base | État GitHub | Contrôles en cours | Contrôles échoués |\n| --- | --- | --- | ---: | ---: |\n'
  printf '%s\n' "$rows"
  printf '\nLes annonces des auteurs et les décisions de fusion restent dans les commentaires de ce fil.\n'
)

if [[ ${1:-} != "--publier" ]]; then
  printf '%s\n' "$report"
  exit 0
fi

comments=$(gh api --paginate "repos/$repo/issues/$issue/comments?per_page=100")
comment=$(jq -sc --arg marker "$marker" '
  add // [] | map(select(.user.login == "github-actions[bot]" and (.body | startswith($marker)))) | last // empty
' <<< "$comments")

if [[ -z "$comment" ]]; then
  gh api --method POST "repos/$repo/issues/$issue/comments" -f body="$report" --jq .html_url
elif [[ $(jq -r .body <<< "$comment") != "$report" ]]; then
  id=$(jq -r .id <<< "$comment")
  gh api --method PATCH "repos/$repo/issues/comments/$id" -f body="$report" --jq .html_url
fi
