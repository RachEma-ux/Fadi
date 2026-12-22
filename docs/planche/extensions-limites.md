# Extensions de la Planche : limites de temps

À lire par qui écrit une extension. Deux limites, fixées dans `BORNES_EXTENSION`
(`packages/sandbox-planche-model/src/protocole-extensions.ts`) : le délai de chaque appel, tenu par l'hôte
(`apps/web/src/modules/sandbox/planche/hote-extensions.ts`), et l'occupation de la page, tenue par un seul compteur par
extension (`occupation-extension.ts`).

## Délai de travail d'un appel

| Appel | Délai |
| --- | --- |
| Événement (`modele.change`, `selection.change`, minuterie…), geste d'un outil | 1 s |
| Commande, action d'un panneau | 5 s |

Il ne compte que le temps de l'extension. Ne comptent pas : le temps que la Planche passe à servir une demande, une
fenêtre ouverte (saisie, fichier), le chargement du module de géométrie, un schéma en cours, ni le temps où la Planche
est occupée à dessiner. Une extension qui a répondu à temps n'est donc pas arrêtée parce que l'appareil est lent.

Au-delà, l'extension est arrêtée et l'opération en cours est abandonnée. Elle redémarre à neuf à l'appel suivant : ses
variables sont perdues.

## Occupation de la page

Tous appels confondus, une extension ne prend pas à la page plus de **36 s sur 40 s glissantes**. Le temps est mesuré,
jamais estimé, et un même instant ne compte qu'une fois. Comptent :

- la lecture de ses messages, y compris hors de tout appel, et ceux de la page de son panneau ;
- le service de ses demandes, calcul géométrique compris ;
- ce que la page fait à la suite : tâches en file, puis les deux images dessinées après le dernier travail.

Le temps que la personne prend pour répondre à une fenêtre ne compte pas : la page ne travaille pas.

Au-delà, l'extension est **bloquée** : espace isolé fermé, opération abandonnée, appels en file annulés, page du panneau
retirée, outil rendu. Aucun événement, aucune minuterie, aucun panneau ni aucune commande ne la fait repartir. Seul le
bouton « Relancer l'extension », dans l'avis ou à la place du panneau, remet le compteur à zéro.

Un calcul fait d'un seul bloc (une union de très nombreux points) ne peut pas être interrompu : il est compté à sa fin.

### D'où vient le plafond

Mesures du 22 décembre 2026, Chromium sans carte graphique (donc plus lent qu'un appareil courant), 30 s de gestes
sans pause. Part de la page prise par l'extension :

| Usage normal | Processeur | Part |
| --- | --- | --- |
| Outil d'extension en mouvement, dessin de 27 escaliers | normal | 79 % |
| Même geste | ralenti 4 fois, 6 fois | 45 %, 47 % |
| Extension Escaliers, un escalier choisi toutes les 1,2 s, 27 escaliers | ralenti 4 fois, 6 fois | 70 %, 47 % |

Une extension qui ne s'arrête jamais prend de 90 à 100 % de la page. Le plafond, 90 %, passe entre les deux. En dessous, la page
reste utilisable et l'extension n'est pas arrêtée.

### Ce que le plafond n'arrête pas

- Une extension qui occupe 80 à 85 % du temps n'est jamais arrêtée : gels de 0,4 s au plus, mesurés sur 80 s.
- La page d'un panneau qui tourne en boucle ne gèle pas la Planche, grâce au processus séparé que Chromium donne à la
  page isolée. Ce n'est pas garanti dans un autre navigateur, et ce temps n'est pas compté.

## Ajouter une porte

Tout ce qui se fait dans la page pour une extension passe par `occuper`. `hote-extensions.test.ts` le vérifie : chaque
demande du protocole y est jouée et son travail comparé au compteur ; une option nouvelle de l'hôte fait échouer les
types tant qu'elle n'y est pas ajoutée.

## Conseils

- Attendre la réponse d'une demande avant d'envoyer la suivante ; jamais de rafale.
- Lire le modèle une fois par appel et garder le résultat, au lieu de le relire objet par objet.
- Dans une réaction, mettre à jour le panneau et rien de plus ; un long calcul se lance par une commande.
