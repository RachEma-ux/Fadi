# F23.2 — Lecture par l’agent de la personne

Les outils existants `planche_lister` et `planche_lire` gardent leur contrat. `planche_quantites` utilise le métré Planche sur la version enregistrée et indique unités, version et volumes partiels ou non évalués. La réponse détaillée est bornée et le nombre de lignes non rendues est annoncé. Aucun outil ne modifie la Planche.

`planche_emprises` (A15.1, agent spatial IA) rend les boîtes englobantes de la version enregistrée : le dessin entier et les objets de la racine (tous, au plus 200 avec le nombre d’omis, ou la liste demandée), en mètres, coordonnées locales de la Planche, avec version et empreinte. Un objet inconnu est « introuvable », un objet sans géométrie « vide ». Même budget que les quantités ; au-delà, « non évalué ».

## Sélection et capture ponctuelles

1. Le jeton existant demande `planche_selection` ou `planche_capture` en indiquant la Planche. Il obtient un identifiant, pas la vue.
2. La personne ouvre la boîte Agents **dans cette Planche**. La demande nomme le destinataire et indique quelles données seront lues. L’acceptation est explicite. La vue doit encore représenter la version enregistrée et être en cours d’affichage ; sinon rien n’est envoyé. Fermer le panneau sans accepter n’envoie rien.
3. Le même jeton, toujours actif et dans sa portée, relit avec l’identifiant de demande. Une image n’est envoyée que dans le résultat MCP sous forme de PNG. Après la première lecture, la même requête est « non évaluée ». Une sélection explicitement vide garde son sens.
4. Les résultats sont bornés et éphémères : 90 secondes, 4 demandes par compte, au maximum 64 demandes globales ; PNG de 180 000 octets / 1024 px par côté maximum. Aucune image ni sélection dans le journal, aucun nouveau jeton, aucune extension de portée et aucune écriture dans un modèle.

Le pont est en mémoire du processus. Après redémarrage ou si deux requêtes atteignent des processus différents, le résultat est indisponible et une nouvelle autorisation est nécessaire ; pas de récupération depuis la base, ni d’extrapolation à partir du dernier dessin. Les seules écritures durables sont celles du journal existant et de suivi du jeton.

## Recettes

- Tests modèle/protocole, règles du pont et métré réel avec base simulée. Le scénario API DB‑3 couvre aussi la chaîne HTTP et une version remplacée.
- `BASE_URL=http://localhost:3001 node apps/web/e2e/planche-agents-lecture.mjs` : navigateur et API natifs, deux comptes, deux jetons du compte A, accord et refus écran, capture et sélection à usage unique, journal et révocation.
- Après validation de la recette, placer la commande en CI à côté de `planche-agents.mjs` dans sa tranche actuelle et dans E2E_DEFAUT. Le patch ne change ni workflow ni infrastructure.
