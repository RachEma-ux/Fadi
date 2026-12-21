# LOD-6 · Noyau d’ascenseur · Atelier

[Plan et maquette d’origine](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7486358770) · [visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7873224673) · [backlog](LOD-6-backlog.md).

## Périmètre autonome

Une occurrence native d’Atelier conserve le lien explicite vers une gaine D-142 existante, des murs existants et des trémies déjà présentes dans les dalles des niveaux strictement traversés. L’identifiant de dalle et l’empreinte exacte d’un contour qualifié distinguent la trémie ; le rang n’est jamais enregistré. Une correspondance absente, ambiguë ou située hors de la gaine passe à « non évalué ». Un ancien document ne reçoit aucun noyau à la relecture. Retirer le noyau ne retire ni mur, ni gaine, ni dalle. La copie (`transformer.copier`, avec ou sans niveau cible) emporte le noyau seulement si sa gaine, tous ses murs et toutes les dalles de ses trémies sont copiés avec lui : chaque lien est remappé vers sa copie, et chaque trémie vers le trou de même rang de la dalle copiée, si son contour désignait un seul trou de la dalle source. Le noyau source doit être évalué, chaque noyau sélectionné donne une copie au plus, et une copie qui n’est plus évaluée sur l’état final (après un changement de niveau, un réseau sur les niveaux ou une duplication de niveau) est retirée. Sinon le noyau n’est pas copié, et aucune copie ne pointe vers la source. Le presse-papiers et la duplication de niveau n’emportent toujours pas le noyau : au collage, la gaine perd son niveau haut, donc le noyau ne pourrait pas être attesté.

Le rapport HTML peut décrire ces liens ; les quantités des objets restent celles du modèle. L’équipement, ses dimensions et sa conformité restent non évalués. La trémie éventuelle de la dalle d’arrivée est hors de ce périmètre (le niveau haut n’est pas traversé au sens D-142).

## Accès natif

[Arbitrage du coordinateur](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7873897057) : **Outils → Créer → Ouvrir le noyau d’ascenseur** dans l’Atelier, y compris dans les outils étendus du canevas. L’entrée, désactivée en lecture seule, ouvre le même formulaire que l’action de l’inspecteur et ne crée rien sans confirmation. Aucun raccourci, aucune passerelle avec le Sandbox.

## Échange IFC

Un assemblage IFC contextualise les produits existants sans modifier leur rattachement spatial. Une ouverture qualifiée est reliée une seule fois à sa dalle ; déjà évidé dans l’hôte, le trou est représenté en `Reference` sans soustraction supplémentaire. L’export réemploie une réservation native équivalente quand le lien est attesté. Il ne crée pas de géométrie de cabine, de machine ou d’enveloppe fictive. Un cas non attesté reste explicite dans le rapport d’échange.

## Limites de preuve

Le témoin local est fictif et ne constitue ni une recette P.118, ni une validation réglementaire, ni une validation BCF. Les scénarios soumis au visa après LOD-2 et LOD-5 figurent dans le backlog.
