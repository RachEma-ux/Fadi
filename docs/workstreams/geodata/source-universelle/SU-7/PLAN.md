# SU-7 — plan

| Étape | Contenu | État |
| --- | --- | --- |
| SU-7a | Recette `apps/web/e2e/recette-p118.mjs` : site (KML / KMZ lu dans le navigateur, polygones, périmètres déclarés), garde de confidentialité (puce, fond neutre, aucun hôte externe), Source (registre, disponibilité), Champs et récits (niveaux), Colorgram, retrait du site ; rapport sans coordonnée ; étape CI sur KML synthétique | Implémenté |
| SU-7b | Passage réel P.118 : fichier fourni par le maître d'ouvrage, lancé hors CI (`P118_KMZ`, `OUT` hors dépôt) ; rapport remis, jamais versionné | Joué le 25 décembre 2026 en local, tout conforme, périmètres non définis ; registre et champs absents de cette base, à rejouer sur une base chargée |

## Lancer la recette P.118

```
BASE_URL=https://<instance> P118_KMZ=/chemin/hors-depot/P118.kmz P118_RAYONS="local=…,urbain=…" \
  OUT=/tmp/recette-p118 node apps/web/e2e/recette-p118.mjs
```

Le script refuse un fichier ou un dossier de sortie situé dans le dépôt. Les rayons sont ceux que le maître d'ouvrage
déclare ; laissés vides, les périmètres restent « non définis » (aucune distance par défaut).
