# F15.7 — Import FBX des fabricants

Importer un fichier FBX depuis la carte Fabricants. Aucun décodeur n’est chargé avant le choix du FBX. La lecture et la réduction optionnelle utilisent le Worker d’import existant ; le dessin ne change qu’après confirmation. L’unité et Y/Z haut sont lus s’ils sont portés par le fichier. Les réglages non déclarés doivent être choisis avant d’afficher les dimensions ou de poser. Un axe X haut, négatif ou incompatible produit un refus explicite plutôt qu’une conversion supposée. La lecture est annulable et soumise au budget local de lecture de 20 s et aux plafonds annoncés.

- Le panneau affiche nombre d’objets, triangles et matières simples (teinte diffuse). Les textures et animations ne sont pas importées. Une pose anisotrope, cisaillée ou réfléchie forme un groupe distinct ; les maillages réellement partagés entre poses rigides continuent à utiliser les définitions natives.
- Limitation connue (revue Codex A, P2) : un maillage à plusieurs matières est découpé en un groupe par matière ; un solide fermé à deux matières devient deux groupes ouverts (volume non évalué). Garder le nœud entier avec une matière par face est une suite à prévoir.
- Le FBX reçu est archivé tel quel dans le compte (D-GD-29) après confirmation. L’ajout à l’archive repose sur la paire de migrations `apps/api/src/db/migrations/0038_sandbox_references_fbx.sql` (contrainte de format étendue, NOT VALID, `laz` conservé) et `0039_sandbox_references_fbx_validate.sql` (VALIDATE).
- Les références verrouillées utilisent le même lecteur pour rouvrir le fichier natif du compte. Aucun export FBX, aucun changement STEP, aucune route autonome, et aucun traitement en arrière-plan sur un fichier de l’utilisateur.
- Les limites de sécurité du lecteur bornent le fichier à 32 Mio, la mémoire linéaire WASM à 256 Mio, les nœuds à 4 096, les faces complexes, groupes et triangles cumulés. Le budget de construction mesuré de la Planche s’applique en plus. Pas de ressource externe (l’ABI WASM n’a aucun import).

## Provenance et reconstruction

Bibliothèque **ufbx**, [source](https://github.com/ufbx/ufbx) à la révision exacte `fcc5d6ba444cfd3eb80677dba5e37e493941abe5` (v0.23.0), option **MIT**, copyright Samuli Raivio. Avis complet dans `outils/ufbx/LICENSE-ufbx.txt`. Aucun SDK Autodesk ni paquet de redistribution. Le petit adaptateur C est sous `outils/ufbx/fadi-fbx.c`.

Compilateur : [WASI SDK 29.0](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-29), archive Linux x86_64 SHA-256 `87d1d1a2879d139cdc624b968efad3d4a97b8078cdff95e63ac88ecafd1a0171` (Clang 21.1.4). Après vérification de l’archive :

```sh
WASI_SDK_PATH=/chemin/wasi-sdk-29.0-x86_64-linux sh outils/ufbx/reconstruire.sh /tmp/fadi-fbx.wasm
sha256sum /tmp/fadi-fbx.wasm
```

Le script vérifie les deux sources et la licence avant la compilation. Deux builds locaux donnent 309 767 octets et le SHA-256 `d1cb028ca63f378392afc2b24f4f5e1ac537da16b531f7ef153c794f84c9483a` (revue F15.7 : les six déclarations de repère sont validées telles qu’écrites ; seuls Y haut avant +Z et Z haut avant −Y, droite +X, sont convertis ; une déclaration partielle ou contradictoire est refusée avec son motif, jamais prise pour une absence), identique au fichier livré au Worker. L’application n’a pas besoin du compilateur ni d’Internet pour l’utiliser. La recette unitaire lit ce binaire directement, sans repli JavaScript.

Le témoin synthétique CC0 `apps/web/e2e/fixtures/planche-fbx-synthetique.fbx` a été créé sur Blender 4.3.2 avec `outils/ufbx/temoin-fbx.py`, sans données externes, SHA-256 `0377ec6fc7da093c0fc8bbbc70b4aaad87f7c43d0aa17dc92f4881a4465accd0`. Cube répété trois fois, dont deux poses rigides et une mise à l’échelle non uniforme, teinte diffuse bleue, Y haut, 1 cm par unité. La date de génération dans l’export Blender peut changer ses octets ; le script régénère la même géométrie témoin.

Recettes : `lire-fbx-wasm.test.ts` vérifie WASM et pose native, deux occurrences d’une définition, groupe distinct et refus. `sandbox-references.test.ts` vérifie archive, exactitude et confidentialité avec le service DB-3. `apps/web/e2e/planche-fabricant-fbx.mjs` est la recette Chromium de bout en bout après migrations.
