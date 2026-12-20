# Voie A · lot 12 · Visite virtuelle

## Mandat

- Base visée `b1c093759feb1aeddfd07e458f213e3c65e13143`. Branche d’intégration prévue `codex/voie-a-lot-12`.
- A5 est fusionné sur main par #754. Les espaces BIM natifs utilisés ici sont les silhouettes de sol des locaux, les niveaux rattachés, les baies de mur, les escaliers et les rampes aux raccords attestés. Le contrat A12 ne dépend pas d’A10, d’A11 ou de l’intégration du rendu A13.
- Le coordinateur a visé le graphe pur et la navigation immersive. La maquette doit recevoir son visa avant le raccord Planche. La création éditoriale de visites relève d’A16b. [Plan](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875433769) · [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875592251) · [A5](https://github.com/RachEma-ux/Fadi/pull/754)

## Fichiers et livraisons

| Point | Fichiers prévus | Limites |
| --- | --- | --- |
| 1 · Graphe de visite | `packages/sandbox-planche-model/src/graphe-visite.ts` et `graphe-visite.test.ts`. Export public ciblé dans `index.ts` si le raccord en a besoin. | Transformations et raccords dérivés des objets natifs. Aucune dépendance, aucun état d’interface. |
| 2 · Navigation immersive | `apps/web/src/lib/moteur-3d/navigation-immersive.ts` et `navigation-immersive.test.ts`. | Navigation géométrique et guidage purs. Compter les obstacles, refuser les traversées indéterminées, conserver les causes. |
| 3 · Raccord après visa | `visite-immersive.tsx`, `vue-planche.ts`, `extensions-sandbox.ts`, `registre-sandbox.ts` et les contrôles associés. `sandbox.css`, pictogrammes et indépendance selon le raccord. | Réutiliser le contexte WebGL2 et la caméra de Planche. Réserver séparément `Planche.tsx`, `messages.ts`, `en.json` et `ci.yml`. |
| Recette | `apps/web/e2e/planche-visite-immersive.mjs` après visa de l’interface. | Bureau 1280 px et mobile 390 px, en français et en anglais. Cycle npm complet et contrôle contre main par l’intégration. |

## Données et géométrie

- Lexique Planche existant. Un local garde son identifiant, la face de sol de la racine et son niveau attesté. `positionsFace` fournit son contour extérieur et ses trous. Une hauteur déclarée ou mesurée vient de `mesurerLocal`. Les hauteurs, contours ou rattachements absents sont signalés avec leur motif. L’axe vertical reste Z, avec des coordonnées locales exprimées en mètres.
- Une liaison horizontale atteste le même niveau, le passage hébergé et ses deux extrémités dans des espaces distincts. Le calcul reprend l’axe, l’épaisseur, l’allège et la hauteur de la baie native. Une fenêtre ou un passage masqué par la géométrie reste indisponible. Les deux niveaux et la géométrie de circulation attestée sont obligatoires pour une liaison verticale. Une référence IFC sans géométrie ou un escalier sans raccord qualifié reste absent du graphe praticable.
- La navigation prend un déplacement demandé par l’hôte et vérifie sa trajectoire entière, y compris les bords des trous. Le mode guidé enchaîne les seuls passages attestés. Les points de départ et d’arrivée appartiennent aux contours praticables. Toute demande sans liaison renvoie un motif. Aucun seuil de vitesse, gabarit corporel ou valeur normative n’est ajouté aux points 1 et 2.
- L’interface reprendra les commandes de caméra de Planche dans la visite en lecture seule. La hauteur de caméra existante est un réglage de vue. Les chemins et résultats sont dérivés de la révision ouverte. Une édition qui invalide un raccord met fin au parcours courant. Quitter restitue la caméra, la sélection, le contexte d’édition et le focus.

## Preuves attendues

1. Tester les locaux contigus avec et sans baie, la fenêtre, la face supprimée, la hauteur inconnue, le trou de dalle, le changement de niveau attesté et le raccord manquant. Vérifier que la dérivation ne change aucun objet du modèle.
2. Vérifier le segment complet en mode libre. En mode guidé, comparer l’ordre des locaux, niveaux et liaisons au témoin d’entrée et vérifier le motif d’arrêt si la destination est inaccessible. Rejouer après invalidation d’une ouverture.
3. Après visa de la maquette, rejouer le menu, les deux modes, les motifs et la sortie à 1280 et 390 px. Vérifier l’identité de la caméra, de la sélection et du nombre de pas après la sortie.
4. Exécuter `npm run build`, `npm run typecheck`, `npm test` et `npm run build -w apps/api`. Vérifier la compatibilité avec `origin/main` et rejouer les recettes concernées. L’analyse et les essais en V8, si le poste Cloud reste indisponible, accompagnent le diff. Le signal PRÊT suit le cycle exact du fil d’intégration.

Fiche et maquette dues à 00 h 30 Zurich. Patch des points 1 et 2 dû à 01 h 30 Zurich. Points d’avancement toutes les 15 minutes. Le suivi et les remises appliquent la règle des quittances. [Décision de suivi](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875797044)
