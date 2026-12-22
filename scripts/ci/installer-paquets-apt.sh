#!/usr/bin/env bash
# Installation de paquets Ubuntu en CI, indépendante d'un miroir lent (22.12.2026 : 43 min perdues sur #914 à installer
# gdal-bin depuis le miroir Azure, sans aucun essai en échec).
#
#   scripts/ci/installer-paquets-apt.sh <dossier de paquets> <paquet>…
#
# 1. Paquets déjà gardés dans <dossier> (cache de la CI, clé = version d'Ubuntu + liste des paquets) : installés par
#    dpkg, sans réseau.
# 2. Sinon : téléchargement par apt avec un délai court par connexion, d'abord depuis le miroir du runner, puis depuis
#    APT_REPLI (archive.ubuntu.com par défaut) en repli ; les .deb sont téléchargés dans <dossier>, gardé par le cache.
# 3. Au-delà de BUDGET_S secondes en tout (300 par défaut) : arrêt net, avec un message qui le dit.
#
# Rien n'est sauté : si les paquets ne peuvent pas être installés, le job échoue.
set -euo pipefail

DOSSIER=${1:?dossier de paquets attendu}
shift
[ "$#" -gt 0 ] || { echo "::error::installer-paquets-apt : aucun paquet demandé"; exit 2; }
PAQUETS=("$@")
BUDGET_S=${BUDGET_S:-300}
APT_REPLI=${APT_REPLI:-http://archive.ubuntu.com/ubuntu/}
DEBUT=$(date +%s)
mkdir -p "$DOSSIER/partial"

FIN=$(( DEBUT + BUDGET_S ))
reste() { echo $(( FIN - $(date +%s) )); }
arret() {
  echo "::error title=Paquets apt::$1 (${PAQUETS[*]}, $(( $(date +%s) - DEBUT )) s). Arrêt net plutôt qu'une attente sans fin : relancer le job ; si cela se répète, le miroir Ubuntu est en cause, pas les essais."
  exit 1
}
installes() {
  local p
  for p in "${PAQUETS[@]}"; do dpkg-query -W -f='${Status}' "$p" 2>/dev/null | grep -q "install ok installed" || return 1; done
}

# Sources Ubuntu seules : les dépôts tiers de l'image du runner (packages.microsoft.com, refusé en 403 le 27.11.2026)
# font échouer `apt-get update`.
sudo find /etc/apt/sources.list.d -type f ! -name 'ubuntu.sources' -exec mv -t /tmp {} + 2>/dev/null || true

# 1. Cache.
# Les .deb ont été vérifiés par apt (Release signé) au téléchargement ; SHA256SUMS, écrit à ce moment-là, contrôle qu'ils
# reviennent intacts. Le cache de la CI est cloisonné par branche : une branche ne lit que ses caches et ceux de main,
# et main ne lit jamais ceux d'une branche.
if compgen -G "$DOSSIER/*.deb" > /dev/null && [ -s "$DOSSIER/SHA256SUMS" ] \
  && (cd "$DOSSIER" && sha256sum --quiet -c SHA256SUMS) \
  && [ "$(find "$DOSSIER" -name '*.deb' | wc -l)" = "$(grep -c '\.deb$' "$DOSSIER/SHA256SUMS")" ]; then
  if sudo timeout 120 dpkg -i "$DOSSIER"/*.deb > /tmp/installer-paquets-dpkg.log 2>&1 && installes; then
    echo "Paquets installés depuis le cache (${PAQUETS[*]}) en $(( $(date +%s) - DEBUT )) s, sans réseau."
    exit 0
  fi
  echo "::warning::Paquets du cache refusés par dpkg (voir ci-dessous) : téléchargement."
  tail -n 20 /tmp/installer-paquets-dpkg.log || true
  sudo timeout 60 apt-get -f install -y -q > /dev/null 2>&1 || true
elif compgen -G "$DOSSIER/*.deb" > /dev/null; then
  echo "::warning::Paquets du cache non conformes à leurs sommes de contrôle : écartés, téléchargement."
fi
sudo rm -f "$DOSSIER"/*.deb "$DOSSIER/SHA256SUMS" 2>/dev/null || true

# 2. Réseau, miroir du runner puis APT_REPLI. Délai court par connexion, deux reprises par fichier.
OPTIONS=(-o APT::Keep-Downloaded-Packages=true -o Binary::apt::APT::Keep-Downloaded-Packages=true -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20 -o Acquire::Retries=2 -o DPkg::Lock::Timeout=60)
essai() {
  local r plafond=$1
  r=$(reste); [ "$r" -gt 20 ] || return 1
  FIN=$(( $(date +%s) + (r < plafond ? r : plafond) )); r=$(reste)
  sudo timeout "$r" apt-get "${OPTIONS[@]}" update -q --error-on=any || return 1
  # Téléchargement dans le dossier du cache, puis installation sans réseau depuis ce même dossier.
  r=$(reste); [ "$r" -gt 5 ] || return 1
  sudo timeout "$r" apt-get "${OPTIONS[@]}" -o Dir::Cache::archives="$DOSSIER" install -y -q --download-only --no-install-recommends "${PAQUETS[@]}" || return 1
  r=$(reste); [ "$r" -gt 5 ] || return 1
  sudo timeout "$r" apt-get "${OPTIONS[@]}" -o Dir::Cache::archives="$DOSSIER" install -y -q --no-download --no-install-recommends "${PAQUETS[@]}" || return 1
  installes
}
if essai $(( BUDGET_S / 2 )); then
  origine="miroir du runner"
else
  echo "::warning::Miroir du runner trop lent ou en échec après $(( $(date +%s) - DEBUT )) s : repli sur ${APT_REPLI}."
  # Toute source Ubuntu autre que security.ubuntu.com passe sur le miroir de repli (APT_REPLI).
  [ -f /etc/apt/sources.list.d/ubuntu.sources ] && sudo sed -i -E "/security\.ubuntu\.com/! s#^URIs:.*#URIs: ${APT_REPLI}#" /etc/apt/sources.list.d/ubuntu.sources
  [ -f /etc/apt/sources.list ] && sudo sed -i -E "/security\.ubuntu\.com/! s#^(deb(-src)? (\[[^]]*\] )?)https?://[^ ]+#\1${APT_REPLI}#" /etc/apt/sources.list
  FIN=$(( DEBUT + BUDGET_S )); essai "$BUDGET_S" || arret "Paquets non installés en ${BUDGET_S} s, miroir du runner puis ${APT_REPLI}"
  origine="miroir de repli (${APT_REPLI})"
fi
echo "Paquets installés depuis le $origine en $(( $(date +%s) - DEBUT )) s."
# Le dossier ne garde que les .deb (lisibles par le cache de la CI) : ni verrou ni téléchargements partiels d'apt.
sudo rm -rf "$DOSSIER/partial" "$DOSSIER/lock"
sudo chown -R "$(id -u):$(id -g)" "$DOSSIER"
# Aucun .deb quand les paquets étaient déjà installés : rien à garder, le cache n'est pas écrit (SHA256SUMS absent).
if compgen -G "$DOSSIER/*.deb" > /dev/null; then (cd "$DOSSIER" && sha256sum -- *.deb > SHA256SUMS); fi
echo "$(find "$DOSSIER" -name '*.deb' | wc -l) paquet(s) gardés pour le cache dans $DOSSIER."
