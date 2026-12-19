#!/usr/bin/env bash
# Runners GitHub Actions auto-hébergés et ÉPHÉMÈRES pour RachEma-ux/Fadi : un conteneur Incus neuf par job.
#
# Pourquoi des conteneurs : chaque job de Fadi publie les mêmes ports sur sa machine (PostGIS 5432, API 3001,
# Mailpit 1025/8025, image en --network host). Deux runners posés directement sur l'hôte se marcheraient dessus et
# gêneraient l'autre usage du VPS. Chaque emplacement a donc sa propre machine Linux isolée (réseau, Docker, disque),
# plafonnée en cœurs et en mémoire.
#
# Pourquoi éphémères : un runner réutilisé garde ce qu'un job laisse derrière lui (conteneur « fadi » du job image
# toujours lancé, écoute sur 3001, fichiers posés en root par du code de PR) et le passe au job suivant, qui peut
# recevoir des secrets. Ici chaque job tourne dans un conteneur lancé depuis un modèle propre, enregistré avec
# --ephemeral (un seul job), puis détruit à la fin du job, même annulé. Rien ne survit d'un job à l'autre.
#
# Usage (en root sur le VPS, Ubuntu 22.04 ou 24.04) :
#   ./runners-vps.sh modele                       # construit (ou reconstruit) le modèle propre, ~10 min
#   ADMIN=<jeton d'accès> ./runners-vps.sh installer <emplacements> <coeurs> <Go>
#   ./runners-vps.sh etat
#   ./runners-vps.sh arreter                      # les jobs en cours finissent, plus aucun nouveau
#   ./runners-vps.sh demarrer
#   ./runners-vps.sh retirer                      # arrête, efface les conteneurs, le modèle et les services
#
# ADMIN : jeton à grain fin GitHub (Settings > Developer settings > Fine-grained tokens), dépôt RachEma-ux/Fadi seul,
# permission « Administration : Read and write ». Il sert uniquement à demander un jeton d'enregistrement d'une heure
# avant chaque job. Il est gardé sur le VPS dans /root/.config/fadi-runner/admin (lecture root seule), jamais dans le
# dépôt. Les runners portent l'étiquette « fadi-vps » ; la variable de dépôt CI_RUNNER=fadi-vps y envoie les jobs.
set -euo pipefail

DEPOT="RachEma-ux/Fadi"
DEPOT_URL="https://github.com/${DEPOT}"
ETIQUETTE="fadi-vps"
PREFIXE="fadi-runner"
IMAGE_BASE="images:ubuntu/24.04"
MODELE="fadi-runner-modele"
CONFIG="/root/.config/fadi-runner"
SCRIPT="/usr/local/sbin/fadi-runners"

erreur() { echo "Erreur : $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || erreur "lancer en root (sudo -i)."

preparer_incus() {
  if ! command -v incus > /dev/null; then
    apt-get update -q
    apt-get install -y -q incus jq curl
  fi
  if [ -z "$(incus storage list -f csv 2>/dev/null)" ]; then
    incus admin init --minimal
  fi
}

# Construit dans le modèle les outils attendus par les workflows de Fadi (ceux de l'image ubuntu-24.04 de GitHub qui
# servent réellement), l'utilisateur « runner » avec sudo sans mot de passe (les jobs lancent apt-get), Docker pour
# les conteneurs de service avec les images de service déjà tirées, et l'agent GitHub non enregistré.
script_modele() {
  cat <<'MODELE'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
until getent hosts github.com > /dev/null; do sleep 2; done
apt-get update -q
apt-get install -y -q --no-install-recommends \
  ca-certificates curl git jq zip unzip xz-utils tar sudo tzdata locales build-essential \
  python3 python3-pip python3-venv shellcheck postgresql-client gh docker.io docker-buildx
locale-gen en_US.UTF-8 > /dev/null
id runner > /dev/null 2>&1 || useradd -m -s /bin/bash runner
usermod -aG docker runner
echo 'runner ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/runner && chmod 440 /etc/sudoers.d/runner
systemctl enable --now docker
until docker info > /dev/null 2>&1; do sleep 1; done
docker pull -q postgis/postgis:16-3.4 > /dev/null
docker pull -q axllent/mailpit:v1.20.4 > /dev/null
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) echo "architecture non prise en charge"; exit 1 ;; esac
VERSION=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r .tag_name | sed 's/^v//')
mkdir -p /home/runner/agent && cd /home/runner/agent
curl -fsSL -o agent.tgz "https://github.com/actions/runner/releases/download/v${VERSION}/actions-runner-linux-${ARCH}-${VERSION}.tar.gz"
tar xzf agent.tgz && rm agent.tgz && chown -R runner:runner /home/runner
./bin/installdependencies.sh > /dev/null
apt-get clean
MODELE
}

modele() {
  preparer_incus
  local chantier="${MODELE}-chantier"
  incus delete -f "$chantier" > /dev/null 2>&1 || true
  echo "Construction du modèle…"
  incus launch "$IMAGE_BASE" "$chantier" -c security.nesting=true \
    -c security.syscalls.intercept.mknod=true -c security.syscalls.intercept.setxattr=true
  script_modele | incus exec "$chantier" -- bash -s
  incus stop "$chantier"
  incus image delete "$MODELE" > /dev/null 2>&1 || true
  incus publish "$chantier" --alias "$MODELE"
  incus delete "$chantier"
  echo "Modèle « $MODELE » prêt."
}

jeton_enregistrement() {
  curl -fsS -X POST -H "Authorization: Bearer $(cat "${CONFIG}/admin")" \
    -H "Accept: application/vnd.github+json" \
    "https://api.github.com/repos/${DEPOT}/actions/runners/registration-token" | jq -er .token
}

