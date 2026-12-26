# Voie C · ASP-L10 · Intégrité des constats documentaires

[Mandat du 26 décembre](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8078785928) · [Plan et maquette](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8078840445) · [Visa](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8079070286)

Base `86129c8e13f7f905bdd2e9f40127ed6ed0deff62`. Vérifier aussi l’application sur `35a75e0751092b7d04df23f80059f5668e3df4fb`. Ce correctif de P20 et P21 dépend de la [lecture ASP-L10](voie-d-asp-l10-mission.md) déjà intégrée.

- GeoData vérifie les champs documentaires des clauses et des observations d’eau et de risque au moment de lire les attributs bruts. Une perte ou une coupe rend le constat inéligible. Le diagnostic ne contient ni nom de champ ni valeur.
- L’API inscrit la preuve par code dans les contrôles JSONB de la nouvelle version. Elle garde le rapport public distinct de la preuve. La consultation conserve les droits, l’instantané, la version, la date, le seuil de portée et le contrôle spatial existants.
- La lecture historique évalue les documents intacts sous les plafonds. Une intégrité incertaine est signalée. Aucun changement rétroactif des versions.
- Dans Studio 05, le résumé et le détail des constats indiquent les effectifs non évalués et leurs motifs. Les autres constats restent affichés. Le catalogue anglais est livré séparément.

## Critères de validation

1. Croiser les trois natures avec les rangs 50 et 51 en import personnel, 200 et 201 en référence. Comparer le texte à la limite de 500 ou 2 000 unités UTF-16 et le texte plus long. Vérifier le diagnostic et la conservation des absences et des fins nulles.
2. Relire une couche mixte après sérialisation, en changeant l’ordre des codes. Vérifier le cas d’un dépôt ancien confirmé après mise à jour et le refus d’un document de validité incertaine.
3. Jouer les tests ciblés du modèle GeoData, de la lecture et du client. Jouer la recette Chromium `apps/web/e2e/studio05-contraintes.mjs` en français et anglais à 390 et 1 280 pixels.
4. En CI sur DB-3 attestée, jouer le dépôt, la confirmation et la consultation dans `geodata.test.ts`, ainsi que le contrôle spatial et les motifs sur la suite `geodata-contraintes-site-postgis.test.ts`.

## Complément de contre-revue du 26 décembre

[Consigne du coordinateur](https://github.com/RachEma-ux/Fadi/issues/884#issuecomment-8080675038). Évaluer la perte après rétablissement de la nature. Si un attribut accessoire a cédé sa place et que les champs documentaires sont intacts, le constat demeure admissible. Si la dureté explicitement nulle est évincée, conserver le refus du profil. Une fin nulle reste sans borne.

Suite hors lot à examiner séparément : les diagnostics existants citant le système de coordonnées ou le type de géométrie et les journaux de codes source dupliqués. Aucun de ces chemins n’est modifié par le complément.
