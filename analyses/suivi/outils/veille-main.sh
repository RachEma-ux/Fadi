#!/bin/bash
# Veille de la CI de main : sort au premier rouge (ré-invoque la session), note chaque vert.
cd ${DEPOT:-/home/user/Fadi}
vus=${FUSION:-/tmp/fusion}/veille-vus.txt; touch $vus
while :; do
  sha=$(gh api repos/RachEma-ux/Fadi/commits/main --jq .sha 2>/dev/null)
  for s in $(gh api "repos/RachEma-ux/Fadi/commits?sha=main&per_page=4" --jq '.[].sha' 2>/dev/null); do
    grep -q "$s" $vus && continue
    etat=$(gh api "repos/RachEma-ux/Fadi/commits/$s/check-runs?per_page=100" --jq '[.check_runs[]|select(.app.slug=="github-actions")]|if length==0 then "vide" elif any(.status!="completed") then "encours" elif any(.conclusion=="failure") then "rouge" else "vert" end' 2>/dev/null)
    case $etat in
      rouge) echo "$s rouge" >> $vus; echo "MAIN ROUGE ${s:0:7} à $(TZ=Europe/Zurich date +%H:%M) :"; gh api "repos/RachEma-ux/Fadi/commits/$s/check-runs?per_page=100" --jq '.check_runs[]|select(.conclusion=="failure")|"\(.name) \(.id)"'; exit 1;;
      vert) echo "$s vert $(TZ=Europe/Zurich date +%H:%M)" >> $vus;;
    esac
  done
  sleep 120
done
