# Fichiers étalons d'échange et de précision (X-109)

Un fichier étalon porte une valeur connue d'avance. La CI le fait passer dans les fonctions de Fadi et compare le résultat.

- `etalons.json` : registre des 62 étalons décrits, avec leur état, la valeur attendue et ce qui reste à contrôler.
- `generer.mjs` : produit tous les fichiers par du calcul élémentaire, sans aucune fonction de Fadi.
- `echange/`, `precision/`, `fabrication/`, `reglementaire/` : les fichiers.
- `apps/web/src/etalons/` : les essais, joués par `npm test` (donc par la CI, sans étape de plus).

## États

| État | Sens |
| --- | --- |
| `controle` | La valeur attendue est contrôlée. |
| `partiel` | Une partie est contrôlée ; `reste` dit ce qui manque. |
| `ecart` | L'étalon est joué et Fadi n'atteint pas la valeur. L'essai est écrit avec `it.fails` : il rougit le jour où l'écart est corrigé, et il faut alors passer l'étalon à un autre état. |
| `fichier` | Le fichier est prêt, aucune fonction de Fadi ne le lit encore. |
| `a-faire` | Pas encore de fichier ; `reste` dit pourquoi. |

## Règles

- Coordonnées fictives seulement : aucun projet, aucun lieu réel.
- Les seuils réglementaires ne sont pas dans ces fichiers ni dans l'application : seuls les calculs sont contrôlés.
- Pour ajouter un étalon : l'écrire dans `generer.mjs`, lancer `node analyses/etalons/generer.mjs`, l'inscrire dans `etalons.json`, écrire son essai.
