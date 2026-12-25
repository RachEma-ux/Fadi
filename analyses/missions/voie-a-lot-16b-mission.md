# Voie A · lot 16b · Designer de visite

## Mandat

- Base `claude/project-thread-1sgn9b-a12@de2981cd84b4bd28ade2723fa306b46b028f2ea0`. Le lot réutilise le graphe A12 et le lecteur A6. La commande « Visite virtuelle » reste dans la porte M, Maj+Z. [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879330801) · [Plan](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879189970) · [Maquette](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879281530)
- La visite préparée est privée à la Planche. Le nom saisi et les identifiants ordonnés des locaux sont la seule donnée nouvelle. Les segments, la position du visiteur, le niveau courant, le focus et la pause sont dérivés ou transitoires. L’annotation facultative emprunte la sauvegarde de modèle Postgres et le delta existants. [Validation serveur](https://github.com/RachEma-ux/Fadi/blob/de2981cd84b4bd28ade2723fa306b46b028f2ea0/packages/sandbox-planche-model/src/enregistrement-serveur.ts#L53-L70) · [Sauvegarde](https://github.com/RachEma-ux/Fadi/blob/de2981cd84b4bd28ade2723fa306b46b028f2ea0/apps/api/src/routes/sandbox-planches.ts#L77-L135)

## Tranches et fichiers

1. Contrat de l’annotation et tests, `parcours-visite.ts`, `annotations.ts`, `geometrie-libre.ts`, `delta.ts` et export du paquet sans dépendance. Navigation ordonnée et tests dans `apps/web/src/lib/moteur-3d/navigation-immersive.ts`. Lecture des documents anciens, relecture et delta de génération et retrait, conservation lors d’une édition de géométrie, refus qualifié et contrôle de révision.
2. Raccord des écrans visés dans `visite-immersive.tsx` et le panneau de préparation, lecteur A6 et hôte de caméra de Planche. La prévisualisation parcourt les points A12 validés, sans lissage entre tronçons, et restitue caméra et focus. Le geste Enregistrer produit un pas dans l’historique et passe par la sauvegarde de Planche. `Planche.tsx`, `messages.ts`, `en.json` et `ci.yml` en fragments séparés.
3. Recette Chromium du designer à 1 280 et 390 px en FR/EN. Un parcours passant par une porte et entre niveaux, un raccord absent, une révision invalidée, mouvement réduit, aperçu sans édition, pose en un pas, relecture et retour d’Échap. Rejouer les recettes A12 et lecteur C2 et vérifier la compatibilité avec main, puis build, typecheck, tests et build API.

Le premier patch est dû avant 06 h 00 Zurich. Le lot A17 porte la publication interactive.

## Interface sur le contrat intégré

- Base d’intégration `9b264ae296a53efc761d5af9ce28f0fbf91af2a2`, arbre `27db69b365048ce8a05e5519a1f2311ad9976397`. [Quittance du contrat](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879711334)
- `lecture-immersive.ts` partage les images et le curseur de navigation avec A12. `lecteur-scene.ts` et `vue-planche.ts` permettent à A6 de rendre sur la vue WebGL2 de Planche pendant l’aperçu. Les tests ciblent le franchissement par tronçons et le cycle de vie du moteur.
- `designer-visite.tsx`, `visite-immersive.tsx` et `sandbox.css` raccordent les étapes ordonnées, le refus qualifié, la lecture et le focus à la maquette. Toute révision reçue interrompt l’aperçu et demande une nouvelle vérification. Changer de Planche ferme la visite.
- `Planche.tsx` utilise son historique et sa sauvegarde courante. `messages.ts` définit les libellés et `en.json` fournit la traduction au mécanisme existant. `independance.test.ts` autorise les imports précis du moteur.
- La recette `planche-visite-immersive.mjs` couvre sur quatre profils FR/EN le départ, les étapes, le refus et les contrôles de lecture. Elle vérifie la caméra restaurée, le pas d’édition unique, la réouverture depuis le serveur et l’invalidation après une révision sur ordinateur.
