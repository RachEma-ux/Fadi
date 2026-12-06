# F10.C2.1 — Fiche cotée d’objet et catalogue

Dans la Planche, **Feuilles → Fiche cotée** ; raccourci **Ctrl+Maj+Espace, Maj+S, I**. Sélectionner un objet natif à la racine ou cocher jusqu’à 24 composants visibles dans le catalogue. Une référence d’occurrence répétée ne crée pas deux pages. Les pages suivent l’ordre de sélection proposé dans l’aperçu.

1. Choisir un vrai plan de coupe et une échelle normalisée, puis **Vérifier l’aperçu**. L’aperçu ne modifie pas le document.
2. Valider la face, le dessus, la coupe et l’isométrique. Face/dessus/coupe à une échelle commune, cotés hors-tout dans les axes des vues ; isométrique sans cote. Les cotes du modèle ne sont pas copiées ni modifiées. Un plan qui ne coupe pas de volume fermé, un contour ouvert ou un repère cisaillé est refusé. Une coupe jugée hors plage est refusée sans écrire de fiche.
3. Le cartouche garde les champs du projet. En plus : repère déclaré de l’occurrence, désignation de la source et dimensions mesurées dans ses axes physiques. Information absente : « Non renseigné ». L’objet voisin, la caméra et le modèle d’origine ne changent pas.
4. **Préparer les feuilles** crée une feuille A3 paysage par occurrence, en un seul pas. Si une vue déborde, une échelle normalisée commune plus petite peut être proposée : aucune mise à l’échelle ou découpe silencieuse. Sans validation du lot entier, aucune feuille n’est créée.
5. **PDF groupé** reprend le PDF de Feuilles, une page par occurrence, dans le même ordre. Une vue devenue vide, périmée ou hors cadre bloque ce jeu ; les autres feuilles ne sont pas exportées par cette commande. Les feuilles sont sauvegardées dans le modèle natif et gardent la référence à leur objet ; une édition figée D6 déjà émise n’est pas réécrite.

Le catalogue distingue les occurrences posées d’une même définition, car leurs échelles et dimensions physiques peuvent être différentes. L’objet référence son plan et sa propre occurrence ; il n’emporte pas de copie de la géométrie.

Recette : `BASE_URL=http://localhost:3001 node apps/web/e2e/planche-fiches-objets.mjs` sur une base de test. La fixture synthétique ne contient aucune donnée de projet. Vérifier la commande clavier, le blocage sans plan, l’aperçu sans écriture, les cotes d’un objet tourné (1 200 × 450 × 750 mm), l’omission du voisin, deux pages A3 dans le catalogue et l’annulation atomique avec relecture du brouillon. Les tests du modèle contrôlent également la coupe ouverte, les références perdues et la proposition d’échelle.
