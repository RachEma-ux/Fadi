# SU-1 — Registre universel en base : mission

Programme GeoData « Source universelle » (Issue parapluie [#687](https://github.com/RachEma-ux/Fadi/issues/687),
programme `docs/workstreams/geodata/source-universelle/PROGRAMME.md`). Branche `claude/geodata-su1-registre-en-base`,
partie de `main@737d2de1` puis avancée à `origin/main` le 5 décembre 2026.

## Mandat

Reprendre la PR [#688](https://github.com/RachEma-ux/Fadi/pull/688) (branche `feat/687-geodata-source-registre`, ouverte,
en conflit) en corrigeant les écarts relevés par l'audit du 5 décembre 2026 :

1. le registre `docs/geodata/sources/registre/registre-universel-v2.json` est ajouté **tel qu'il est dans #688**, format
   `fadi-geodata/source-registry-seed/2` inchangé (le lot SU-2 l'enrichit en parallèle) ;
2. la logique pure (validation du registre, porte d'acquisition) vit dans `packages/geodata-model` ; la porte réutilise
   `USAGES` / `Usage` de `droits.ts` ;
3. une seule énumération des modalités de disponibilité (`permanent`, `distant`, `hybride`, acquisition `a-la-demande`
   combinable, portée `commune` / `privee`) avec table de correspondance documentée vers les valeurs du JSON ;
4. tables normalisées (domaines, familles, sous-familles, sources, liens ordonnés, légende des niveaux de preuve), chargées
   par la chaîne d'import existante ; JSON archivé tel quel dans `geodata_fichiers` ; idempotent par empreinte SHA-256 ;
   aucune source activée ;
5. API : `GET /geodata/api/registre-sources` en SQL avec filtres serveur facultatifs ; diagnostic
   `/registre-sources/:id/diagnostic` sur les conditions réelles en base, sans exécution ;
6. onglet Source : légende des preuves lue en base, état vide explicite, carte à gauche, catalogue à droite, 390 px ;
7. tests du modèle, de l'API (sans base) et recette e2e `geodata.mjs` étendue ;
8. documentation de lot (ce dossier) et courtes sections SU-1 à la fin de `STATUS.md` et `HANDOFF.md`.

## Périmètre

`packages/geodata-model/src/registre/`, `apps/api/src/lib/geodata/registre-sources.ts`,
`apps/api/src/routes/geodata/registre-sources.ts`, migrations `0023` / `0024`, chaîne d'import (`geodata-reference.ts`,
`archive-fichiers.ts`), `apps/web/src/modules/geodata/` (onglet Source, client, CSS), `en.json`, `apps/web/e2e/geodata.mjs`.

## Hors périmètre

- `apps/web/e2e/planche-appareils-electriques.mjs` (présent dans #688, sans rapport) ;
- `packages/geodata-model/src/analytique-environnement.ts` et son test (lot SU-6 ; source à reprendre : commit `6d109221`,
  branche `claude/project-thread-38ykf3-688`, PR #710 fermée, à conserver jusqu'à SU-6 — voir PLAN §9) ;
- le contenu du registre (qualification des candidates, preuves de licence : lot SU-2) ;
- toute activation de source, tout connecteur, tout plan persisté ou exécuté (lot SU-5) ; matrice de disponibilité (SU-4) ;
- les fichiers `docs/workstreams/moteur-3d/*` modifiés par #688 (autre chantier).
- Pousser, ouvrir la PR, fusionner : superviseur.
