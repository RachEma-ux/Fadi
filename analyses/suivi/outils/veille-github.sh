#!/bin/bash
# Veille GitHub, partie git locale : retard sur main, conflit, piles. Lecture seule (aucun push).
# Usage : DEPOT=/home/user/Fadi bash veille-github.sh [branche...]   (sans argument : toutes les branches distantes récentes)
cd "${DEPOT:-/home/user/Fadi}" || exit 1
git fetch -q --prune origin || { echo "fetch impossible"; exit 2; }
main=$(git rev-parse --short origin/main)
echo "main $main $(TZ=Europe/Zurich git log -1 --date=format-local:'%d.%m %H:%M' --format='%cd %s' origin/main | cut -c1-90)"
branches=("$@")
[ ${#branches[@]} -eq 0 ] && mapfile -t branches < <(git for-each-ref --sort=-committerdate --format='%(refname:short)' refs/remotes/origin \
  | sed 's#^origin/##' | grep -v -e '^main$' -e '^HEAD$' -e '^origin$' | head -25)
for b in "${branches[@]}"; do
  r=origin/$b; git rev-parse -q --verify "$r" >/dev/null || continue
  devant=$(git rev-list --count origin/main..$r); [ "$devant" -eq 0 ] && continue
  derriere=$(git rev-list --count $r..origin/main)
  if git merge-tree --write-tree origin/main $r >/dev/null 2>&1; then c=sans-conflit; else c=CONFLIT; fi
  pile=""; for o in "${branches[@]}"; do [ "$o" = "$b" ] && continue; ro=origin/$o
    git rev-parse -q --verify "$ro" >/dev/null || continue
    [ "$(git rev-list --count origin/main..$ro)" -gt 0 ] && git merge-base --is-ancestor $ro $r && pile="$pile $o"; done
  echo "$b tête=$(git rev-parse --short $r) devant=$devant derrière=$derriere $c${pile:+ empilée sur:$pile} ($(TZ=Europe/Zurich git log -1 --date=format-local:'%d.%m %H:%M' --format=%cd $r))"
done
