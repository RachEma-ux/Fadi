# F22.2 · Contrôle Impression 3D

Dans **Contrôle**, commande **Impression 3D** : Ctrl+Maj+Espace, Maj+I, Maj+D. D ouvre le dépliage et G / Maj+G restent affectés au gabarit de découpe.

| Attendu | Couverture |
|---|---|
| Plateau et échelle | Saisies sans défaut d'imprimante. Encombrement sur les trois axes du modèle, comparaison dans les axes du plateau, borne inférieure par axe. Ni optimisation d'orientation ni plan de découpe. |
| Portée | Sélection par défaut. Objets, faces et chemins physiques sont distingués ; les occurrences et faces explicitement masquées sont exclues. Tout le modèle parcourt les objets visibles ; pas de réinterprétation des balises d'affichage. |
| Profil | Enregistré exclusivement dans PostgreSQL, dans `sandbox_profils_impression`. Les profils se lisent, s’enregistrent et se suppriment via `/sandbox/preferences/profils-impression` pour le compte authentifié et confirmé par les préférences Sandbox. Chaque réponse porte `Cache-Control: private, no-store`. |
| Objets ouverts | Liste et cadrage « Montrer ». Sélection native dans un contexte ordinaire ; dans le cas d'un volume composé dont l'ouverture lancerait un recalcul, seul le cadrage est autorisé, afin de laisser le modèle inchangé. |
| Parois | Un échantillon intérieur par triangle, premier impact de sortie sur une autre face du même solide. Une face sans impact concluant reste non mesurable ; les bords des faces fines sont surlignables. Pas de certification structurelle, aucune mesure d'une surface ouverte. |
| Travail borné | 2 000 rayons et 2 000 000 de tests triangulaires estimés avant les rayons ; limites conservatrices, 1 971 216 intersections estimées mesurées sur un témoin synthétique à 1 404 triangles, 121–156 ms sur cette VM (huit essais Node 24, hors maillage et transferts) ; pas de promesse de temps universelle. Travailleur dédié, 5 s au plus, bouton d'annulation, réponses obsolètes ignorées. |
| Export | STL ASCII de la même portée et à la même échelle (`1 000/N`, coordonnées mm). Le STL ne contient pas d'unité normative ; suffixe « mm » dans l'en-tête et le nom. Portée vide refusée ; ouverture refusée par défaut et forçage séparé. Export STL classique inchangé. Pas de réparation, évidage, supports ni préparation des trajectoires. |

## Recette navigateur

`BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-impression-3d node apps/web/e2e/planche-impression-3d.mjs`

Pour le job Planche de la CI, reprendre l'étape autour des autres recettes du Contrôle, avec :

```sh
set -o pipefail
OUT=atelier-captures/planche-impression-3d node apps/web/e2e/planche-impression-3d.mjs 2>&1 | tee -a e2e.log
```

La liste `E2E_DEFAUT` de préproduction reprend l’ordre des appels de recettes dans la CI. La recette ouvre une Planche jetable du compte, enregistre un profil, vérifie sa relecture serveur après réouverture avec `no-store`, puis le supprime et vérifie que la liste reste vide. Les exports STL sont téléchargés localement. La suite API `sandbox-profils-impression.test.ts` contrôle aussi l’isolation des comptes et la limite de vingt profils sous écritures concurrentes, sur la base attestée de DB-3.
