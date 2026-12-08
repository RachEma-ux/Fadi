# Recette ASP-L13

QA-23 utilise le véritable composant Présenter, le validateur de brouillon partagé avec l’API L03 et la navigation discrète C2 commune au lecteur de Planche et au récit. Chaque nouvelle carte possède un identifiant, sa famille initiale, son titre modifiable, sa légende, une caméra et une palette figées. Un dossier ancien reste lisible.

| Vérification | Résultat |
|---|---|
| Vitest, configuration Studio et lecteur C2 de Planche | 26 tests réussis. Ordre, titres, limites et conservation des deux références de révision contrôlés. |
| TypeScript du paquet domain-model | Réussi. |
| Playwright sur Chromium de l’hôte | Édition, doublon, tri, lecture directe, clavier, événements tactiles, changement de carte après cinq secondes avec horloge pilotée, fermeture et mouvement réduit. Enveloppe React réelle, HTTP de session et liste d’études simulés. |
| Sources analytiques | Un brouillon sans référence résultat/représentation affiche « Vue de travail ». La restitution d’un résultat qualifié reste à vérifier avec le producteur et son autorisation sur préproduction. |
| Temps | La lecture fait progresser uniquement l’index du récit. La carte conserve le résultat référencé et la représentation de la vue de travail reste intacte à la fermeture. |
