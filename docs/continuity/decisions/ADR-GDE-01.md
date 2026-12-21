## ADR complémentaire · GDE-L01 · Définition de diagramme et réouverture GDE-10

**Visé au nom du coordinateur le 20 décembre 2026** ([visa et précisions](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7894157620)). Décisions D1 et D2 adoptées dans la consigne du 20 décembre 2026. Le présent texte en précise les conséquences. Emplacement documentaire proposé à l’intégration, `docs/continuity/decisions/ADR-GDE-01.md` sous réserve de disponibilité du nom.

### Contexte

GeoData détient les zones, compositions, versions et droits. Studio et Parcours doivent pouvoir présenter les mêmes références sur des supports différents. Le contrat de calcul pilote sélectionne les couches visibles au moment de sa résolution. Le plan de zone décrit une vue. Aucun de ces documents ne suffit à rouvrir une définition éditable en garantissant l’identité des sources.

### D1 · Propriété et dépendances

Placer `geospatial-diagram/1` dans `packages/geodata-model/src/contrats-diagramme.ts`, à côté de CE-01. Le modèle pur lit et compare des valeurs. Il ne lit ni réseau ni base, ne charge aucun moteur et ne dépend d’aucun projet. L’hôte établit la portée et les droits courants. Une définition déclarée valide structurellement n’est jamais une autorisation.

La définition porte la demande versionnée CE-01 et des références de résultats. La composition GeoData reste l’autorité sur les couches cartographiques. Les choix de présentation du diagramme s’y superposent sans l’écrire. Un plan de zone peut être produit comme vue, sans substitution de format. La voie A rend, la voie B calcule sur demande explicite. Aucun troisième moteur.

L’identité analytique lie sources et versions effectivement utilisées, zone et révision, référentiels, transformation explicite, méthode et paramètres de calcul. La révision de composition est contrôlée à la réouverture indépendamment de cette identité. Une nouvelle présentation des mêmes entrées ne modifie aucune empreinte de calcul. Le masque d’affichage ne découpe pas les données. Une modification du périmètre d’analyse impose de vérifier à nouveau l’éligibilité du résultat. La clé CE-01 reste celle du pilote, sans assimilation à une empreinte de contenu ou à une preuve d’accès.

### D2 · Réouverture et histoire GDE-10

1. Lire le format et sa version exacte. En cas de format inconnu, refuser sans migration implicite ni écrasement. Séparer la version du schéma, la révision de définition et les révisions amont.
2. L’hôte contrôle l’accès avant résolution, puis confronte chaque référence à sa source autorisée actuelle. À identité et révision conformes, ouvrir la définition et seulement les résultats dont la provenance et les empreintes correspondent. Revérifier les droits avant restitution et export.
3. Si la zone, la composition ou une couche a changé de révision ou de version, refuser la réouverture et retourner « indisponible ». Ne charger ni la dernière version par défaut ni un ancien rendu. Si une référence a disparu ou si l’accès est retiré, ne divulguer aucune donnée protégée. Une valeur scientifique absente reste « non évaluée ».
4. Réserver l’actualisation volontaire aux révisions périmées après vérification des droits complets et de la concordance des anciennes entrées. Une composition illisible ou une preuve de source incohérente entraîne un refus sans contenu ni actualisation, avec le motif « preuve incohérente ». Montrer les écarts permis, conserver l’original si l’utilisateur renonce. Sur accord explicite, résoudre les nouvelles références dans un brouillon, écarter les résultats incompatibles et enregistrer avec contrôle de révision. En cas de modification concurrente, signaler le conflit. Une nouvelle publication exige une action distincte. Aucune modification silencieuse d’une étude validée.

### Conséquences et options écartées

La V1 ne promet pas de reconstitution d’une révision amont disparue. Une table générique d’historique et la copie du rendu ajouteraient une seconde source de vérité et ne prouveraient pas les droits actuels. Le remplacement automatique par la dernière couche modifierait l’étude à l’insu de son auteur.

### D3 · Stockage différé

Un lot ultérieur stockera la définition et sa révision dans la table `geodata_diagrammes`. Le rendu n’y est jamais stocké. L’intégration numérote la migration. GDE-L01 ne contient aucune migration.

### Restitution et export

Le serveur seul rend le verdict des droits de restitution et d’export pour la portée, les versions et l’usage courants. Le client et le contrat ne portent que la référence de ce verdict, sans autorité propre. Une référence enregistrée ne dispense jamais d’un nouveau contrôle côté serveur.

**Vérification.** T01 prouve la lecture stricte, l’invariance graphique, les refus sur preuves absentes et les comparaisons de révisions. Les parcours de sauvegarde, de conflit, d’actualisation et d’export seront à prouver dans les lots hôtes. La contre-revue du contrat revient à C et B.
