#!/bin/sh
set -eu
# Réutilise le SDK local explicite ; ne l'installe ni ne l'exécute implicitement depuis une URL.
: "${WASI_SDK_PATH:?Répertoire du WASI SDK 29.0 vérifié}"
: "${1:?Destination .wasm}"
dest=$(realpath -m "$1")
ici=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
source=$(mktemp -d)
trap 'rm -rf "$source"' EXIT HUP INT TERM
cd "$source"
revision=fcc5d6ba444cfd3eb80677dba5e37e493941abe5
for f in ufbx.h ufbx.c LICENSE; do
  curl --proto '=https' -fsSL "https://raw.githubusercontent.com/ufbx/ufbx/$revision/$f" -o "$f"
done
sha256sum -c <<'SHA'
942481725372d2ac4da5e77a062b47c20054a3440e7ee09a6043f99fe1f130ed  ufbx.h
7d8d6ae4373f71692f295ff49ee0826466306ebcaa80b0e587c13ed047b98cea  ufbx.c
0dd48ebadf52273c736256325c8f078c03c8bb4facee22a4122de0ad3f615391  LICENSE
SHA
ex='malloc free fadi_ouvrir fadi_fermer fadi_noeuds fadi_omis fadi_unite fadi_axe fadi_extraire fadi_positions fadi_triangles fadi_pose fadi_sommets fadi_nombre_triangles fadi_maillage_id fadi_nom fadi_nom_taille fadi_matiere_id fadi_matiere_couleur fadi_matiere_nom fadi_matiere_nom_taille'
set --
for e in $ex; do set -- "$@" "-Wl,--export=$e"; done
"$WASI_SDK_PATH/bin/clang" -O2 -DNDEBUG -DUFBX_NO_STDIO -ffile-prefix-map="$source"=. -ffile-prefix-map="$ici"=. \
  -mexec-model=reactor -Wl,--strip-all -Wl,--max-memory=268435456 -Wl,-z,stack-size=1048576 "$@" \
  -I . ufbx.c "$ici/fadi-fbx.c" -o "$dest"
sha256sum "$dest"
