# État ASP-L10 / J3

Le fragment autonome porte sur le profil documentaire, la lecture API et les décisions de qualification des familles P20 et P21. Les droits de consultation et de calcul, la couche et sa version exacte, l’espace personnel, la zone et sa révision sont vérifiés pour chaque lecture. Le filtre spatial exige un recouvrement de surface. Le profil rejette les constats hors date ou sans pièce et les occurrences eau/risque sans scénario source. La dureté déclarée par la source reste distincte d’une dureté inconnue.

Une borne de fin renseignée et masquée rend la validité indéterminée. Le constat est écarté et le motif est compté. Une fin réellement absente ou nulle reste sans borne.

GeoData porte le profil documentaire. Les 51 tests unitaires et HTTP simulés, les quatre contrôles GEO‑04 et les deux contrôles BD‑2.5 passent sans base. La recette PostGIS couvre le filtre de fin masquée et reste réservée à la cible DB‑3 attestée en CI.

Le fragment utilise le schéma GeoData existant. Le routeur est monté, le panneau et ses traductions sont livrés (22.12), avec la recette Chromium `studio05-contraintes.mjs` en CI. Une source documentaire réelle exploitable reste à qualifier dans l’environnement cible. Les essais utilisent des données synthétiques.

[Mission du fragment](../../../../analyses/missions/voie-d-asp-l10-mission.md) · [Handoff](HANDOFF.md) · [Visa](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7901536938)

## Sections pliables (22.12)

Les sections « Paramètres de lecture », « Constats » et « Source des constats » sont pliées par défaut avec le composant partagé `SectionPliee.tsx` (motif L07 et L08). Leur résumé d’une ligne porte l’état, dont tout refus et tout « Non évalué ».
