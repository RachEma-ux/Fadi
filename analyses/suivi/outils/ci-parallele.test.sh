#!/bin/bash
# Test de ci-parallele.sh sur un dépôt synthétique (aucun appel réseau ni API) : un cas par critère.
# Usage : bash ci-parallele.test.sh   → « ci-parallele : N contrôles réussis » ou la liste des échecs (code 1).
set -uo pipefail
outil=$(cd "$(dirname "$0")" && pwd)/ci-parallele.sh
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
cd "$d" && git init -q -b main && git config user.email t@t && git config user.name t
ecrire() { mkdir -p "$(dirname "$1")"; echo "$2" > "$1"; }
valider() { git add -A && git commit -qm "$1"; }

mkdir -p .github/workflows
cat > .github/workflows/ci.yml <<'EOF'
jobs:
  validate:
    if: ${{ github.event_name == 'push' }}
    steps:
      - name: Tests
        run: npm test
  e2e:
    steps:
      - name: Recette a
        if: ${{ matrix.shard == 'planche' }}
        run: node apps/web/e2e/a.mjs
      - name: Recette b
        if: ${{ matrix.shard == 'p2' }}
        run: node apps/web/e2e/b.mjs
      - name: Recette c
        if: ${{ matrix.shard == 'planche' }}
        run: node apps/web/e2e/c.mjs
      - name: Recettes d et e (une étape, deux recettes)
        if: ${{ matrix.shard == 'p2' }}
        run: |
          node apps/web/e2e/d.mjs
          node apps/web/e2e/e.mjs
      - name: Recette g en planche
        if: ${{ matrix.shard == 'planche' }}
        run: node apps/web/e2e/g.mjs
      - name: Recette g en p2
        if: ${{ matrix.shard == 'p2' }}
        run: node apps/web/e2e/g.mjs
      - name: Recette h, condition composée
        if: ${{ matrix.shard == 'atelier' || matrix.shard == 'complements' }}
        run: node apps/web/e2e/h.mjs
EOF
for f in apps/web/e2e/a.mjs apps/web/e2e/b.mjs apps/web/e2e/c.mjs apps/web/e2e/d.mjs apps/web/e2e/e.mjs apps/web/e2e/g.mjs apps/web/e2e/h.mjs apps/web/e2e/lib-x.mjs z.txt x1.txt \
  apps/web/src/modules/sandbox/planche/Planche.tsx apps/web/src/modules/sandbox/messages.ts apps/web/src/lib/i18n/en.json \
  apps/api/src/db/migrations/0001_init.sql; do ecrire "$f" base; done
