#!/bin/bash
# Repérage des PR candidates à une CI parallèle (phase 2 en réserve). LECTURE SEULE : ne lance, n'annule, ne pousse
# et ne fusionne rien ; ne change ni la règle de fusion (E-32) ni ci.yml. La veille le lance à chaque passage.
#
# Une paire de PR ouvertes est « éligible » quand les deux peuvent tourner en CI en même temps sans risque :
#   par PR  : pas brouillon ; base = main ; sans conflit avec main ; tête récente (au plus ECART_MAX fusions de main
#             absentes de la tête : la CI teste head.sha, pas la fusion) ; ne touche pas .github/workflows/ci.yml
#             (le nombre de jobs et les tranches changeraient) ;
#   par paire : aucun fichier commun ; pas les deux sur Planche.tsx ; pas les deux sur le catalogue de traductions
#             (messages.ts, en.json) ; pas les deux sur les migrations ou le schéma partagé ; pas les deux sur une
#             recette e2e de la même tranche (tout autre fichier de apps/web/e2e/ : bibliothèque, données, .mts, compte pour
#             toutes les tranches) ;
#             et la fusion des deux têtes entre elles est sans conflit.
# Limite des runners (dépôt public : 20 jobs simultanés, ~10 jobs par run) : jamais plus de 2 PR ensemble ; l'outil ne
# propose que des paires. Si la CI de main tourne, il le signale (une paire attendrait alors des runners).
#
# Usage : DEPOT=/home/user/Fadi bash ci-parallele.sh [--journal <fichier>]
# Variables : ECART_MAX (défaut 3) ; PR_LISTE=<fichier json> pour lire la liste des PR sans API (tests) ;
#             le json est un tableau de {"n":740,"draft":false,"base":"main","sha":"<40 car.>"}.
# Appels API : 1 pour la liste des PR, 1 pour la CI de main ; tout le reste en git local.
set -uo pipefail
cd "${DEPOT:-/home/user/Fadi}" || exit 1
R=${GH_REPO:-RachEma-ux/Fadi}
ECART_MAX=${ECART_MAX:-3}
journal=""; [ "${1:-}" = "--journal" ] && journal=${2:?fichier du journal}

re_ci='^\.github/workflows/ci\.yml$'
re_planche='(^|/)Planche\.tsx$'
re_trad='(^apps/web/src/.*/messages\.ts$|^apps/web/src/lib/i18n/en\.json$)'
re_schema='^apps/api/src/db/(migrations/|schema\.ts$|init\.sql|schema-migrations\.ts$)'
re_e2e='^apps/web/e2e/'

if [ -z "${PR_LISTE:-}" ]; then
  git fetch -q origin main || { echo "fetch impossible"; exit 2; }
  prs=$(gh api "repos/$R/pulls?state=open&per_page=100" \
    --jq '[.[]|{n:.number,draft:.draft,base:.base.ref,sha:.head.sha}]') || { echo "liste des PR illisible"; exit 2; }
else
  prs=$(cat "$PR_LISTE")
fi
main=$(git rev-parse origin/main)

