# Colorgram CG-A — Historique

Heures en heure suisse (Europe/Zurich, CET).

## 5 décembre 2026

- **17 h 30** — Codex 1 reçoit le noyau fonctionnel CG-A (#692) et lance l'audit en lecture.
- **17 h 35** — Codex 1 publie l'interface CG-A → CG-B actualisée (commandes `modifier`, `verrouiller`,
  `choisirAmbiance`, `affecter`, `generer`, `melanger`, `ajouter`, `supprimer`, `charger`, `origine` ; `annuler`,
  `retablir`, `appliquer`).
- **17 h 37** — Codex 1 livre le diff en trois parties contre `b446dbe8` (SHA-256 `23c66ec5…b578`) : types, palette,
  ambiances, résolveur, historique, 12 tests. Audit : `classification.ts` et `categories.ts` non réutilisés (usages
  distincts), `sansColorationThematique` et D-GD-55 préservés, aucun champ Colorgram dans les routes ni la composition.
- **17 h 41** — Le maître d'ouvrage valide la section 11 du contrat.
- **17 h 43** — Claude intègre le diff de Codex 1 tel quel (commit `11d33581`).
- **17 h 45 – 18 h 03** — Revue Claude. Défauts constatés par sondes puis corrigés :
  1. `choisirAmbiance` acceptait une ambiance inconnue à l'exécution : brouillon non réhydratable.
  2. `verrouiller` acceptait un verrou non booléen : brouillon non réhydratable.
  3. Les métadonnées d'historique (`id`, `at`, `action`) et l'identifiant de carte n'étaient pas contrôlés : une session
     produite par le modèle pouvait être refusée à la réhydratation (perte du brouillon au rechargement, T5).
  4. `origine` avec verrous restaurait **par position** : après une suppression, `roads` recevait le défaut de
     `vegetation`, `buildings` celui de `roads`, etc. (le décalage de T16). Restauration désormais par ID d'origine,
     puis par premier rôle lié ; sinon la couleur reste telle quelle.
  5. `colorgramShades` renvoyait `#NANNANNAN` pour un HEX invalide : liste vide désormais ; HEX en minuscules accepté.
  6. Un hasard non fini ou des paramètres non finis produisaient un HEX corrompu signalé sous `colors[i]` : refus
     explicite `random` / `parameters` ; le hasard fini est ramené dans [0, 1].
  7. Toute sortie d'`editColorgramPalette` est revalidée (y compris une palette d'entrée corrompue), commande
     inconnue refusée (`edit.type`).
  8. Textes libres de session bornés à 200 caractères (`COLORGRAM_TEXT_LIMIT`).
- Tests ajoutés : `colorgram-proprietes.test.ts` (32 cas : invariants sur 12 séquences aléatoires à graine de 80
  opérations rejouées à l'identique, annuler / rétablir complets, plafond 80 et branche, idempotence, bornes 2 à 10,
  suppression à chaque position, origine et chargement avec verrous, 15 commandes invalides, mutations JSON hostiles
  dont `__proto__`, 2 000 mutations aléatoires sans exception, profil versionné, pureté). 17 de ces cas échouent sur
  le diff initial et passent après correction.
- **18 h 03** — Vérifications locales : `check-module-deps` conforme ; `npm run typecheck` vert ; `geodata-model` 41
  fichiers, 341 tests verts (44 Colorgram) ; `npm test` : paquets et web verts, API 1 259 tests verts et 34 fichiers
  non collectés faute de base PostGIS de test (`TestDatabaseRefusal: TARGET_REQUIRED`, contrôle non exécutable ici) ;
  `npm run build` vert ; `check-continuity` conforme. CI non lancée (aucun push).
