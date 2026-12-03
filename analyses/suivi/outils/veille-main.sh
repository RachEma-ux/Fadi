#!/bin/bash
# Veille de la CI de main (E-26) : sort au premier rouge (ré-invoque la session), note chaque vert.
# Ne suit que les exécutions du workflow « CI » déclenchées par un push sur main (pas les commits de branche
# atteignables depuis main). Un job en échec compte dès qu'il est fini, même si d'autres tournent encore ;
# toute conclusion autre que success / skipped / neutral (failure, timed_out, cancelled…) est rouge.
R=repos/RachEma-ux/Fadi
vus=${FUSION:-/tmp/fusion}/veille-vus.txt; mkdir -p "$(dirname $vus)"; touch $vus
while :; do
  for l in $(gh api "$R/actions/runs?branch=main&event=push&per_page=20" \
      --jq '.workflow_runs[]|select(.name=="CI")|"\(.id):\(.head_sha)"' 2>/dev/null | head -4); do
    id=${l%%:*}; s=${l#*:}
    grep -q "^$s " $vus && continue
    etat=$(gh api "$R/actions/runs/$id/jobs?per_page=100" --jq '.jobs as $j
      | if ($j|length)==0 then "vide"
        elif any($j[]; .status=="completed" and ((.conclusion//"") as $c | ["success","skipped","neutral"]|index($c)|not)) then "rouge"
        elif any($j[]; .status!="completed") then "encours"
        else "vert" end' 2>/dev/null)
    case $etat in
      rouge) echo "$s rouge" >> $vus; echo "MAIN ROUGE ${s:0:7} à $(TZ=Europe/Zurich date +%H:%M) (run $id) :"
             gh api "$R/actions/runs/$id/jobs?per_page=100" --jq '.jobs[]|select(.status=="completed" and (.conclusion|IN("success","skipped","neutral")|not))|"\(.name) \(.conclusion) \(.id)"'; exit 1;;
      vert) echo "$s vert $(TZ=Europe/Zurich date +%H:%M)" >> $vus;;
    esac
  done
  sleep 120
done
