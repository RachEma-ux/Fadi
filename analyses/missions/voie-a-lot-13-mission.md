# Voie A · lot 13 · Profils de rendu

## Mandat

- Branche d’intégration prévue `codex/voie-a-lot-13`. Base visée `6e08ca23ea556b41a3c59de5dd58b3244d9be35d`, tête A8 qui comprend le lecteur WebGL2 de #810 et le correctif A8.
- Le plan V1 §2 prescrit l’extension 10 après A5, avec les matières F12, l’ambiance C2 et la parité de la CAO par défaut. Le visa donne Planche et C2 comme hôtes de l’extension et Studio P.118 comme témoin.
- Plan, maquette et visa. [Plan A13](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872966068) · [Maquette](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874861314) · [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874975577)

## Périmètre et dépendances

- `lib/moteur-3d/profils.ts` définit les profils et les replis. `vue-planche.ts` utilise les options de faces existantes. Technique laisse la vue inchangée. Analytique réutilise les résultats et légendes qualifiés. Architectural utilise le rendu F12 de la matière et son cache. Le choix est transitoire et préserve les réglages CAO, le cadrage et la sélection.
- `lecteur-presentation.tsx` garde le GLB, le plan de vol, l’environnement défini dans C2, le mouvement réduit et le basculement existant vers la version allégée. Architectural retire le halo et le grain de la lecture. Cinématique réutilise la lecture existante et ses réglages. Le sélecteur est injecté par Planche, les entrées de publication n’en chargent pas le composant.
- Extension inactive au départ. `registre-sandbox.ts`, `extensions-sandbox.ts` et `barres-nommees.ts` exposent la commande dans la famille Matières et rendu. Porte M `Ctrl+Maj+Espace, Maj+M, Maj+J`, accès tactile par Outils. `filters` (`adjustments-alt` est pris depuis par « Ajuster les faces dynamiques ») provient de Tabler 3.49.0, déjà dépendance du Web. [Icône officielle](https://github.com/tabler/tabler-icons/blob/v3.49.0/icons/outline/filters.svg)
- `selecteur-profils-rendu.tsx` et `sandbox.css` portent le panneau. Les fragments `Planche.tsx`, `messages.ts`, `en.json` et `ci.yml` sont indépendants à l’application. Aucun nouveau fetch, aucune migration, aucune dépendance.
- Les fichiers de tests du registre, des extensions, des barres et de l’indépendance vérifient la commande et la frontière. La recette `planche-profils-rendu.mjs` couvre FR/EN à 1440/390 px, le PNG CAO et C2. `planche-irradiation.mjs` relève la carte et la légende F17 sous le profil Analytique.

## Recette d’intégration

1. Appliquer les fragments sur la base visée. Régénérer le catalogue de pictogrammes avec `npx tsx apps/web/scripts/generer-pictogrammes-sandbox.ts` et vérifier l’identité du fichier. Revérifier la lettre dans le registre de main et des PR ouvertes.
2. Exécuter le build, le typecheck, les tests et le build API, puis le contrôle de fusion sans commit contre `origin/main`. Rejouer après résolution si nécessaire.
3. Exécuter `planche-profils-rendu`, `planche-irradiation`, `planche-textures-servies`, `planche-lecteur-presentation`, `planche-ambiance-presentation`, `planche-publier-presentation`, `studio-rendu` et `studio-exemple-p118`. Comparer les témoins Studio P.118 aux mêmes conditions sur la base. L’émulation mobile Playwright CI est le banc visé.
4. Pour C2, relever la version, la cadence de présentation et le poids brut et gzip du lecteur hors ligne. Le seuil existant de 30 images/s sur les deux premières secondes de la version complète reste appliqué. Pour Studio, relever la médiane CPU de huit trames déjà prévue par EX-057. Garder la parité des PNG et du cadrage dans Planche.
5. Remettre les preuves à #692 avant PRÊT. Le diff et les contrôles isolés sont disponibles séparément du cycle Git/npm/Chromium du fil d’intégration.