# Tranche e2e de chaque recette, lue dans le ci.yml de main.
declare -A tranche
while read -r f t; do tranche[$f]=$t; done < <(git show origin/main:.github/workflows/ci.yml 2>/dev/null | awk '
  /^ *- name:/ { sh = "" }
  /matrix\.shard == / { s = $0; sub(/.*matrix\.shard == ./, "", s); sub(/[^a-z0-9-].*/, "", s); sh = s }
  sh != "" && match($0, /apps\/web\/e2e\/[A-Za-z0-9_.-]+\.m[jt]s/) { print substr($0, RSTART, RLENGTH), sh }')

declare -A sha fichiers groupes tranches
retenues=(); exclues=()
for l in $(jq -r 'sort_by(.n)[]|"\(.n):\(.draft):\(.base):\(.sha)"' <<< "$prs"); do
  IFS=: read -r n draft base s <<< "$l"
  if [ "$draft" = true ]; then exclues+=("#$n brouillon"); continue; fi
  if [ "$base" != main ]; then exclues+=("#$n empilée sur $base"); continue; fi
  git cat-file -e "$s^{commit}" 2>/dev/null || git fetch -q origin "+refs/pull/$n/head:refs/veille-ci/pr/$n" 2>/dev/null
  if ! git cat-file -e "$s^{commit}" 2>/dev/null; then exclues+=("#$n tête ${s:0:8} introuvable"); continue; fi
  if ! git merge-tree --write-tree "$main" "$s" >/dev/null 2>&1; then exclues+=("#$n en conflit avec main"); continue; fi
  mb=$(git merge-base "$main" "$s")
  ecart=$(git rev-list --count --first-parent "$mb..$main")
  if [ "$ecart" -gt "$ECART_MAX" ]; then exclues+=("#$n tête ancienne ($ecart fusions de main absentes, max $ECART_MAX)"); continue; fi
  f=$(git diff --name-only "$mb" "$s")
  if grep -Eq "$re_ci" <<< "$f"; then exclues+=("#$n touche ci.yml"); continue; fi
  g=""
  grep -Eq "$re_planche" <<< "$f" && g+=" Planche.tsx"
  grep -Eq "$re_trad" <<< "$f" && g+=" traductions"
  grep -Eq "$re_schema" <<< "$f" && g+=" migrations/schéma"
  t=""
  for e in $(grep -E "$re_e2e" <<< "$f"); do t+=" ${tranche[$e]:-toutes}"; done
  sha[$n]=$s; fichiers[$n]=$f; groupes[$n]=$g; tranches[$n]=$(tr ' ' '\n' <<< "$t" | sort -u | xargs)
  retenues+=("$n")
done

paires=(); refus=()
for ((i = 0; i < ${#retenues[@]}; i++)); do for ((j = i + 1; j < ${#retenues[@]}; j++)); do
  a=${retenues[i]}; b=${retenues[j]}; raisons=()
  communs=$(comm -12 <(sort <<< "${fichiers[$a]}") <(sort <<< "${fichiers[$b]}") | grep -v '^$')
  [ -n "$communs" ] && raisons+=("$(wc -l <<< "$communs") fichier(s) commun(s) dont $(head -1 <<< "$communs")")
  for grp in Planche.tsx traductions migrations/schéma; do
    [[ " ${groupes[$a]} " == *" $grp "* && " ${groupes[$b]} " == *" $grp "* ]] && raisons+=("les deux sur $grp")
  done
  for x in ${tranches[$a]}; do for y in ${tranches[$b]}; do
    if [ "$x" = "$y" ] || [ "$x" = toutes ] || [ "$y" = toutes ]; then raisons+=("recettes e2e dans la même tranche ($x/$y)"); break 2; fi
  done; done
  [ ${#raisons[@]} -eq 0 ] && ! git merge-tree --write-tree "${sha[$a]}" "${sha[$b]}" >/dev/null 2>&1 && raisons+=("conflit entre les deux têtes")
  if [ ${#raisons[@]} -eq 0 ]; then paires+=("#$a + #$b"); else refus+=("#$a + #$b : $(IFS=';'; echo "${raisons[*]}" | sed 's/;/ ; /g')"); fi
done; done

main_ci=""
if [ -z "${PR_LISTE:-}" ]; then
  main_ci=$(gh api "repos/$R/actions/runs?branch=main&event=push&per_page=5" \
    --jq '[.workflow_runs[]|select(.name=="CI")][0]|"\(.status) \(.head_sha[0:8])"' 2>/dev/null)
fi

rapport=$(
  echo "$(TZ=Europe/Zurich date '+%d.%m %H:%M') CI parallèle (repérage, main ${main:0:8}, écart max $ECART_MAX) :"
  if [ ${#paires[@]} -gt 0 ]; then
    vues=("${paires[@]:0:6}"); reste=$(( ${#paires[@]} - ${#vues[@]} ))
    echo "  paires éligibles (au plus 2 PR ensemble, par ancienneté) : $(printf '%s, ' "${vues[@]}" | sed 's/, $//')$([ $reste -gt 0 ] && echo " (+$reste)")"
    echo "  proposition : ${paires[0]}"
  else
    echo "  aucune paire éligible"
  fi
  case $main_ci in in_progress*|queued*) echo "  CI de main en cours (${main_ci#* }) : une paire attendrait des runners";; esac
  for e in "${exclues[@]}"; do echo "  exclue $e"; done
  for r in "${refus[@]}"; do echo "  paire refusée $r"; done
)
echo "$rapport"
[ -n "$journal" ] && echo "$rapport" >> "$journal"
exit 0
