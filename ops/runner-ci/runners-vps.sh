#!/usr/bin/env bash
# Runners GitHub Actions auto-hébergés pour RachEma-ux/Fadi, chacun dans son conteneur système Incus.
#
# Pourquoi des conteneurs : chaque job de Fadi publie les mêmes ports sur sa machine (PostGIS 5432, API 3001,
# Mailpit 1025/8025, image en --network host). Deux runners posés directement sur l'hôte se marcheraient dessus et
# gêneraient l'autre usage du VPS. Chaque runner a donc sa propre machine Linux isolée (réseau, Docker, disque),
# plafonnée en cœurs et en mémoire, et l'ensemble s'efface en une commande.
#
# Usage (en root sur le VPS, Ubuntu 22.04 ou 24.04) :
#   JETON=<jeton d'enregistrement> ./runners-vps.sh installer <nombre> <coeurs par runner> <Go de mémoire par runner>
#   ./runners-vps.sh etat
#   ./runners-vps.sh arreter        # suspend les runners (les jobs repartent chez GitHub si CI_RUNNER est vidée)
#   ./runners-vps.sh demarrer
#   JETON=<jeton de suppression> ./runners-vps.sh retirer   # désenregistre et efface tout
#
# Le jeton vient de GitHub : dépôt > Settings > Actions > Runners > New self-hosted runner (ligne « --token »).
# Il expire au bout d'une heure ; un seul jeton suffit pour tous les runners d'une installation.
# Les runners portent l'étiquette « fadi-vps » ; la variable de dépôt CI_RUNNER=fadi-vps y envoie les jobs.
set -euo pipefail

DEPOT_URL="https://github.com/RachEma-ux/Fadi"
ETIQUETTE="fadi-vps"
PREFIXE="fadi-runner"
IMAGE="images:ubuntu/24.04"

erreur() { echo "Erreur : $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || erreur "lancer en root (sudo -i)."

conteneurs() { incus list -c n -f csv 2>/dev/null | grep "^${PREFIXE}-" || true; }

preparer_incus() {
  if ! command -v incus > /dev/null; then
    apt-get update -q
    apt-get install -y -q incus
  fi
  if ! incus storage list -f csv 2>/dev/null | grep -q .; then
    incus admin init --minimal
  fi
}

# Script exécuté dans chaque conteneur : outils attendus par les workflows de Fadi (ceux de l'image ubuntu-24.04 de
# GitHub qui servent réellement), utilisateur « runner » avec sudo sans mot de passe (les jobs lancent apt-get),
# Docker pour les conteneurs de service, puis l'agent GitHub installé comme service.
script_interne() {
  cat <<'INTERNE'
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
case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) echo "architecture non prise en charge"; exit 1 ;; esac
VERSION=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r .tag_name | sed 's/^v//')
mkdir -p /home/runner/agent && cd /home/runner/agent
curl -fsSL -o agent.tgz "https://github.com/actions/runner/releases/download/v${VERSION}/actions-runner-linux-${ARCH}-${VERSION}.tar.gz"
tar xzf agent.tgz && rm agent.tgz && chown -R runner:runner /home/runner
./bin/installdependencies.sh > /dev/null
sudo -u runner ./config.sh --unattended --replace --url "$DEPOT_URL" --token "$JETON" \
  --name "$NOM" --labels "$ETIQUETTE" --work _work
./svc.sh install runner > /dev/null
./svc.sh start > /dev/null
# Ménage quotidien : images, volumes et caches Docker de plus de 24 h (les jobs repartent d'images fraîches).
cat > /etc/cron.daily/fadi-menage <<'MENAGE'
#!/bin/sh
docker system prune -af --volumes --filter "until=24h" > /dev/null 2>&1 || true
MENAGE
chmod 755 /etc/cron.daily/fadi-menage
INTERNE
}

installer() {
  local nombre="${1:-}" coeurs="${2:-}" memoire="${3:-}"
  [ -n "$nombre" ] && [ -n "$coeurs" ] && [ -n "$memoire" ] || erreur "usage : installer <nombre> <coeurs> <Go>"
  [ -n "${JETON:-}" ] || erreur "variable JETON absente (jeton d'enregistrement GitHub)."
  preparer_incus
  for i in $(seq 1 "$nombre"); do
    local nom="${PREFIXE}-${i}"
    if incus info "$nom" > /dev/null 2>&1; then echo "$nom existe déjà, ignoré."; continue; fi
    echo "Création de $nom ($coeurs cœurs, $memoire Go)…"
    incus launch "$IMAGE" "$nom" \
      -c limits.cpu="$coeurs" -c limits.memory="${memoire}GiB" \
      -c security.nesting=true \
      -c security.syscalls.intercept.mknod=true -c security.syscalls.intercept.setxattr=true
    script_interne | incus exec "$nom" --env JETON="$JETON" --env NOM="${ETIQUETTE}-${i}" \
      --env DEPOT_URL="$DEPOT_URL" --env ETIQUETTE="$ETIQUETTE" -- bash -s
    echo "$nom prêt."
  done
  etat
}

etat() {
  incus list "${PREFIXE}-" -c ns4 2>/dev/null || true
  for nom in $(conteneurs); do
    printf '%s : ' "$nom"
    incus exec "$nom" -- bash -c 'cd /home/runner/agent && ./svc.sh status 2>/dev/null | grep -m1 -o "active (running)\|inactive (dead)\|failed"' \
      || echo "agent non installé"
  done
  echo "Mémoire de l'hôte :"; free -h | sed -n 1,2p
  echo "Disque de l'hôte :"; df -h / | tail -1
}

arreter() { for nom in $(conteneurs); do incus stop "$nom"; done; etat; }
demarrer() { for nom in $(conteneurs); do incus start "$nom"; done; etat; }

retirer() {
  [ -n "${JETON:-}" ] || erreur "variable JETON absente (jeton de suppression : Settings > Actions > Runners > runner > Remove)."
  for nom in $(conteneurs); do
    incus start "$nom" 2> /dev/null || true
    incus exec "$nom" --env JETON="$JETON" -- bash -c \
      'cd /home/runner/agent && ./svc.sh stop > /dev/null; ./svc.sh uninstall > /dev/null; sudo -u runner ./config.sh remove --token "$JETON"' || true
    incus delete -f "$nom"
    echo "$nom effacé."
  done
}

case "${1:-}" in
  installer) shift; installer "$@" ;;
  etat) etat ;;
  arreter) arreter ;;
  demarrer) demarrer ;;
  retirer) retirer ;;
  *) sed -n 2,20p "$0"; exit 1 ;;
esac
