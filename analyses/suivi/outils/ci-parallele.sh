#!/bin/bash
# CI parallèle (phase 2, accord de Roch du 7.12.2026 3 h 18) : au plus 2 PR en CI en même temps, fusionnées l'une après
# l'autre. LECTURE SEULE : l'outil ne lance, n'annule, ne pousse ni ne fusionne rien ; la veille agit sur son rapport.
# Règles : analyses/suivi/REGLES-VEILLE-GITHUB.md, § 4 ter.
#
# Mode repérage (défaut), à chaque passage de la veille : liste les paires de PR ouvertes qui peuvent tourner en CI
# ensemble, et pourquoi les autres sont écartées.
#   par PR    : pas brouillon ; base = main ; sans conflit avec main ; tête récente (au plus ECART_MAX fusions de main
#               absentes de la tête : la CI teste head.sha, pas la fusion) ; si elle touche ci.yml, seulement des
#               recettes (pas de job, de matrice, de runner ni de délai changés : le nombre de jobs doit rester connu) ;
#   par paire : aucun fichier commun ; pas les deux sur Planche.tsx, sur le catalogue de traductions (messages.ts,
#               en.json), sur ci.yml, ni sur les migrations ou le schéma partagé ; pas de recette e2e touchée dans une
#               même tranche (un fichier de apps/web/e2e/ qu'aucune tranche ne nomme : bibliothèque, données, .mts,
#               compte pour toutes) ; fusion des deux têtes entre elles sans conflit ;
#   matrice    : le contrôle « Analyse des conflits » (Matrice des fusions, analyse-conflits.yml) doit être publié sur
#               la tête de chaque PR, vert (compatible avec main), et ne nommer aucun conflit entre les deux PR
#               (« #a × #b »). Une matrice calculée sur un main plus ancien est signalée.
# Limite des runners (dépôt public : 20 jobs simultanés, ~10 jobs par run) : jamais plus de 2 PR ensemble.
#
# Mode seconde fusion : --seconde <B> <A> dit si B, testée en parallèle de A, peut fusionner maintenant (E-32 adapté) :
#   A fusionnée et contenue dans main ; CI push de la tête de main verte ; CI de la tête de B verte ; B sans conflit
#   avec main ; fichiers et groupes de B toujours disjoints de ceux de A ; retard de B toujours dans ECART_MAX ;
#   RETEST : la tête de B contient la fusion de A (main reporté dans B après la fusion de A) et sa CI y est verte ;
#   la CI de B est l'exécution du workflow ci.yml (event pull_request) dont head_sha est la tête de B et qui est rattachée
#   à la PR B vers main ; juste avant le verdict, main et B (état, brouillon, base, tête) sont relus : tout écart fait
#   attendre. Le verdict cite les SHA vérifiés. Code de sortie : 0 fusionnable, 3 attendre.
#
# Usage : DEPOT=/home/user/Fadi bash ci-parallele.sh [--journal <fichier>]
#         DEPOT=/home/user/Fadi bash ci-parallele.sh --seconde <B> <A> [--journal <fichier>]
# Variables : ECART_MAX (défaut 3) ; pour les tests, sans API : PR_LISTE=<json> (tableau de
#             {"n":740,"draft":false,"base":"main","sha":"<40 car.>"}), et pour --seconde FUSION_A=<sha du merge commit
#             de A>, CI_MAIN=<success|…>, et CI_B=<success|…> ou RUNS_B=<json des runs du workflow CI> ;
#             PR_LISTE_FINALE=<json> et MAIN_FINAL=<sha> simulent la relecture finale ; MATRICE=<json>
#             ({"740":{"conclusion":"success","summary":"…"}}), sans MATRICE la matrice n'est pas lue (tests seulement).
# Appels API : repérage 3 + 1 par PR retenue (matrice) ; seconde fusion 5 (PR A, PR B, CI de main, CI de B, relecture de B).
set -uo pipefail
cd "${DEPOT:-/home/user/Fadi}" || exit 1
R=${GH_REPO:-RachEma-ux/Fadi}
ECART_MAX=${ECART_MAX:-3}
mode=reperage; journal=""
while [ $# -gt 0 ]; do
  case $1 in
    --journal) journal=${2:?fichier du journal}; shift 2;;
    --seconde) mode=seconde; B=${2:?PR B}; A=${3:?PR A}; shift 3;;
    *) echo "argument inconnu : $1"; exit 2;;
  esac
