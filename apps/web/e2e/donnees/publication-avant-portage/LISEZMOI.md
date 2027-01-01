# Une présentation publiée avant le portage du lecteur

Témoins de la recette `apps/web/e2e/planche-publication-ancienne.mjs` (PLA-442). **Ne pas les refaire avec un code plus récent** : leur intérêt est de venir du code d'alors.

- Code : `3399f3ea7` (19.12.2026), dernier état avant le portage `52a017c8c` (ADR-MOTEUR3D-02).
- Scène : maison inventée, deux locaux, un refend, trois matières ; aucun emplacement, aucun compte ni projet réel.
- `fichier-hors-ligne.html.gz` : fichier remis par « Publier la présentation », compressé. Il embarque le lecteur d'alors, donc du code construit : c'est la pièce à rejouer, pas un oubli de `dist/`.
- `lien.json` : la ligne de `sandbox_presentations` écrite par l'API d'alors, sans jeton, sans compte et sans date.
- `references.json` : ce que le lecteur d'alors montrait, plan par plan (caméra, textes, image réduite à 96 × 60) ; `dessin` = le lien, ambiance coupée. Écrit par la recette (`REFERENCES=ecrire`) contre le code d'alors.
