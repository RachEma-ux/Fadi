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
EOF
for f in apps/web/e2e/a.mjs apps/web/e2e/b.mjs apps/web/e2e/c.mjs apps/web/e2e/lib-x.mjs z.txt x1.txt \
  apps/web/src/modules/sandbox/planche/Planche.tsx apps/web/src/modules/sandbox/messages.ts apps/web/src/lib/i18n/en.json \
  apps/api/src/db/migrations/0001_init.sql; do ecrire "$f" base; done
valider base
branche() { git checkout -q -b "pr$1" "$2"; shift 2; while [ $# -gt 0 ]; do ecrire "$1" "pr $RANDOM"; shift; done; valider pr; git checkout -q main; }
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

{ echo '['; sep=""
  for n in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17; do
    draft=false; base=main; [ $n = 3 ] && draft=true; [ $n = 4 ] && base=pr1
    printf '%s{"n":%s,"draft":%s,"base":"%s","sha":"%s"}\n' "$sep" $n $draft $base "$(git rev-parse pr$n)"; sep=,
  done; echo ']'; } > prs.json
sortie=$(DEPOT="$d" PR_LISTE="$d/prs.json" bash "$outil" --journal "$d/journal.txt")

ok=0; ko=()
attendu() { if grep -qF -- "$1" <<< "$sortie"; then ok=$((ok + 1)); else ko+=("attendu : $1"); fi; }
absent() { if grep -qF -- "$1" <<< "$sortie"; then ko+=("inattendu : $1"); else ok=$((ok + 1)); fi; }
attendu "exclue #3 brouillon"
attendu "exclue #4 empilée sur pr1"
attendu "exclue #5 touche ci.yml"
attendu "exclue #6 en conflit avec main"
attendu "exclue #15 tête ancienne (4 fusions de main absentes, max 3)"
attendu "proposition : #1 + #2"
attendu "#1 + #2, #1 + #7"
attendu "(+53)"
absent "paire refusée #11 + #16"
absent "paire refusée #7 + #17"
attendu "paire refusée #7 + #8 : les deux sur traductions"
attendu "paire refusée #9 + #10 : les deux sur migrations/schéma"
attendu "paire refusée #11 + #12 : recettes e2e dans la même tranche (planche/planche)"
attendu "paire refusée #11 + #13 : recettes e2e dans la même tranche"
attendu "paire refusée #1 + #14 : 1 fichier(s) commun(s) dont x1.txt"
absent "paire refusée #1 + #2"
# Jamais plus de 2 PR par proposition.
if grep -E '^  (paires éligibles|proposition)' <<< "$sortie" | grep -Eq '#[0-9]+ \+ #[0-9]+ \+'; then ko+=("groupe de plus de 2 PR"); else ok=$((ok + 1)); fi
# Le rapport est ajouté au journal.
if cmp -s <(echo "$sortie") "$d/journal.txt"; then ok=$((ok + 1)); else ko+=("journal différent de la sortie"); fi
# Avec ECART_MAX=4, la tête ancienne revient.
DEPOT="$d" PR_LISTE="$d/prs.json" ECART_MAX=4 bash "$outil" | grep -q "exclue #15" && ko+=("ECART_MAX ignoré") || ok=$((ok + 1))

if [ ${#ko[@]} -gt 0 ]; then printf '%s\n' "${ko[@]}"; echo "--- sortie :"; echo "$sortie"; exit 1; fi
echo "ci-parallele : $ok contrôles réussis"