done
hors_api() { [ -n "${PR_LISTE:-}" ]; }

re_ci='^\.github/workflows/ci\.yml$'
re_planche='(^|/)Planche\.tsx$'
re_trad='(^apps/web/src/.*/messages\.ts$|^apps/web/src/lib/i18n/en\.json$)'
re_schema='^apps/api/src/db/(migrations/|schema\.ts$|init\.sql|schema-migrations\.ts$)'
re_e2e='^apps/web/e2e/'

hors_api || git fetch -q origin main || { echo "fetch impossible"; exit 2; }
main=$(git rev-parse origin/main)

# etapes_ci <commit> recettes|squelette : découpe le ci.yml du commit en étapes (« - name: » et ses lignes plus indentées).
# Une étape de recette nomme une recette de apps/web/e2e/ et porte `matrix.shard == …`.
#   recettes  : une ligne « recette<TAB>tranche<TAB>texte de l'étape » par étape de recette ;
#   squelette : tout le reste, sans commentaires ni lignes vides (deux squelettes égaux = seules des recettes changent).
etapes_ci() { git show "$1:.github/workflows/ci.yml" 2>/dev/null | awk -v mode="$2" '
  function fin(  t, k, r) {
    if (n > 0) {
      if (rec != "" && sh != "") {
        # Une étape peut lancer plusieurs recettes : une ligne par recette, chacune avec sa tranche.
        if (mode == "recettes") { t = blk; gsub(/\n/, "\037", t); k = split(substr(rec, 2), r, " "); for (i = 1; i <= k; i++) print r[i] "\t" sh "\t" t }
      }
      else if (mode == "squelette") printf "%s", blk
    }
    n = 0; blk = ""; rec = ""; sh = ""
  }
  /^[[:space:]]*#/ || /^[[:space:]]*$/ { next }
  {
    match($0, /^ */); ind = RLENGTH
    if ($0 ~ /^ *- name:/) { fin(); n = 1; dash = ind; blk = $0 "\n" }
    else if (n > 0 && ind > dash) blk = blk $0 "\n"
    else { fin(); if (mode == "squelette") print }
    if (n > 0) {
      # Toutes les tranches nommées par l étape, condition composée comprise (a ou b).
      l = $0
      while (match(l, /matrix\.shard == .[a-z0-9-]+/)) {
        t = substr(l, RSTART + 17, RLENGTH - 17); if (index(" " sh " ", " " t " ") == 0) sh = (sh == "" ? t : sh " " t)
        l = substr(l, RSTART + RLENGTH)
      }
      l = $0
      while (match(l, /apps\/web\/e2e\/[A-Za-z0-9_.-]+\.m[jt]s/)) {
        f = substr(l, RSTART, RLENGTH); if (index(rec " ", " " f " ") == 0) rec = rec " " f
        l = substr(l, RSTART + RLENGTH)
      }
    }
  }
  END { fin() }'; }
# « recette tranche » d'après le ci.yml d'un commit.
# Une recette lancée par plusieurs étapes ou dans plusieurs tranches garde toutes ses tranches (liste séparée par « , »).
tranches_de() { etapes_ci "$1" recettes | cut -f1,2 | awk -F'\t' '{ gsub(/ /, ",", $2); print $1 " " $2 }'; }
declare -A tranche_main
while read -r f t; do tranche_main[$f]="${tranche_main[$f]:+${tranche_main[$f]},}$t"; done < <(tranches_de "$main")

declare -A sha fichiers groupes tranches motif
# groupes_de <liste de fichiers> : groupes « un seul à la fois » touchés.
groupes_de() {
  local g=""
  grep -Eq "$re_ci" <<< "$1" && g+=" ci.yml"
  grep -Eq "$re_planche" <<< "$1" && g+=" Planche.tsx"
  grep -Eq "$re_trad" <<< "$1" && g+=" traductions"
  grep -Eq "$re_schema" <<< "$1" && g+=" migrations/schéma"
  echo "$g"
}
# ordre_tranches <commit> : « tranche<TAB>recettes dans l'ordre du ci.yml », une ligne par tranche.
ordre_tranches() { etapes_ci "$1" recettes | awk -F'\t' '
  { k = split($2, ts, " "); for (i = 1; i <= k; i++) { if (!(ts[i] in seq)) ordre[++m] = ts[i]; seq[ts[i]] = seq[ts[i]] " " $1 } }
  END { for (i = 1; i <= m; i++) print ordre[i] "\t" seq[ordre[i]] }'; }
# tranches_touchees <liste de fichiers> <commit dont le ci.yml fait foi> <commit de base> : tranches e2e touchées.
#   - fichier de apps/web/e2e/ : union de ses tranches dans le ci.yml de la tête ET dans celui de main (la CI de la PR
#     peut tourner sur la fusion avec main, où une recette déplacée sur main a sa nouvelle tranche) ; sinon « toutes » ;
#   - ci.yml : étapes de recette ajoutées, retirées ou modifiées (ancienne et nouvelle tranche), et toute tranche dont
#     l'ordre des recettes change (une permutation sans changement de corps compte).
tranches_touchees() {
  local e t="" x y u; declare -A tr=()
  while read -r x y; do [ -n "$x" ] && tr[$x]="${tr[$x]:+${tr[$x]},}$y"; done < <(tranches_de "$2")
  for e in $(grep -E "$re_e2e" <<< "$1"); do
    u="${tr[$e]:-},${tranche_main[$e]:-}"; [ "$u" = "," ] && u=toutes
    t+=" $u"
  done
  if grep -Eq "$re_ci" <<< "$1"; then
    t+=" $(comm -3 <(etapes_ci "$3" recettes | sort) <(etapes_ci "$2" recettes | sort) | sed 's/^\t//' | cut -f2 | xargs)"
    t+=" $(comm -3 <(ordre_tranches "$3" | sort) <(ordre_tranches "$2" | sort) | sed 's/^\t//' | cut -f1 | xargs)"
  fi
  tr ' ,' '\n\n' <<< "$t" | sed '/^$/d' | sort -u | xargs
}
# analyser <n> <sha> : remplit fichiers/groupes/tranches[n], ou motif[n] si la PR est écartée.
analyser() {
  local n=$1 s=$2 mb ecart f
  git cat-file -e "$s^{commit}" 2>/dev/null || git fetch -q origin "+refs/pull/$n/head:refs/veille-ci/pr/$n" 2>/dev/null
  git cat-file -e "$s^{commit}" 2>/dev/null || { motif[$n]="tête ${s:0:8} introuvable"; return; }
  git merge-tree --write-tree "$main" "$s" >/dev/null 2>&1 || { motif[$n]="en conflit avec main"; return; }
  mb=$(git merge-base "$main" "$s")
  ecart=$(git rev-list --count --first-parent "$mb..$main")
  [ "$ecart" -gt "$ECART_MAX" ] && { motif[$n]="tête ancienne ($ecart fusions de main absentes, max $ECART_MAX)"; return; }
  f=$(git diff --name-only "$mb" "$s")
  if grep -Eq "$re_ci" <<< "$f" && [ "$(etapes_ci "$mb" squelette)" != "$(etapes_ci "$s" squelette)" ]; then
    motif[$n]="change ci.yml hors des étapes de recette (jobs, conditions, matrice ou runners)"; return
  fi
  sha[$n]=$s; fichiers[$n]=$f; groupes[$n]=$(groupes_de "$f"); tranches[$n]=$(tranches_touchees "$f" "$s" "$mb")
}

# raisons_paire <a> <b> : une raison par ligne (rien = paire compatible).
raisons_paire() {
  local a=$1 b=$2 communs grp x y
  communs=$(comm -12 <(sort <<< "${fichiers[$a]}") <(sort <<< "${fichiers[$b]}") | grep -v '^$')
  [ -n "$communs" ] && echo "$(wc -l <<< "$communs") fichier(s) commun(s) dont $(head -1 <<< "$communs")"
  for grp in ci.yml Planche.tsx traductions migrations/schéma; do
    [[ " ${groupes[$a]} " == *" $grp "* && " ${groupes[$b]} " == *" $grp "* ]] && echo "les deux sur $grp"
  done
  for x in ${tranches[$a]}; do for y in ${tranches[$b]}; do
    if [ "$x" = "$y" ] || [ "$x" = toutes ] || [ "$y" = toutes ]; then echo "recettes e2e dans la même tranche ($x/$y)"; return; fi
  done; done
}
joindre() { sed '/^$/d' <<< "$1" | paste -sd ';' | sed 's/;/ ; /g'; }
publier() { echo "$1"; [ -n "$journal" ] && echo "$1" >> "$journal"; return 0; }
heure() { TZ=Europe/Zurich date '+%d.%m %H:%M'; }
# lire_b [json de test] : état de la PR B, {sha,draft,base} si ouverte, sinon {}.
lire_b() {
  local r
  if [ -n "${1:-}" ]; then r=$(jq -c ".[]|select(.n==$B)|{sha,draft,base}" "$1")
  else r=$(gh api "repos/$R/pulls/$B" --jq 'if .state=="open" then {sha:.head.sha,draft:.draft,base:.base.ref} else empty end'); fi
  echo "${r:-"{}"}"
}
# ci_de_b <json des runs du workflow CI> <tête de B> <numéro de B> : « conclusion id » de la dernière exécution
# pull_request sur cette tête exacte et rattachée à la PR B vers main ; « absente - » sinon.
ci_de_b() {
  jq -r --arg sha "$2" --argjson n "$3" '[.workflow_runs[]
      | select(.head_sha == $sha and .event == "pull_request"
               and any(.pull_requests[]?; .number == $n and .base.ref == "main"))]
    | sort_by(.run_started_at) | last
    | if . == null then "absente -" else "\(if .status != "completed" then .status else .conclusion end) \(.id)" end' <<< "$1"
}

if [ $mode = seconde ]; then
  if hors_api; then
    fa=${FUSION_A?}; ci_main=${CI_MAIN:?}
    pr_b=$(lire_b "$PR_LISTE")
  else
    fa=$(gh api "repos/$R/pulls/$A" --jq 'if .merged then .merge_commit_sha else "" end')
    pr_b=$(lire_b)
    # Workflow ci.yml interrogé directement : une pagination de tous les workflows peut masquer la CI (per_page).
    ci_main=$(gh api "repos/$R/actions/workflows/ci.yml/runs?branch=main&event=push&head_sha=$main&per_page=10" \
      --jq '.workflow_runs|sort_by(.run_started_at)|last|if .==null then "absente" elif .status!="completed" then .status else .conclusion end')
  fi
  sb=$(jq -r '.sha // empty' <<< "$pr_b")
  ci_b=absente; run_b=""
  if [ -n "$sb" ]; then
    if hors_api && [ -z "${RUNS_B:-}" ]; then ci_b=${CI_B:?}
    else
      if hors_api; then runs=$(cat "$RUNS_B")
      else runs=$(gh api "repos/$R/actions/workflows/ci.yml/runs?head_sha=$sb&event=pull_request&per_page=30"); fi
      read -r ci_b run_b < <(ci_de_b "$runs" "$sb" "$B")
    fi
  fi
  att=()
  # B doit rester une PR prête vers main (revue de Dot sur #764).
  [ "$(jq -r '.draft // false' <<< "$pr_b")" = true ] && att+=("#$B en brouillon")
  b_base=$(jq -r '.base // empty' <<< "$pr_b"); [ -n "$b_base" ] && [ "$b_base" != main ] && att+=("#$B empilée sur $b_base")
  if [ -z "$fa" ]; then att+=("#$A pas encore fusionnée")
  elif ! git merge-base --is-ancestor "$fa" "$main" 2>/dev/null; then att+=("fusion de #$A absente de main ${main:0:8}"); fi
  [ -z "$sb" ] && att+=("#$B fermée ou introuvable")
  [ "$ci_main" = success ] || att+=("CI de main ${main:0:8} : $ci_main (E-32 adapté : main verte avec #$A)")
  [ "$ci_b" = success ] || att+=("CI de #$B : $ci_b")
  # Retest : la tête de B doit contenir A. On récupère B d'abord ; si la vérification ne peut pas se faire, B attend.
  if [ -n "$sb" ]; then
    git cat-file -e "$sb^{commit}" 2>/dev/null || git fetch -q origin "+refs/pull/$B/head:refs/veille-ci/pr/$B" 2>/dev/null
    git cat-file -e "$sb^{commit}" 2>/dev/null || att+=("tête ${sb:0:8} de #$B introuvable")
  fi
  if [ -n "$fa" ]; then
    git cat-file -e "$fa^{commit}" 2>/dev/null || git fetch -q origin "$fa" 2>/dev/null
    git cat-file -e "$fa^{commit}" 2>/dev/null || att+=("fusion ${fa:0:8} de #$A introuvable")
  fi
  if [ -n "$fa" ] && [ -n "$sb" ] && git cat-file -e "$sb^{commit}" 2>/dev/null && git cat-file -e "$fa^{commit}" 2>/dev/null \
    && ! git merge-base --is-ancestor "$fa" "$sb"; then
    att+=("retest requis : reporter main (avec #$A) dans #$B, puis CI verte sur la nouvelle tête")
  fi
  if [ -n "$fa" ] && [ -n "$sb" ]; then
    analyser "$B" "$sb"
    if [ -n "${motif[$B]:-}" ]; then att+=("#$B ${motif[$B]}")
    elif git cat-file -e "$fa^{commit}" 2>/dev/null; then
      # Le diff de A est celui de son merge commit (premier parent → fusion).
      fichiers[$A]=$(git diff --name-only "$fa^1" "$fa"); groupes[$A]=$(groupes_de "${fichiers[$A]}")
      tranches[$A]=$(tranches_touchees "${fichiers[$A]}" "$fa" "$fa^1")
      r=$(raisons_paire "$A" "$B"); [ -n "$r" ] && att+=("paire devenue incompatible : $(joindre "$r")")
    fi
  fi
  # Relecture juste avant le verdict : main et B ne doivent pas avoir bougé depuis les contrôles.
  if [ ${#att[@]} -eq 0 ]; then
    if hors_api; then pr_fin=$(lire_b "${PR_LISTE_FINALE:-$PR_LISTE}"); main_fin=${MAIN_FINAL:-$main}
    else pr_fin=$(lire_b); main_fin=$(git ls-remote origin refs/heads/main | cut -f1); fi
    [ "$main_fin" = "$main" ] || att+=("main a changé pendant la lecture (${main:0:8} → ${main_fin:0:8})")
    [ "$(jq -cS . <<< "$pr_fin")" = "$(jq -cS . <<< "$pr_b")" ] \
      || att+=("#$B a changé pendant la lecture (tête ${sb:0:8} → $(jq -r '.sha // "fermée"' <<< "$pr_fin" | cut -c1-8))")
  fi
  if [ ${#att[@]} -eq 0 ]; then
    publier "$(heure) CI parallèle, seconde fusion : #$B FUSIONNABLE après #$A (tête de #$B $sb, main $main verte avec #$A, CI de #$B${run_b:+ run $run_b} verte sur cette tête, fichiers disjoints)"
    exit 0
  fi
  publier "$(heure) CI parallèle, seconde fusion : #$B ATTEND ($(printf '%s ; ' "${att[@]}" | sed 's/ ; $//'))"
  exit 3
fi

if hors_api; then prs=$(cat "$PR_LISTE"); else
  prs=$(gh api "repos/$R/pulls?state=open&per_page=100" \
    --jq '[.[]|{n:.number,draft:.draft,base:.base.ref,sha:.head.sha}]') || { echo "liste des PR illisible"; exit 2; }
fi
declare -A matrice; perimees=()
retenues=(); exclues=()
for l in $(jq -r 'sort_by(.n)[]|"\(.n):\(.draft):\(.base):\(.sha)"' <<< "$prs"); do
  IFS=: read -r n draft base s <<< "$l"
  if [ "$draft" = true ]; then exclues+=("#$n brouillon"); continue; fi
  if [ "$base" != main ]; then exclues+=("#$n empilée sur $base"); continue; fi
  analyser "$n" "$s"
  if [ -n "${motif[$n]:-}" ]; then exclues+=("#$n ${motif[$n]}"); continue; fi
  if [ -n "${MATRICE+x}" ] || ! hors_api; then
    if hors_api; then m=$(jq -c --arg n "$n" '.[$n] // empty' "$MATRICE")
    else m=$(gh api "repos/$R/commits/$s/check-runs?check_name=Analyse%20des%20conflits" \
      --jq '[.check_runs[]|select(.status=="completed")][0]|if .==null then empty else {conclusion,title:.output.title,summary:.output.summary} end')
    fi
    if [ -z "$m" ]; then exclues+=("#$n matrice des fusions absente sur la tête"); continue; fi
    # « Analyse indisponible » (run de la matrice tombé, p. ex. une tête changée pendant la lecture) n'est pas un conflit.
    if [ "$(jq -r .conclusion <<< "$m")" != success ]; then
      exclues+=("#$n matrice : $(jq -r 'if (.title // "") == "" or .title == "Conflit avec main" then "conflit avec main" else .title end' <<< "$m")"); continue
    fi
    matrice[$n]=$(jq -r '.summary // ""' <<< "$m")
    mb_mat=$(grep -oE 'main `[0-9a-f]{40}`' <<< "${matrice[$n]}" | head -1 | grep -oE '[0-9a-f]{40}')
    [ -n "$mb_mat" ] && [ "$mb_mat" != "$main" ] && perimees+=("#$n (${mb_mat:0:8})")
  fi
  retenues+=("$n")
done

paires=(); refus=()
for ((i = 0; i < ${#retenues[@]}; i++)); do for ((j = i + 1; j < ${#retenues[@]}; j++)); do
  a=${retenues[i]}; b=${retenues[j]}
  r=$(raisons_paire "$a" "$b")
  for x in "${matrice[$a]:-}" "${matrice[$b]:-}"; do
    grep -qE "#$a × #$b([^0-9]|$)|#$b × #$a([^0-9]|$)" <<< "$x" && { r+=$'\n'"matrice : conflit #$a × #$b"; break; }
  done
  [ -z "$r" ] && ! git merge-tree --write-tree "${sha[$a]}" "${sha[$b]}" >/dev/null 2>&1 && r="conflit entre les deux têtes"
  if [ -z "$r" ]; then paires+=("#$a + #$b"); else refus+=("#$a + #$b : $(joindre "$r")"); fi
done; done

main_ci=""
hors_api || main_ci=$(gh api "repos/$R/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=1" \
  --jq '.workflow_runs[0]|"\(.status) \(.head_sha[0:8])"' 2>/dev/null)

# Relecture des têtes juste avant le rapport : une paire dont une tête a bougé n'est plus proposée.
if hors_api; then prs_fin=$(cat "${PR_LISTE_FINALE:-$PR_LISTE}"); main_fin=${MAIN_FINAL:-$main}
else
  prs_fin=$(gh api "repos/$R/pulls?state=open&per_page=100" --jq '[.[]|{n:.number,draft:.draft,base:.base.ref,sha:.head.sha}]')
  main_fin=$(git ls-remote origin refs/heads/main | cut -f1)
fi
gardees=()
for p in "${paires[@]}"; do
  a=${p%% + *}; a=${a#\#}; b=${p##* + #}; bouge=""
  for x in $a $b; do
    [ "$(jq -r --argjson n "$x" '.[]|select(.n==$n and .draft==false and .base=="main").sha' <<< "$prs_fin")" = "${sha[$x]}" ] \
      || bouge+=" #$x"
  done
  if [ -n "$bouge" ]; then refus+=("$p : tête changée pendant la lecture ($bouge )")
  else gardees+=("$p"); fi
done
paires=("${gardees[@]}")
[ "$main_fin" = "$main" ] || paires=()

rapport=$(
  echo "$(heure) CI parallèle (repérage, main ${main:0:8}, écart max $ECART_MAX) :"
  [ "$main_fin" = "$main" ] || echo "  main a changé pendant la lecture (${main:0:8} → ${main_fin:0:8}) : relancer avant d'agir"
  if [ ${#paires[@]} -gt 0 ]; then
    vues=("${paires[@]:0:6}"); reste=$(( ${#paires[@]} - ${#vues[@]} ))
    echo "  paires éligibles (au plus 2 PR ensemble, par ancienneté) : $(printf '%s, ' "${vues[@]}" | sed 's/, $//')$([ $reste -gt 0 ] && echo " (+$reste)")"
    a=${paires[0]%% + *}; a=${a#\#}; b=${paires[0]##* + #}
    echo "  proposition : ${paires[0]} (têtes vérifiées : #$a ${sha[$a]:0:12}, #$b ${sha[$b]:0:12})"
  else
    echo "  aucune paire éligible"
  fi
  case $main_ci in in_progress*|queued*) echo "  CI de main en cours (${main_ci#* }) : une paire attendrait des runners";; esac
  [ ${#perimees[@]} -gt 0 ] && echo "  matrice calculée sur un main plus ancien pour ${perimees[*]} : contrôle git local fait sur ${main:0:8}"
  for e in "${exclues[@]}"; do echo "  exclue $e"; done
  for r in "${refus[@]}"; do echo "  paire refusée $r"; done
)
publier "$rapport"
exit 0
