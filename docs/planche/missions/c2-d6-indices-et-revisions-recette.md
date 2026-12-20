# C2 D6 · recette des indices et révisions

On travaille dans la fenêtre **Feuilles** de la Planche. Le cartouche ne publie rien. **Émettre cet indice** confirme explicitement l'émission de la version synchronisée ; le PDF est produit côté serveur (pas de PDF client accepté). Une édition porte l'indice et le SHA‑256 de ses octets. Prévoir un compte propriétaire, un membre actif de l'organisation de partage et un non-membre, sur une base de recette.

1. Créer une feuille avec deux vues. Préparer A dans le cartouche et recharger : aucune édition ne doit exister. Ouvrir la confirmation puis annuler : même résultat.
2. Émettre A vers une organisation choisie. Noter le lien privé, le QR et le SHA. L'édition se rouvre sur un autre appareil du propriétaire. En cas de réponse perdue, rejouer la même demande sur deux appareils : même reçu, un seul PDF. Un indice A déjà émis ne peut être réécrit.
3. Modifier une géométrie et déplacer une seule vue. Préparer puis émettre B avec le même périmètre. A donne les mêmes octets ; B comporte les zones modifiées entourées et indicées B. Refaire avec le seul indice modifié : aucun nuage pour le cartouche seul.
4. Recharger et comparer A → B. Contrôler modification, ajout et retrait de vue, déplacement signalé aux deux emplacements. Deux tailles papier différentes sont explicitement incomparables. La comparaison est par vue (ou groupe des annotations de feuille), pas une correspondance d'objets BIM élément par élément.
5. Dans un aperçu des états, vérifier qu'un élément à démolir apparaît dans Existant et À démolir, mais pas Construit. Une création apparaît dans Construit seulement ; les objets non renseignés restent neutres dans les deux états.
6. Scanner le QR de la feuille : B en vigueur. Le lien de A reste figé sur A. Sans session, aucun titre ni PDF n'est visible. Un non-membre connecté reçoit un refus ; un membre actif voit l'édition et peut poser un visa unique, sans modifier le PDF.
7. Suspendre le membre puis ouvrir à nouveau le lien, le QR et le PDF direct : aucune donnée. Révoquer A depuis le compte propriétaire : A est indisponible, B demeure en vigueur. Rouvrir une ancienne Planche à indice textuel : aucune émission rétroactive.

L'édition figée est limitée à 5 MiB et le format doit être relu par le lecteur PDF natif. Le QR dépend de la base web publique configurée (`APP_PUBLIC_URL` ou `WEB_ORIGIN`) ; le lien et les lectures restent privés. Le serveur ne déduit jamais une organisation d'une adresse de messagerie. Documentation de recette, pas attestation de passage en CI ou en navigateur.
