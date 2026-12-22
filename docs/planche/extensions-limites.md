# Extensions de la Planche : limites de temps

À lire par qui écrit une extension. Deux limites s'appliquent à chaque appel, une troisième à
l'extension entière. Elles sont fixées dans
`BORNES_EXTENSION` (`packages/sandbox-planche-model/src/protocole-extensions.ts`) et tenues par l'hôte
(`apps/web/src/modules/sandbox/planche/hote-extensions.ts`).

| Appel | Délai de travail | Plafond en temps réel |
| --- | --- | --- |
| Événement (`modele.change`, `selection.change`, minuterie…) | 1 s | 10 s |
| Geste d'un outil | 1 s | 10 s |
| Commande, action d'un panneau | 5 s | 50 s |

## Délai de travail

Il ne compte que le temps de l'extension. Ne comptent pas : le temps que la Planche passe à servir une demande, une
fenêtre ouverte (saisie, fichier), le chargement du module de géométrie, un schéma en cours, ni le temps où la Planche
est occupée à dessiner. Une extension qui a répondu à temps n'est donc pas arrêtée parce que l'appareil est lent.

## Plafond

Il compte le temps réel depuis le début de l'appel, y compris les demandes servies par la Planche. Seules les attentes
qui ne viennent pas de l'extension en sont retirées : fenêtre ouverte, chargement du module de géométrie, schéma en
cours. Le calcul géométrique lui-même compte. Au-delà, la demande suivante arrête l'extension.

## Plafond de l'extension

Tous appels confondus, une extension ne prend pas à la Planche plus de 10 s sur 20 s glissantes. Comptent : les
événements, les minuteries, les actions d'un panneau (la page peut les relancer seule), les messages envoyés hors de tout appel (`planche.afficher` compris) et les demandes servies
pendant qu'une commande attend (fenêtre ouverte, schéma en cours). Le temps que la personne prend pour répondre ne compte
pas, ni le travail d'une commande ou d'un geste d'outil, qui a son propre plafond.

Chaque message compte pour la durée de son service, plus la pause depuis le précédent, dans la limite de 20 ms. Pendant
une échéance de minuterie, la pause compte en entier.

## À l'arrêt

L'espace isolé est fermé et l'opération en cours est abandonnée. L'utilisateur lit laquelle des limites est
dépassée : l'extension n'a pas répondu dans son délai, ou elle occupait encore la Planche au bout du plafond. Elle redémarre à
neuf à l'appel suivant : ses variables sont perdues.

## Conseils

- Attendre la réponse d'une demande avant d'envoyer la suivante ; jamais de rafale.
- Lire le modèle une fois par appel et garder le résultat, au lieu de le relire objet par objet.
- Dans une réaction, mettre à jour le panneau et rien de plus ; un long calcul se lance par une commande.
