# Fadi — Critères d'un travail bon et fini

Référence du contrôle final (niveau 3). Avant de rendre la main, Claude teste son travail contre chaque critère
applicable, corrige ce qui échoue, et termine par `Contrôlé : …` / `Non vérifié : …`.

## A. Avant toute action
- [ ] État lu en direct : branche, HEAD, Issues, PR, CI. Jamais depuis la mémoire d'une session précédente.
- [ ] Chantier identifié et ses fichiers lus : `docs/workstreams/<chantier>/` HANDOFF → STATUS → TASKS → CONTEXT.
- [ ] Gel en cours ? Autorisation de Roch (ou délégation écrite jointe) pour fusion, gel, annulation en masse, réinstallation, production.

## B. Code
- [ ] `npm run typecheck`, `npm test`, `npm run build` verts en local ; recette e2e touchée rejouée.
- [ ] Les 21 étapes intactes ; aucun texte d'interface sans sa traduction dans `en.json`.
- [ ] Aucune donnée inventée ; exigence, hypothèse, recommandation distinguées ; valeur absente = « non évaluée ».
- [ ] Repères tagués, conversions explicites ; géométrie hors React.
- [ ] Planche : chaque nouvel outil ou commande a icône propre, barre d'outils, raccourci (D-202).
- [ ] Aucune donnée de référence en dur dans l'interface (D-GD-29).
- [ ] Une recette attend un état observable, jamais un délai fixe.
- [ ] Sandbox et Planche de l'Atelier restent indépendants : aucun import, clé de stockage ni appel partagé.

## C. PR et CI
- [ ] Description selon `.github/PULL_REQUEST_TEMPLATE.md` ; PR Studio : « Unité de travail » et Issue liée.
- [ ] Un push par cycle de relecture ; PR empilée sans report de `main` hors de son tour.
- [ ] CI verte sur le SHA de tête ; un rouge est résolu, jamais annulé, sauté ni mis en quarantaine.
- [ ] Dépôt public : aucun serveur, adresse, courriel ni secret dans le diff, la PR ou un commentaire.

## D. Interface (quand l'écran change)
- [ ] Rendu vérifié par capture, comparé avant / après à la référence fournie (SketchUp, maquette, image de Roch).
- [ ] Téléphone et ordinateur ; cibles tactiles ≥ 24 px ; aucune violation d'accessibilité critique ou grave.
- [ ] Si aucune capture n'a pu être faite : le dire explicitement.

## E. Livraison et compte rendu
- [ ] Statut exact : Implémenté / Vérifié / Accepté / Déployé, jamais l'un pour l'autre.
- [ ] « En ligne en préprod » seulement avec la capture `sudo fadi-preprod status` de Roch.
- [ ] STATUS.md et HANDOFF.md du chantier mis à jour et poussés.
- [ ] Heures en heure de Zurich ; commandes serveur données une par ligne ; chaque chiffre marqué mesuré ou estimé.
- [ ] Ce dossier Drive : TACHES.md et JOURNAL.md mis à jour.
