# Cas 4, C3.4e — Recalcul des surfaces par un tiers (F2-010)

Maquette visée le 25.12.2026 : `cas-4/maquettes-25-12/recalcul/`.

- **Planche** : « Contrôler les surfaces », Attestation, section « Recalcul par un tiers ». Elle écrit `surfaces-AAAA-MM-JJ.json`
  (`composerRecalcul`) : noms et contours des locaux, parts, règles avec leur source, totaux et surfaces citées. Les contours
  sont ramenés près de zéro ; ni position, ni adresse, ni compte, ni identifiant du dessin, ni nom de la Planche. Le fichier
  est relu avant d'être remis : la Planche n'écrit jamais un fichier que la page refuserait.
- **Page `/recalcul-surfaces`**, sans compte : elle ne montre que le fichier ouvert. Une fois chargée, elle ne fait aucune requête,
  n'écrit rien dans le navigateur et ne remonte aucune erreur. Même politique de contenu que le reste du site.
- **Lecture stricte** (`lireRecalcul`) : 5 Mo, 50 000 sommets, 4 000 par local, 5 000 lignes, 500 signes par texte ; chaque champ
  attendu, aucun autre. Un refus dit pourquoi et ne montre rien.
- **Calcul** (`recalculer`) : méthode de Gauss, vides déduits, écrite à part de la mesure de la Planche. Contour croisé, vide hors
  du contour ou dans un autre vide : « Non évaluée ». Une part non évaluée rend le total de sa catégorie non évalué.
- **Écarts** : montrés, jamais jugés ; aucune tolérance n'est fournie. Un local n'est nommé que si le recalcul diffère du fichier ;
  un écart avec une surface citée porte sur un total et ne désigne aucun local.
- **CSV** : en-têtes français (D-163), textes protégés contre les formules, nombres négatifs intacts.

Le fichier n'est pas signé, la page l'écrit près de son nom. Elle dit si les valeurs suivent les contours, pas qui l'a écrit.

Contrôles : `planche-c3-recalcul.test.ts`, `planche-c3-surfaces.mjs`, `planche-recalcul-surfaces.mjs` (1 280 et 390 px).
