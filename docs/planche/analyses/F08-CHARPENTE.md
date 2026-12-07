# F08.9 — Charpente depuis la toiture native

Maquette et extension Bois : Ctrl+Maj+Espace, Maj+B, 8. La barre affiche la toiture native visée (type, identifiant, niveau et côté d’égout). Entraxe, sections et provenance sont saisis, sans valeurs par défaut. L’aperçu affiche les axes sans toucher au modèle. Il est invalidé par une nouvelle saisie ou un changement du modèle. Poser ajoute des pièces natives dans un seul groupe rattaché au niveau de la toiture, inscrit la provenance dans les détails du groupe et alimente le Débit. Le modèle de toiture et sa signature sont inchangés ; Annuler retire la charpente seule.

Le noyau pur `@parcours/core-geometry` expose uniquement le calcul historique d’axes. L’adaptateur Atelier restitue son format existant et conserve l’ordre, les repères, les sections et les points. L’adaptateur Planche réindexe le contour à l’égout de la toiture et applique son altitude de base une fois. Aucune dépendance croisée entre applications, aucune migration ni décision dimensionnelle. Types natifs monopente/deux pans seulement, refus explicite pour une source non intacte ou trop dense. Fermes, pannes intermédiaires et liteaux restent **non évalués**.

## Qualification

- Témoin Atelier avant/après : 16 cas (monopente et deux pans, deux orientations, deux altitudes et deux entraxes), 248 axes, sections et repères identiques.
- Tests modèle : référence à un côté d’égout non nul, altitude absolue, refus, provenance et débit, verrou aperçu/pose et intégrité de la toiture, sans modifier le comportement Atelier.
- Recette `apps/web/e2e/planche-charpente-bois.mjs` : pose et annulation dans la Planche, Débit, pas d’écriture avant validation. À jouer dans le navigateur de la base jetable d’intégration.
- Superposer le patch après F08.3–8. Ses contrôles sont des contrôles de la copie locale ; la branche d’intégration réelle et le déploiement ne sont pas concernés.
