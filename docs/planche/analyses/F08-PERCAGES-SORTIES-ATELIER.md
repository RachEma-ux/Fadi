# F08.7–8 — Perçages et sorties d’atelier

- **Maj+B, 7** : quincaillerie sourcée, entraxes et positions saisis en mètres, avec unités explicites admises. La trame est saisie : le pas de 32 mm n’est pas une valeur implicite. Motifs de refus : source absente, trame absente/hors trame, trou hors panneau ou profondeur impossible, superposition. Confirmer un gabarit qualifié crée les cercles natifs et les perçages dans le panneau en un pas. Le SVG du panneau contient des éléments `circle` analytiques et conserve les cotes à l’échelle 1:1 en mm.
- La liste de débit expose la quincaillerie avec sa version, sa source et sa quantité. Une occurrence liée est comptée comme une pièce physique ; le débit de panneaux CSV ne change pas. Une régénération de caisson qui supprimerait des perçages est bloquée, pas faite en silence.
- **Maj+S, J** : plan d’atelier contenant face, côté, dessus et coupe à la même échelle ; cotes hors-tout et largeur des façades présentes. Les projections réutilisent la Planche et suivent l’ouvrage. Une source supprimée rend la fenêtre périmée. L’échelle est commune aux quatre vues, au 1:20 si l’emprise tient ou au 1:50 sinon.
- **Maj+S, Maj+J** : PDF A4 paginé, listant les façades et la quincaillerie qualifiées. Référence/version, quantité, unité et source, sans prix ni données de catalogue inventées.

## Preuves à rejouer

`apps/web/e2e/planche-atelier-bois.mjs` : compte et références de test, refus hors trame puis confirmation, SVG vrai cercle, quatre vues et PDF. Exige application et base jetable sur loopback et `FADI_BOIS_BASE_JETABLE=1`. Rejouer sur Chromium avant intégration. Les tests du modèle mesurent le volume retiré, vérifient les trous et le format A4, ainsi que la conservation du modèle après création de la feuille.
