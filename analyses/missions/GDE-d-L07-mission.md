# GDE L07 — Espacement de présentation des calques

| Point | Relevé |
|---|---|
| Mandat | GDE-L07, étape 8.5 et GDE-06, charge M · 2 unités |
| Branche locale | `codex/gde-d-l07`, à partir de L06-R4 |
| Dépendance | L06-R4 pour le rendu en profondeur, L06-R3 pour le rang visible, L06-R2 pour le départage et L04-R+R2 de G2 pour le raccord de l’aperçu partagé. |
| Remise | 21 décembre, 5 h 30 Zurich pour le rejeu sur L06-R4. Traductions et raccord partagé remis dans leurs fragments. |

L’éclaté translate les groupes dans l’axe Z du repère local, à partir de leur pose initiale et de leur rang dans la composition. Le rang d’un calque masqué reste occupé pour les translations. Le rendu utilise le rang compact de L06-R3. La pose revient exactement à l’origine quand l’utilisateur rassemble les calques. L’hôte reprend l’espacement existant du contrat et garde les transitions à l’écran. La sauvegarde des définitions reste propriété de L03. [Plan et maquettes visés](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895992586) · [Ordre de reprise et fichiers communs](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7896873887)

## Périmètre

- L’animation et ses témoins sont dans `apps/web/src/modules/geodata/etat/eclatement-diagramme.ts` et `eclatement-diagramme.test.ts`. Le lecteur `DiagrammeAxonometrie.tsx` de L06 applique la pose des groupes et `panneaux/diagramme/PresentationEclatee.tsx` porte la commande de présentation. L’adaptateur transmet l’espacement existant et le repère de la révision. Les messages restent dans le catalogue du diagramme.
- La recette `apps/web/e2e/gde-eclate.mjs` réutilise l’hôte de recette L06 et sonde un témoin synthétique multicouche. Elle vérifie T05, le maintien du rang d’un calque masqué, la sélection après changement d’ordre, la réduction des animations et le retrait du droit pendant une transition. L’horloge du navigateur garantit l’observation des images intermédiaires et la sonde suit les dessins directs comme indexés.
- Le fragment partagé de l’aperçu et de son style suit la tête L04 que G2 annoncera. Le catalogue `en.json` est remis séparément. La preuve de cycle est consignée pour la tête réellement rejouée.

## Ordre d’exécution

1. Vérifier les poses pures et les transitions avec une horloge contrôlée. L’entrée d’espacement reste une distance finie non négative issue du contrat ou de la commande utilisateur.
2. Brancher la translation sur les groupes du lecteur et vérifier caméra, picking, ressources et interruption. Les positions canoniques, cotes, empreintes et lectures restent celles de la révision autorisée.
3. Raccorder l’aperçu sur la tête de G2, intégrer les traductions et rejouer build, typecheck, tests et recette. Le maximum de recette n’engage que le témoin. Toute limite technique constatée est signalée avec sa preuve.
