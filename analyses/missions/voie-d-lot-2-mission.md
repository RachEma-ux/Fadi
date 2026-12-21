# Voie D · Lot 2 · Contrats K2, K3 et K4

Branche locale `codex/voie-d-lot-2` issue de `main@4639202c374843db00dbc519b9de921a6d355565`. Premier report du stock Dot dans l’ordre approuvé. La branche `codex/voie-d-lot-1` porte déjà Studio 05 et ASP-L06. Effort M pour les lecteurs et leurs tests. [Plan général, §5 et §7](../concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#5-voie-d--studio-parcours-et-contrats) · [Mandat](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878964809) · [Ordre visé](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878966523)

## Unités et limites du lot

| Unité | Report du stock | Dépendance d’intégration |
|---|---|---|
| K2 · Atelier / Planche vers Studio | Modèle et variantes. Captures de quantités F11 avec les unités natives et une identité de révision exacte. La lecture distingue capture absente, zéro et volume non évalué. | Le raccord ultérieur demande un émetteur de captures F11 et un consommateur Studio autorisés. |
| K3 · Studio vers Atelier / Planche | Programme, contraintes et recommandations, associés à une étude Studio et à un modèle cible exacts. Le lecteur compare les trois jeux et l’empreinte à une décision courante et distincte. | S01 est le prérequis du raccord. Le report pur des contrats suit P1. |
| K4 · Atelier / Planche vers Parcours | Modèles et pièces approuvés sous une identité de dossier, avec révisions, formats et empreintes. Égalité du jeu avec la décision courante. | P01 reste un lot ultérieur et dépend de K4 puis de K5 selon les publications qualifiées. |

Les trois formats `/1` restent ceux de Dot. Le contexte de confiance injecte deux relectures sur les références, une sous les droits de l’auteur et une sous les droits du destinataire. Elles renvoient la référence effectivement relue ou un refus. Les lecteurs comparent les références exactes avant de rendre un contrat. Une décision valide ne dispense pas des deux relectures. La portée et les identités de l’appelant sont hors de l’enveloppe à lire. Le lot s’arrête aux contrats purs. Les raccords, les interfaces, K5, les migrations et l’activation restent dans leurs mandats respectifs.

## Fichiers concernés

| Surface | Fichiers |
|---|---|
| K2 | `packages/domain-model/src/contrat-atelier-planche-k2.ts` et son test |
| K3 | `packages/domain-model/src/contrat-studio-atelier-planche-k3.ts` et son test |
| K4 | `packages/domain-model/src/contrat-livrables-modele-k4.ts` et son test |
| Références et validations communes | `reference-modele.ts`, `reference-etude-studio.ts`, `validation-contrat.ts`, `droits-contrat.ts` |
| Entrée du paquet | `packages/domain-model/src/index.ts` |
| Mission | `analyses/missions/voie-d-lot-2-mission.md` |

## Preuves attendues

- Rejouer les cas d’origine de Dot. Pour K2, vérifier les captures du métré natif avec une forme de transport qui préserve la frontière du modèle sans dépendance. Pour K3, vérifier l’intégrité de chaque jeu approuvé. Pour K4, vérifier l’intégrité du jeu de pièces et les révisions et empreintes exactes.
- Vérifier pour chaque lecteur l’absence d’autorité, la révocation de l’un des deux accès et la relecture d’une référence voisine. Comparer les révisions numériques et textuelles sans conversion implicite là où elles sont admises par le contrat.
- Contrôler l’export du paquet, la définition unique de chaque format et de chaque référence, les frontières, le build, le typecheck, les tests et la vérification de fusion sans commit. Compiler l’API consommatrice du modèle de domaine.
- Les preuves exécutables de ce report sont des tests de contrat. Une recette produit requiert les raccords et la cible prévues par les lots d’intégration.