# Boucle d'un emplacement, lancée par le service fadi-runner@<n> : un conteneur neuf, un job, destruction, et ainsi
# de suite. Le conteneur est éphémère pour Incus (effacé à son arrêt) et l'agent est éphémère pour GitHub (désinscrit
# après son job). Lue par systemd à chaque tour ; limits.* viennent de /root/.config/fadi-runner/limites.
boucle() {
  local n="${1:?emplacement}" nom="${PREFIXE}-${1}" coeurs memoire jeton
  read -r coeurs memoire < "${CONFIG}/limites"
  while true; do
    incus delete -f "$nom" > /dev/null 2>&1 || true
    if ! jeton=$(jeton_enregistrement); then echo "jeton d'enregistrement refusé, nouvel essai dans 60 s"; sleep 60; continue; fi
    incus launch "$MODELE" "$nom" --ephemeral \
      -c limits.cpu="$coeurs" -c limits.memory="${memoire}GiB" -c security.nesting=true \
      -c security.syscalls.intercept.mknod=true -c security.syscalls.intercept.setxattr=true
    incus exec "$nom" -- bash -c 'until getent hosts github.com > /dev/null && docker info > /dev/null 2>&1; do sleep 1; done'
    incus exec "$nom" --env JETON="$jeton" --env NOM="${ETIQUETTE}-${n}-$(date +%s)" \
      --env DEPOT_URL="$DEPOT_URL" --env ETIQUETTE="$ETIQUETTE" -- bash -c \
      'cd /home/runner/agent && sudo -u runner ./config.sh --unattended --ephemeral --disableupdate \
         --url "$DEPOT_URL" --token "$JETON" --name "$NOM" --labels "$ETIQUETTE" --work _work > /dev/null \
       && sudo -u runner ./run.sh' || true
    incus stop -f "$nom" > /dev/null 2>&1 || true
    incus delete -f "$nom" > /dev/null 2>&1 || true
  done
}

installer() {
  local nombre="${1:-}" coeurs="${2:-}" memoire="${3:-}"
  [ -n "$nombre" ] && [ -n "$coeurs" ] && [ -n "$memoire" ] || erreur "usage : installer <emplacements> <coeurs> <Go>"
  preparer_incus
  install -d -m 700 "$CONFIG"
  if [ -n "${ADMIN:-}" ]; then (umask 077; printf '%s' "$ADMIN" > "${CONFIG}/admin"); fi
  [ -s "${CONFIG}/admin" ] || erreur "variable ADMIN absente (jeton d'accès GitHub, Administration : Read and write)."
  jeton_enregistrement > /dev/null || erreur "GitHub refuse le jeton ADMIN (permission Administration manquante ?)."
  echo "$coeurs $memoire" > "${CONFIG}/limites"
  echo "$nombre" > "${CONFIG}/emplacements"
  incus image info "$MODELE" > /dev/null 2>&1 || modele
  install -m 755 "$0" "$SCRIPT"
  cat > /etc/systemd/system/fadi-runner@.service <<SERVICE
[Unit]
Description=Runner éphémère GitHub Actions Fadi, emplacement %i
After=network-online.target incus.service
Wants=network-online.target

[Service]
ExecStart=${SCRIPT} boucle %i
ExecStopPost=/bin/sh -c 'incus delete -f ${PREFIXE}-%i > /dev/null 2>&1 || true'
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
SERVICE
  systemctl daemon-reload
  for i in $(seq 1 "$nombre"); do systemctl enable --now "fadi-runner@${i}.service"; done
  # Reconstruction hebdomadaire du modèle (outils et images de service à jour) ; les jobs en cours ne sont pas touchés.
  printf '#!/bin/sh\n%s modele > /var/log/fadi-runner-modele.log 2>&1\n' "$SCRIPT" > /etc/cron.weekly/fadi-runner-modele
  chmod 755 /etc/cron.weekly/fadi-runner-modele
  etat
}

services() {
  [ -s "${CONFIG}/emplacements" ] || return 0
  seq 1 "$(cat "${CONFIG}/emplacements")" | sed 's/.*/fadi-runner@&.service/'
}

etat() {
  services | while read -r s; do printf '%s : %s\n' "$s" "$(systemctl is-active "$s" || true)"; done
  incus list "${PREFIXE}-" -c ns4 2>/dev/null || true
  echo "Mémoire de l'hôte :"; free -h | sed -n 1,2p
  echo "Disque de l'hôte :"; df -h / | tail -1
}

arreter() { services | xargs -r systemctl disable --now; etat; }
demarrer() { services | xargs -r systemctl enable --now; etat; }

retirer() {
  services | xargs -r systemctl disable --now 2> /dev/null || true
  rm -f /etc/systemd/system/fadi-runner@.service /etc/cron.weekly/fadi-runner-modele "$SCRIPT"
  systemctl daemon-reload
  incus list -c n -f csv 2>/dev/null | { grep "^${PREFIXE}-" || true; } | xargs -r -n1 incus delete -f
  incus image delete "$MODELE" > /dev/null 2>&1 || true
  rm -rf "$CONFIG"
  echo "Runners du VPS retirés. Les runners éphémères se désinscrivent seuls chez GitHub ; un runner hors ligne"
  echo "restant éventuel s'efface dans Settings > Actions > Runners."
}

case "${1:-}" in
  modele) modele ;;
  installer) shift; installer "$@" ;;
  boucle) shift; boucle "$@" ;;
  etat) etat ;;
  arreter) arreter ;;
  demarrer) demarrer ;;
  retirer) retirer ;;
  *) sed -n 2,25p "$0"; exit 1 ;;
esac
