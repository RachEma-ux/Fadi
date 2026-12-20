# Q11 : identité IFC des murs et baies Studio P.118

Le convertisseur natif et la fixture P.118 sont inchangés. Sur les six niveaux : 220 murs, 84 portes et 126 fenêtres.
Témoins RDC : mur EX118-rdc-W-009, porte EX118-rdc-D-002 et copie du STEP sans sa relation IfcRelVoidsElement.
La preuve utilise les jeux de propriétés Studio et les relations IFC. Aucun Nom ni Tag ne certifie une identité.
Une preuve absente, un hôte contradictoire, un GlobalId dupliqué, un StudioId déjà pris ou une mesure incohérente
laissent la baie non native, sans quantité ni réassociation. L'import tiers conserve ses identifiants ifc-<GlobalId>.

Un fichier Studio réimporté puis réexporté **avec la même clé** conserve ses StudioId et les GlobalId du mur, du vide
et de son remplissage. Deux variantes distinctes gardent les mêmes StudioId issus de la preuve mais dérivent leurs
GlobalId de leurs clés respectives. Aucune règle BCF ou migration n'est modifiée.
Le premier IFC RDC témoin conserve son SHA-256
0d5b52fb41cabdc1a0fbe0f48f51ffdacf7550a0f980f27ec262de2cba96d9b0.

Les comparaisons sont faites sur deux cycles, objet par objet. Pour les longueurs, 10 nanomètres couvrent les
arrondis STEP au nanomètre et leur propagation dans les placements et projections dans le repère local de P.118.
Pour les surfaces et volumes, on borne les écarts par la propagation de cette marge dans chaque produit de longueurs,
y compris les vides déduits d'un mur. Aucun accord d'un total agrégé ne compense un écart individuel.

La recette connectée ouvre une source protégée, exporte son IFC, importe dans une copie dédiée, enregistre, rouvre
et réexporte. Le cas négatif sans relation est d'abord prévisualisé puis annulé avant sa sauvegarde isolée. Recette inscrite au shard
Parcours, par la liste de recettes par défaut ; exécuter avec NODE_OPTIONS=--import=tsx sur un serveur de recette isolé.

### Q11-R — contre-exemples du RDC

Le vide doit être un rectangle simple dans le repère du mur, centré transversalement et traversant ses deux faces.
Le remplissage déclaré doit partager l'hôte et le placement du vide, ses cotes et la forme native sans corps propre.
Une unité explicite est interprétée : seul le mètre SI non préfixé est admis par ce contrat, pas une valeur millimétrée
lue comme des mètres. Un fichier encore marqué Studio ne change pas de régime si le lien du marqueur projet disparaît.
Un conflit d'identité de réexport ou un remplissage partagé laisse chaque produit au plus une fois hors métré.

Les cas déplacé, trop mince, unité millimètre et remplissages altérés du témoin retirent exactement 0,588 m³ de déduction
au mur EX118-rdc-W-009 : la porte non prouvée n'a plus ni surface ni volume. Le STEP positif n'a pas changé.
La recette connectée enregistre le négatif dans une seconde variante jetable ; elle vérifie le motif exact et la tête
persistée avant et après rechargement. Le positif vérifie aussi la révision effective de la réponse de sauvegarde.
