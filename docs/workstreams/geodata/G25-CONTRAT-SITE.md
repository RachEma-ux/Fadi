# G25 · Contrat GeoData → Studio : un format par contrat

Lot G25 du plan exhaustif V1 (« Contrats GeoData → Studio, `geodata.reference-site/1` étendu, versionné ; contrat qualifié avant consommation »). Relevé et correction sur `main@465f026c`, visa du coordinateur du 20.12.2026 (option 1).

## Défaut corrigé

Deux contrats différents portaient la même chaîne de format `geodata.reference-site/2` :

| Contrat | Module | Forme | Consommateurs sur main |
|---|---|---|---|
| Enveloppe de site G25 (`b1d4052f`) | `packages/geodata-model/src/contrats.ts` | `format`, `reference` (v1), `sources`, `colorgram`, `empreinte` | K1, par `lireEnveloppeSite` (`apps/web/src/lib/contrats-projet/contrat-geodata-k1.ts`) ; tests et témoin A10. `constituerEnveloppeSite` n'a aucun appelant en production : aucune enveloppe n'est produite ni stockée. |
| Référence de site d'une étude Studio 05 | `packages/geodata-model/src/reference-etude.ts` | `format`, `lecture` (v1), `perimetres` | Route `apps/api/src/routes/analyse-sites-etudes.ts`, `apps/web/src/modules/studio/analyse-sites/` (`references-etude.ts`, `SiteRepris.tsx`), recette `studio05-analyse-sites.mjs`. Valeurs persistées. |

Un lecteur ne pouvait pas distinguer les deux contrats par leur format.

## Décision et réalisation (option 1)

- `geodata.reference-site/2` reste à la référence d'étude Studio 05, déjà persistée. Elle est désormais déclarée par la constante `FORMAT_REFERENCE_SITE_ETUDE` (`reference-etude.ts`), qui lit la v1 par `FORMAT_REFERENCE_SITE` (`reference-site.ts`).
- L'enveloppe G25 prend son propre format, `geodata.enveloppe-site/1` (`FORMAT_ENVELOPPE_SITE`, `contrats.ts`). Le changement est sans migration, puisque rien n'est produit ni stocké.
- Même règle pour le plan de zone : `FORMAT_PLAN_ZONE` (`diagramme-zone.ts`), importé par `contrat-diagramme-ce01.ts`.
- Aucun consommateur web ne recopie la chaîne de l'enveloppe : K1 passe par `lireEnveloppeSite` et suit le changement sans modification.

## Garde

- `packages/geodata-model/src/formats-contrats.test.ts` : chaque format `geodata.*`, `geodata-*` ou `geospatial-*` suivi de `/N` est déclaré par un seul module du paquet, hors commentaires et tests. L'enveloppe appartient à `contrats.ts`, la référence Studio 05 à `reference-etude.ts`.
- `contrats.test.ts`, bloc G25 : l'enveloppe porte `geodata.enveloppe-site/1`. `lireEnveloppeSite` refuse une référence Studio 05 et une enveloppe recalculée à l'ancien format. `lireReferenceSiteCompatible` refuse une enveloppe.

## Contrôles

- Vitest `geodata-model` : 58 fichiers, 485 tests verts. La garde est rouge si l'enveloppe reprend `geodata.reference-site/2`, avec 3 échecs.
- Vitest web `lib/contrats-projet` et `modules/studio/analyse-sites` : 8 fichiers, 64 tests verts.
- `tsc --noEmit` vert sur `geodata-model`, `api` et `web`.
- **Non joué** : `apps/api/src/routes/analyse-sites-etudes.test.ts`, suite DB-3 refusée hors cible attestée (`TARGET_REQUIRED`). Son format Studio 05 est inchangé.

## À aligner à l'intégration

- **K1** : la branche de regroupement en cours consomme l'enveloppe. La fiche `K1-CLOTURE.md` de la clôture K1 cite encore `geodata.reference-site/2` pour `site`. Il faut la remplacer par `geodata.enveloppe-site/1`, et vérifier qu'aucun jeu de test ou témoin de cette branche n'écrit la chaîne en dur.
- Hors lot : producteur serveur de l'enveloppe (K1-M1) et lecture Studio de l'enveloppe. Aucun consommateur Studio de `geodata.enveloppe-site/1` n'existe sur main.

**English summary.** Two different contracts shared the format string `geodata.reference-site/2`. The persisted Studio 05 study reference keeps it. The G25 site envelope, which nothing produces or stores yet, becomes `geodata.enveloppe-site/1`. A package test now enforces one declaring module per format. K1 must be aligned at integration.