valider base
# Contenu dérivé du numéro de branche (déterministe : deux branches sur un même fichier entrent toujours en conflit).
branche() { local num=$1; git checkout -q -b "pr$1" "$2"; shift 2; while [ $# -gt 0 ]; do ecrire "$1" "pr $num"; shift; done; valider pr; git checkout -q main; }
b0=$(git rev-parse HEAD)
branche 15 "$b0" ancien.txt
branche 6 "$b0" z.txt
for i in 1 2 3 4; do ecrire "main$i.txt" x; [ $i = 1 ] && ecrire z.txt "main"; valider "fusion $i"; done
git update-ref refs/remotes/origin/main main
m=main
branche 1 $m x1.txt
branche 2 $m x2.txt
branche 3 $m x3.txt
branche 4 $m x4.txt
branche 5 $m .github/workflows/ci.yml
branche 7 $m apps/web/src/modules/sandbox/messages.ts
branche 8 $m apps/web/src/lib/i18n/en.json
branche 9 $m apps/api/src/db/migrations/0002_a.sql
branche 10 $m apps/api/src/db/migrations/0002_b.sql
branche 11 $m apps/web/e2e/a.mjs
branche 12 $m apps/web/e2e/c.mjs
branche 13 $m apps/web/e2e/lib-x.mjs
branche 14 $m x1.txt
branche 16 $m apps/web/e2e/b.mjs
branche 17 $m apps/web/src/modules/sandbox/planche/Planche.tsx
recette_ci() { git checkout -q -b "pr$1" main; printf '      - name: Recette %s\n        if: ${{ matrix.shard == %s }}\n        run: node apps/web/e2e/%s\n' "$2" "'$3'" "$2" >> .github/workflows/ci.yml; ecrire "apps/web/e2e/$2" x; valider pr; git checkout -q main; }
recette_ci 18 n18.mjs atelier
recette_ci 19 n19.mjs complements
branche 20 main x20.txt
# #21 : seule la condition du job validate change (hors recettes). #22 : seule l'invocation de a.mjs change dans ci.yml
# (tranche planche) ; #23 modifie c.mjs (tranche planche).
ci_sed() { git checkout -q -b "pr$1" main; sed -i "$2" .github/workflows/ci.yml; valider pr; git checkout -q main; }
ci_sed 21 "s/event_name == 'push'/event_name == 'pull_request'/"
ci_sed 22 "s#run: node apps/web/e2e/a.mjs#run: OUT=x node apps/web/e2e/a.mjs#"
branche 23 main apps/web/e2e/c.mjs
# #24 : seconde recette d'une étape qui en lance deux (tranche p2, pas « toutes »).
branche 24 main apps/web/e2e/e.mjs
# #25 : g.mjs, lancée en planche et en p2 ; #26 : h.mjs, condition composée atelier ou complements (revue Codex D de #768).
branche 25 main apps/web/e2e/g.mjs
branche 26 main apps/web/e2e/h.mjs

{ echo '['; sep=""
  for n in $(seq 1 26); do
    draft=false; base=main; [ $n = 3 ] && draft=true; [ $n = 4 ] && base=pr1
    printf '%s{"n":%s,"draft":%s,"base":"%s","sha":"%s"}\n' "$sep" $n $draft $base "$(git rev-parse pr$n)"; sep=,
  done; echo ']'; } > prs.json
# Matrice des fusions : #9 × #16 en conflit, #17 en conflit avec main, #2 calculée sur un main ancien, #12 absente.
jq --arg vieux "$(printf '%040d' 0)" '[.[]|select(.n != 12)|{key:(.n|tostring), value:{conclusion:"success", summary:""}}]
  | from_entries | .["9"].summary = "| 2. Fusion du code | #9 × #16 · <code>x</code> |" | .["17"].conclusion = "failure" | .["20"] = {conclusion:"failure", title:"Analyse indisponible", summary:""}
  | .["2"].summary = "PR #2 · tête `x` · main `\($vieux)`"' prs.json > matrice.json
export MATRICE="$d/matrice.json"
sortie=$(DEPOT="$d" PR_LISTE="$d/prs.json" bash "$outil" --journal "$d/journal.txt")

ok=0; ko=()
attendu() { if grep -qF -- "$1" <<< "$sortie"; then ok=$((ok + 1)); else ko+=("attendu : $1"); fi; }
absent() { if grep -qF -- "$1" <<< "$sortie"; then ko+=("inattendu : $1"); else ok=$((ok + 1)); fi; }
attendu "exclue #3 brouillon"
attendu "exclue #4 empilée sur pr1"
attendu "exclue #5 change ci.yml hors des étapes de recette"
attendu "exclue #21 change ci.yml hors des étapes de recette"
attendu "paire refusée #22 + #23 : recettes e2e dans la même tranche (planche/planche)"
attendu "paire refusée #11 + #22"
absent "paire refusée #16 + #22"
attendu "paire refusée #16 + #24 : recettes e2e dans la même tranche (p2/p2)"
absent "paire refusée #11 + #24"
attendu "paire refusée #23 + #25 : recettes e2e dans la même tranche (planche/"
attendu "paire refusée #16 + #25 : recettes e2e dans la même tranche (p2/"
attendu "paire refusée #18 + #26 : recettes e2e dans la même tranche (atelier/"
attendu "paire refusée #19 + #26 : recettes e2e dans la même tranche (complements/"
absent "paire refusée #11 + #26"
attendu "paire refusée #18 + #19 : 1 fichier(s) commun(s) dont .github/workflows/ci.yml ; les deux sur ci.yml"
absent "paire refusée #11 + #18"
absent "paire refusée #16 + #19"
attendu "exclue #6 en conflit avec main"
attendu "exclue #15 tête ancienne (4 fusions de main absentes, max 3)"
attendu "proposition : #1 + #2 (têtes vérifiées : #1 $(git rev-parse pr1 | cut -c1-12), #2 $(git rev-parse pr2 | cut -c1-12))"
attendu "#1 + #2, #1 + #7"
attendu "(+103)"
attendu "paire refusée #9 + #16 : matrice : conflit #9 × #16"
attendu "exclue #17 matrice : conflit avec main"
attendu "exclue #20 matrice : Analyse indisponible"
attendu "exclue #12 matrice des fusions absente sur la tête"
attendu "matrice calculée sur un main plus ancien pour #2 (00000000)"
absent "paire refusée #11 + #16"
absent "paire refusée #7 + #17"
attendu "paire refusée #7 + #8 : les deux sur traductions"
attendu "paire refusée #9 + #10 : les deux sur migrations/schéma"
attendu "paire refusée #11 + #13 : recettes e2e dans la même tranche"
attendu "paire refusée #1 + #14 : 1 fichier(s) commun(s) dont x1.txt"
absent "paire refusée #1 + #2"
# Jamais plus de 2 PR par proposition.
if grep -E '^  (paires éligibles|proposition)' <<< "$sortie" | grep -Eq '#[0-9]+ \+ #[0-9]+ \+'; then ko+=("groupe de plus de 2 PR"); else ok=$((ok + 1)); fi
# Le rapport est ajouté au journal.
if cmp -s <(echo "$sortie") "$d/journal.txt"; then ok=$((ok + 1)); else ko+=("journal différent de la sortie"); fi
# Relecture finale du repérage : une tête qui bouge retire la paire ; main qui bouge retire toute proposition.
jq 'map(if .n == 1 then .sha = "'"$(git rev-parse pr2)"'" else . end)' prs.json > fin1.json
sortie=$(DEPOT="$d" PR_LISTE="$d/prs.json" PR_LISTE_FINALE="$d/fin1.json" bash "$outil")
attendu "paire refusée #1 + #2 : tête changée pendant la lecture ( #1 )"
absent "proposition : #1 + #2"
sortie=$(DEPOT="$d" PR_LISTE="$d/prs.json" MAIN_FINAL="$(printf '%040d' 5)" bash "$outil")
attendu "main a changé pendant la lecture"
attendu "aucune paire éligible"
# Avec ECART_MAX=4, la tête ancienne revient.
DEPOT="$d" PR_LISTE="$d/prs.json" ECART_MAX=4 bash "$outil" | grep -q "exclue #15" && ko+=("ECART_MAX ignoré") || ok=$((ok + 1))

# Seconde fusion (E-32 adapté) : #1 puis #2 ; #11 puis #12 (même tranche) refusée.
fusionner() { git merge -q --no-ff -m "Merge #$1" "pr$1"; git update-ref refs/remotes/origin/main main; git rev-parse HEAD; }
f1=$(fusionner 1)
seconde() { DEPOT="$d" PR_LISTE="$d/prs.json" FUSION_A=$1 CI_MAIN=$2 CI_B=$3 bash "$outil" --seconde "$4" "$5"; }
verifier() { if grep -qF -- "$2" <<< "$1"; then ok=$((ok + 1)); else ko+=("seconde : attendu « $2 », eu « $1 »"); fi; }
verifier "$(seconde "$f1" success success 2 1)" "retest requis : reporter main (avec #1) dans #2"
git checkout -q pr2 && git merge -q --no-edit main && git checkout -q main
jq --arg s "$(git rev-parse pr2)" 'map(if .n == 2 then .sha = $s else . end)' prs.json > p.tmp && mv p.tmp prs.json
verifier "$(seconde "$f1" success success 2 1)" "#2 FUSIONNABLE après #1 (tête de #2 $(git rev-parse pr2), main $(git rev-parse main)"
# CI de B : seule compte l'exécution sur la tête exacte, rattachée à la PR B vers main.
s2=$(git rev-parse pr2)
runs() { jq -n --arg s "$1" --argjson n "$2" --arg base "$3" '{workflow_runs:[{id:42, head_sha:$s, event:"pull_request",
  status:"completed", conclusion:"success", run_started_at:"2026-12-07T05:00:00Z", pull_requests:[{number:$n, base:{ref:$base}}]}]}' > "$d/runs.json"; }
