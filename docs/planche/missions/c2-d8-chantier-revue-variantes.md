# C2 D8 · chantier, revue et variantes
Maquette approuvée dans #692, commentaire 7450266291. La Planche reste l’unique interface de modélisation ; le lot n’ajoute ni moteur, ni route, ni migration.

| Fonction | Usage et preuve attendue |
|---|---|
| Photo / réserve épinglée | Sélectionner une fenêtre native plane et une réserve déjà dans la Planche. Le repère suit la projection papier ; « Ouvrir la réserve » renvoie au panneau natif pour saisir la photo. Seule l’interface autorisée de la feuille affiche la photo sur demande si le repère reste visible, sans copier l’image dans la feuille, le SVG ni dans le PDF. Une source absente se signale et ne peut être rejointe de fait à une nouvelle fenêtre. |
| Procès-verbal | Choisir les réserves visibles, préparer le PV et examiner la prévisualisation (repère, état, dates, description et photo consultable si présente). Émettre par le panneau D6 : une annexe A4 vectorielle est ajoutée au PDF privé. Le PDF ne contient pas les octets photo et indique que la photo est consultable dans la Planche. Un PV entier est refusé si une source sélectionnée n’est plus visible. L’export de travail hors émission ne crée pas de version officielle du PV. |
| Remarque | Choisir un sommet de la fenêtre, saisir la remarque. Son repère V-n est distinct de R-n. L’indice est celui saisi au moment de l’ancrage, pas une prétendue preuve d’émission. Si le sommet ou la vue disparaît, conserver le texte et signaler la source indisponible. |
| Vues comparées | Dans le comparatif natif, ouvrir « Vues et plans côte à côte », choisir deux variantes distinctes et une axonométrie native ou une scène de projection parallèle. La synchronisation réutilise orientation, zoom et cadre commun ; régler séparément en la désactivant. Aucune variante active, scène ou géométrie source n’est modifiée. |
| Plans comparés | Choisir la même fenêtre de feuille dans les deux variantes, même échelle et cadre dans le repère de projection. En indépendance, choisir un autre cadrage ou une autre fenêtre. Vue sans source ou projection non qualifiée (perspective/élévation développée pour cette comparaison) signalée, sans remplacer l’autre côté. Le comparatif visuel ne crée pas de canal d’export privé alternatif. |

## Recettes
- HTTP : apps/web/e2e/planche-chantier-feuille-http.mts, lancé avec node --import tsx sur l’API loopback avec base jetable et API_LOG du transport mail console. Vérifie la persistance, le PDF A/B figé, le contrôle des droits et le refus si la source est retirée.

### Navigateur sur environnement de test
1. Dessiner un rectangle ; préparer au moins une feuille avec une vue orthographique et une réserve visible (une autre hors cadre). Attacher une photo de test dans le panneau Réserves ; lier les deux en D8 et filtrer visibles/ouvertes/levées. Vérifier la miniature sur demande, les liens vers la fiche et la signalisation de la source hors cadre.
2. Créer une remarque sur un sommet. Déplacer la fenêtre, lever la réserve, supprimer ensuite la fenêtre. Le repère suit le cadrage ; notes et liaisons supprimées des vues restent explicites, sans transfert aux futures fenêtres. En lecture seule, pas d'édition possible.
3. Dans une vue valide, préparer le PV, émettre l’indice A, lever une réserve, puis émettre B. Vérifier deux pages, texte des états distincts, PDF A figé et source retirée refusée. D6 commande qui peut télécharger.
4. Comparer base et variante B avec deux géométries distinctes. Manipuler angle/zoom, passer en plans et désactiver la synchronisation. Vérifier cadre et échelle communs en mode synchronisé, une source manquante signalée sans écran parasite. Fermer et vérifier que la variante active n'a pas changé.

Ne pas qualifier de recette visuelle un rendu SSR, un test de projection ou une recette HTTP sans navigateur.
