# Murs depuis un DXF vectoriel (22 décembre 2026)

Importer > « Murs depuis un DXF… » lit un DXF texte, liste ses calques sans en cocher aucun et propose des murs à accepter
un à un.

- **Calcul** : `packages/sandbox-planche-model/src/murs-dxf.ts` (lecture, paires de traits, baies, bouts, pose), hors du fil
  principal et annulable. Un mur peut être tracé en tronçons de sens opposés : il est repris depuis son vrai début.
- **Rien n'est deviné** : écart, largeur maximale d'une baie, hauteurs et allège s'ouvrent vides et bloquent. Un mur à plus de
  deux traits demande son épaisseur ; ce qui est montré ensuite est ce qui sera posé.
- **Téléphone** : panneau rangé en bas, mur en cours cadré dans la place libre au-dessus, 44 px au toucher.
- **Recette** : `apps/web/e2e/planche-murs-dxf.mjs`, en français et en anglais, à 1280 et 390 px.

## À vérifier

- Aucun DXF sorti d'un vrai logiciel de dessin n'a été essayé : les plans de la recette et des tests sont écrits à la main.
  À faire avec un fichier réel avant de tenir la lecture pour sûre.