runs "$s2" 8 branche-integration
verifier "$(RUNS_B="$d/runs.json" seconde "$f1" success success 2 1)" "CI de #2 : absente"
runs "$(git rev-parse pr3)" 2 main
verifier "$(RUNS_B="$d/runs.json" seconde "$f1" success success 2 1)" "CI de #2 : absente"
runs "$s2" 2 main
verifier "$(RUNS_B="$d/runs.json" seconde "$f1" success success 2 1)" "CI de #2 run 42 verte sur cette tête"
# Relecture juste avant le verdict : B ou main qui bougent font attendre.
jq --arg s "$(git rev-parse pr3)" 'map(if .n == 2 then .sha = $s else . end)' prs.json > fin2.json
verifier "$(PR_LISTE_FINALE="$d/fin2.json" seconde "$f1" success success 2 1)" "#2 a changé pendant la lecture (tête ${s2:0:8} →"
verifier "$(MAIN_FINAL="$(printf '%040d' 5)" seconde "$f1" success success 2 1)" "main a changé pendant la lecture"
seconde "$f1" success success 2 1 >/dev/null; [ $? -eq 0 ] && ok=$((ok + 1)) || ko+=("seconde : code 0 attendu")
verifier "$(seconde "$f1" in_progress success 2 1)" "#2 ATTEND (CI de main"
verifier "$(seconde "$f1" success rouge 2 1)" "CI de #2 : rouge"
verifier "$(seconde "" success success 2 1)" "#1 pas encore fusionnée"
seconde "" success success 2 1 >/dev/null; [ $? -eq 3 ] && ok=$((ok + 1)) || ko+=("seconde : code 3 attendu")
# Tête de B absente du dépôt local et impossible à récupérer : B attend (pas de FUSIONNABLE par défaut).
jq 'map(if .n == 2 then .sha = "'"$(printf '%040d' 7)"'" else . end)' prs.json > p0.json
verifier "$(DEPOT="$d" PR_LISTE="$d/p0.json" FUSION_A=$f1 CI_MAIN=success CI_B=success bash "$outil" --seconde 2 1)" "#2 ATTEND (tête 00000000 de #2 introuvable"
# B en brouillon ou empilée : B attend (revue de Dot sur #764).
jq 'map(if .n == 2 then .draft = true else . end)' prs.json > p1.json
verifier "$(DEPOT="$d" PR_LISTE="$d/p1.json" FUSION_A=$f1 CI_MAIN=success CI_B=success bash "$outil" --seconde 2 1)" "#2 ATTEND (#2 en brouillon"
jq 'map(if .n == 2 then .base = "pr1" else . end)' prs.json > p2.json
verifier "$(DEPOT="$d" PR_LISTE="$d/p2.json" FUSION_A=$f1 CI_MAIN=success CI_B=success bash "$outil" --seconde 2 1)" "#2 ATTEND (#2 empilée sur pr1"
f11=$(fusionner 11)
verifier "$(seconde "$f11" success success 12 11)" "paire devenue incompatible : recettes e2e dans la même tranche (planche/planche)"
verifier "$(seconde "$f1" success success 14 1)" "#14 en conflit avec main"

