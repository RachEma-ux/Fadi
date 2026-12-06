# K2 / K4 — Échanges de modèles vers Studio et Parcours

Base d’implémentation : `743dbb78d5fcefbb3112d3e6d6432c51774057f2`. Deux contrats versionnés, en bordure des modules, sans API, persistance, nouvel écran ni orchestration de publication. Ils ne remplacent ni le contrat GeoData G25, ni un contrat de maquette ou de rendu. Le noyau 3D, les quatre domaines Studio, Sandbox et les 21 étapes du Parcours ne sont pas modifiés.

## K2 : Atelier / Planche → Studio

`atelier-planche-vers-studio/1` : une référence de modèle (origine, ID, révision exacte), les références de variantes et zéro ou plusieurs captures du métré natif Planche F11. Chaque capture indique la **même révision** que l'un des modèles de l'enveloppe. Révision numérique et identifiant textuel restent distincts, même s'ils s'affichent pareil.

- Le transport n'arrondit et ne réagrège rien. Bornes, lignes, surfaces nettes de faces, nombres, totaux, géométrie d’encombrement et motif du volume sont portés dans le `Metre` existant.
- Les unités sont celles de F11 : mètres, mètres carrés, mètres cubes ; les comptages n'ont pas d'unité. Une surface de faces n'est pas automatiquement une surface réglementaire ou commerciale.
- Une quantité numérique à zéro est une mesure. `volume: null` et le motif natif signifient « Non évalué / Not assessed ». Aucune capture à cette révision n'est pas une capture vide et ne produit ni zéro, ni estimation de secours.
- Emplacement : `apps/web/src/lib/contrats-projet/contrat-atelier-planche-k2.ts`, à côté des références communes, et non sous `modules/studio/` : le Studio n'importe jamais le modèle du Sandbox (frontière AX18/AX19, `sandbox/independance.test.ts`), alors que K2 porte le `Metre` de la Planche.
- Les tests fabriquent les mesures par le **vrai** calcul F11 : parallélépipède fermé, rectangle ouvert et modèle vide. Ils vérifient également version future, unité incohérente, mauvaise révision et valeur non évaluée remplacée par zéro.

## K4 : Atelier / Planche → Parcours

`atelier-planche-vers-parcours/1` : un dossier, une référence de décision et la liste exacte des modèles/livrables examinés. Révision, empreinte SHA-256, format et association du livrable à son modèle restent figés. Aucune URL publique, donnée de compte ou commande de diffusion ne circule dans cette enveloppe.

Le lecteur reçoit **séparément** le dossier attendu et une décision résolue par le service d'autorité du consommateur. Si ce service ne fournit pas une décision actuelle approuvée, la lecture est refusée. La structure du JSON, une affirmation de l'émetteur ou l'empreinte seule ne constituent jamais un droit d'accès. Comparaison de l'ensemble des références/révisions/empreintes, indépendamment de l'ordre ; une pièce retirée, changée ou dupliquée et un autre dossier échouent. Aucun accès aux octets ou affichage dans Parcours n'est déclenché par la lecture. Le raccord producteur/consommateur et le contrôle effectif par le serveur restent un chantier d'intégration distinct.

## English summary

K2 transports immutable model and variant references together with the native F11 measurement output. Units and precision are unchanged; zero, an unevaluated volume and an absent capture are distinct. K4 can read a manifest only against a current, independently supplied approval for the same dossier and exact models and deliverables. Neither contract grants access, opens an application route, publishes anything, or changes the Parcours workflow.
