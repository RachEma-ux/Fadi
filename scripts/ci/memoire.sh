#!/usr/bin/env bash
# Mémoire d'un job lourd au journal (G1-020, 25.12.2026) : mémoire disponible au départ, puis pic d'utilisation et
# minimum disponible relevés toutes les 5 s jusqu'à la fin du job. Ne rougit jamais un job (code 0 en toute
# circonstance) : c'est un relevé, pas un contrôle.
#   scripts/ci/memoire.sh debut   (après le checkout)
#   scripts/ci/memoire.sh fin     (dernière étape, if: always())
set -u
dossier="${RUNNER_TEMP:-/tmp}/memoire-job"
case "${1:-}" in
  debut)
    mkdir -p "$dossier" || exit 0
    echo "Mémoire au départ ($(nproc 2>/dev/null || echo ?) cœur(s)) :"
    free -m 2>/dev/null || true
    for f in /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory/memory.limit_in_bytes; do
      [ -r "$f" ] && echo "plafond cgroup ($f) : $(cat "$f")"
    done
    # Échantillons « utilisée disponible » en Mio ; le processus survit aux étapes et s'arrête avec le job.
    nohup bash -c 'while :; do free -m | awk "/^Mem:/ {print \$3, \$7}" >> "$0/echantillons"; sleep 5; done' "$dossier" \
      > /dev/null 2>&1 &
    echo $! > "$dossier/pid"
    ;;
  fin)
    [ -f "$dossier/pid" ] && kill "$(cat "$dossier/pid")" 2> /dev/null
    free -m | awk '/^Mem:/ {print $3, $7}' >> "$dossier/echantillons" 2> /dev/null
    bilan=$(awk 'NR == 1 {pic = $1; min = $2} {if ($1 > pic) pic = $1; if ($2 < min) min = $2}
      END {if (NR) printf "pic utilisé %d Mio, minimum disponible %d Mio, %d relevé(s) toutes les 5 s", pic, min, NR}' \
      "$dossier/echantillons" 2> /dev/null)
    total=$(free -m 2> /dev/null | awk '/^Mem:/ {print $2}')
    echo "Mémoire du job (${total:-?} Mio au total) : ${bilan:-aucun relevé}"
    [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "Mémoire du job (${total:-?} Mio) : ${bilan:-aucun relevé}" >> "$GITHUB_STEP_SUMMARY"
    ;;
  *) echo "usage : memoire.sh debut|fin" ;;
esac
exit 0
