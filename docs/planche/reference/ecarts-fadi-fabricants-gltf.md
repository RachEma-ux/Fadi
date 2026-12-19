# F15.4 · glTF séparés, Draco et meshopt

Dans **Formats des fabricants** (Ctrl+Maj+Espace, N), « Ajouter les fichiers du modèle » accepte le document avec ses compagnons. Pour conserver une hiérarchie de répertoires, « Choisir le dossier du modèle » transmet ses chemins relatifs. Un dossier doit contenir une seule entrée .gltf ou .glb. Maj+N garde la commande d’import existante.

| Attendu | Couverture |
|---|---|
| Ressources d’origine | Les URI sont rapprochées des noms du lot, jamais téléchargées. Les autres fichiers du dossier ne sont ni ouverts ni archivés. Les doublons, chemins non locaux et fichiers absents sont nommés. Les textures, matériaux par sommet, normales et animations ne deviennent pas des objets natifs. Le rapport annonce les images reçues et les normales non reprises. |
| Compression | Draco et meshopt sont chargés à la demande, depuis les fichiers servis par Fadi. Décodage de la position et des indices Draco triangulés ; meshopt décompresse les vues validées. Les autres extensions requises, dont KHR_mesh_quantization, sont refusées, pas interprétées comme un autre format. |
| Validation | Borner les fichiers, les vues et les sorties. Refuser les indices invalides, les tailles déclarées incohérentes, le GLB tronqué et un modèle compressé illisible avant pose. Un échec ne laisse pas d’aperçu périmé. |
| Moteur Planche | Les résultats des décodeurs alimentent le lecteur natif et son chemin d’insertion en Worker, y compris « Alléger à l’import ». Le lecteur garde les occurrences, les transformations et les choix d’unité/axe. Les modèles anciens continuent à être lus sur le même chemin. |
| Archive D-GD-29 | Un fichier autonome est rangé tel quel. Pour un lot, `*.fadi-lot.gltf` est une enveloppe glTF 2.0 sans scène, reconnue par son extension interne `extras.fadiLotGltfV1` (ce n’est **pas** un ZIP). Elle conserve les octets et les chemins d’origine et se relit depuis le panneau ou en rechargeant une référence. Elle utilise l’archive par compte déjà autorisée, sans migration ; refuser si le plafond existant de 60 Mio ne permet pas de ranger l’enveloppe. Elle n’est pas un export de scène public. |

### Provenance et avis de licence

- **Three 0.186.1**, verrouillé au lockfile, fournit et charge les actifs Draco glTF. Pas d’appel à un CDN. SHA-256 de `draco_decoder.wasm` : `a680d927bed9cb864ddbd63521868891af2bfbe755092761b4837487618df8ac`. SHA-256 de `draco_wasm_wrapper.js` : `8bb2952d2ba7d67e1414f8df819410cb0434a666be53f671fff75f68843d76f6`. [Avis de distribution Three / Draco](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/libs/draco/README.md) ; [licence Apache-2.0 livrée](licences/Draco-Apache-2.0.txt). La provenance est identifiée par version de la distribution et empreintes des deux actifs, pas par une version Draco upstream non déclarée dans ces actifs.
- **meshoptimizer 1.1.1**, résolution effective du lockfile, [licence MIT livrée](licences/meshoptimizer-MIT.txt). Aucun encodeur chargé dans la Planche.
- **Lantern** : extrait de la deuxième primitive de [Lantern, Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Lantern), © 2017 Microsoft (sbtron), compression © 2018 Frank Galligan, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Les octets Draco de la vue 1 à l’offset 17 392, longueur 15 281, sont repris sans recompression (blob d’origine `2ef994863d735e24e11efd2f240df94bc03290e9`) ; le test reconstruit uniquement l’enveloppe GLB sans textures. Le témoin non compressé est le deuxième maillage du même exemple, blob `85fd54276f6cfd83207b34913458bb08fda2116a`. Tolérance dérivée de l’attribut POSITION (11 bits, range 1,3047008514404297, soit un pas de 0,000637 m), plus l’arrondi du panneau. Témoin GLB livré SHA-256 `622df448fa0a8ea6301a0b05a984711e56e43166f9daab36f705510135927aae`.
- **Triangle meshopt** : triangle synthétique Fadi avec une instance répétée, positions Float32 et compression ATTRIBUTES, tampon de repli absent. Témoin GLB livré SHA-256 `a60c352618f7a7aee42d320d7082163ba88c0ac698f0e74a3782e059b759d9e7`.

### Recette

`BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-fabricants-gltf-compresse node apps/web/e2e/planche-fabricants-gltf-compresse.mjs`

Dans le job Planche :

```sh
set -o pipefail
OUT=atelier-captures/planche-fabricants-gltf-compresse node apps/web/e2e/planche-fabricants-gltf-compresse.mjs 2>&1 | tee -a e2e.log
```

Ajouter `planche-fabricants-gltf-compresse` à `E2E_DEFAUT` au même emplacement relatif (après la recette historique des fabricants). Aucun workflow n’est modifié par ce patch. La recette compare un fichier séparé à un GLB meshopt, les bascules Y/Z, l’export et sa relecture, la restitution des octets d’archive, Draco et le refus d’un fichier tronqué.
