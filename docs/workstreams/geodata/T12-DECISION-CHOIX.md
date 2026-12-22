# T12 · jeu de contexte : choix adoptés provisoirement

Les choix ci-dessous ont été **adoptés provisoirement par le coordinateur le 22.12.2026**, sous délégation de Roch.
Ils reprennent les recommandations du plan T12 (`analyses/t12-voirie/`). **Roch peut les changer** : le code renvoie à
cette note, et seuls les choix qu'il lit y figurent comme constantes (`packages/geodata-model/src/jeu-contexte.ts`).

| # | Choix | Retenu | Dans le code |
| --- | --- | --- | --- |
| 1 | Nom de l'objet | « jeu de contexte » | libellés d'interface (T12-3) |
| 2 | Limites du serveur | 0,02° de côté, 5 000 objets par couche, gardées jusqu'à une mesure en préprod | `LIMITES_LECTURE_EMPRISE`, source unique, lue par la route `objets-emprise` |
| 3 | Couche au-delà de son plafond | refusée, jamais tronquée ; gestes : réduire le côté, filtrer par classe, relever le plafond sous la limite | `etatCoucheJeu`, `couchesImportables` |
| 4 | Qui crée les gabarits | l'administrateur GeoData seul | capacité serveur (T12-2) |
| 5 | Gabarit obligatoire | non : un jeu libre est permis | `GABARIT_OBLIGATOIRE` |
| 6 | Forme du bornage | carré centré sur l'emplacement du site ou sur la vue | `bornageCarre` |
| 7 | Portée d'un jeu | l'espace personnel du compte | tables et routes (T12-2) |
| 8 | Planche C3 | lira aussi un jeu, sans perdre son côté libre | lot T12-6 |
| 9 | Migration | une seule migration pour les trois tables (0127, attribuée par le coordinateur) | T12-2 |
| 10 | Jeux par espace | 200 au plus ; la liste rendue est bornée de même, la création au-delà est refusée (409) | `JEUX_CONTEXTE_MAX_PAR_ESPACE` (révision 1 de T12-2) |

Règle d'écriture (révision 1 de T12-2, sans choix de Roch) : un `PUT` accepte le corps tel que le `GET` le rend ; les
champs de lecture (`id` s'il est celui de l'adresse, `revision`, `sitePrive`, `modifieLe`) sont ignorés, la révision
attendue reste obligatoire.