# Contre-revue Codex D de #768 (3b91242f) : recette déplacée sur main, et permutation de deux étapes.
paire_seule() { { echo '['; echo "{\"n\":$1,\"draft\":false,\"base\":\"main\",\"sha\":\"$(git rev-parse pr$1)\"},"
  echo "{\"n\":$2,\"draft\":false,\"base\":\"main\",\"sha\":\"$(git rev-parse pr$2)\"}"; echo ']'; } > "$d/paire.json"
  echo "{\"$1\":{\"conclusion\":\"success\",\"summary\":\"\"},\"$2\":{\"conclusion\":\"success\",\"summary\":\"\"}}" > "$d/mat2.json"
  MATRICE="$d/mat2.json" DEPOT="$d" PR_LISTE="$d/paire.json" bash "$outil"; }
# #27 modifie a.mjs depuis un main où a.mjs est en planche ; main la déplace ensuite en p2 ; #28 (sur main) modifie b.mjs (p2).
branche 27 main apps/web/e2e/a.mjs
sed -i "/- name: Recette a$/,+1 s/matrix.shard == 'planche'/matrix.shard == 'p2'/" .github/workflows/ci.yml; valider "a.mjs en p2"
git update-ref refs/remotes/origin/main main
branche 28 main apps/web/e2e/b.mjs
verifier "$(paire_seule 27 28)" "paire refusée #27 + #28 : recettes e2e dans la même tranche"
# #29 place l'étape « g en planche » avant « c » (même corps, ordre planche c, g → g, c) ; #30 modifie c.mjs (planche).
git checkout -q -b pr29 main
sed -n '/- name: Recette g en planche$/,+2p' .github/workflows/ci.yml > "$d/bloc"
sed -i '/- name: Recette g en planche$/,+2d' .github/workflows/ci.yml
sed -i "/- name: Recette c\$/e cat $d/bloc" .github/workflows/ci.yml
valider pr; git checkout -q main
git diff --quiet pr29 main -- .github/workflows/ci.yml && ko+=("témoin de permutation sans effet") || ok=$((ok + 1))
branche 30 main apps/web/e2e/c.mjs
verifier "$(paire_seule 29 30)" "paire refusée #29 + #30 : recettes e2e dans la même tranche (planche/planche)"

if [ ${#ko[@]} -gt 0 ]; then printf '%s\n' "${ko[@]}"; echo "--- sortie :"; echo "$sortie"; exit 1; fi
echo "ci-parallele : $ok contrôles réussis"
