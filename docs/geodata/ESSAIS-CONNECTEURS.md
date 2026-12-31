# Essais des connecteurs et mesure du croisement

## Essayer une source du registre

```sh
node scripts/geodata/essayer-connecteur.mjs <identifiant du registre> <adresse https>
```

Une seule lecture, bornée à 1 Kio, sans redirection. Le résultat est daté : « joignable », « refuse » ou « injoignable ». Derrière un
proxy, ajouter `NODE_USE_ENV_PROXY=1`. Un essai dit seulement que l'adresse répond ce jour-là. Il n'évalue ni la licence, ni la couverture,
ni la qualité, et ne modifie pas le registre, où chaque source reste « non testée » et sans autorisation d'exploitation.

| Source | Adresse | Essai (heure suisse) | Résultat |
| --- | --- | --- | --- |
| GL-COPDEM, Copernicus DEM | `https://copernicus-dem-30m.s3.amazonaws.com/tileList.txt` | 25.12.2026, 20 h 48 | Joignable : HTTP 206, `text/plain`, liste modifiée le 9 mai 2022 |

Les 108 autres sources n'ont pas été essayées à cette date (voir ci-dessous).

## Essayer tout le registre (GWS-510)

```sh
node scripts/geodata/essayer-registre.mjs --sortie docs/geodata/sources/registre/essais/essais-connecteurs-AAAA-MM-JJ.json
```

Même lecture bornée, pour chaque source, sur l'adresse d'accès écrite par le registre, sinon sur sa page documentaire. Au plus trois
redirections https sans paramètre sont suivies et notées. Quatre essais à la fois. Le rapport (`geodata.essais-connecteurs/1`) donne, pour
chaque source, l'adresse, son origine (accès ou documentaire), le chemin des redirections, la date et le résultat : « joignable »,
« refuse », « injoignable » ou « non vérifiée ». Une page documentaire joignable dit que la documentation répond, pas qu'un
connecteur de données existe.

Restent « non vérifiées » sans appel :
- `GL-ERA5`, dont l'adresse porte des paramètres ;
- `PRIVATE-SURVEY`, `PRIVATE-GEOTECH`, `PRIVATE-STUDY` et `DER-COMPUTE`, qui n'ont aucune adresse.

Une redirection non suivie (adresse à paramètres ou en http, plus de trois sauts) laisse la source « non vérifiée » avec son motif :
la source n'a rien refusé. Le rapport n'en écrit que l'hôte et le chemin, jamais les paramètres (un jeton peut y figurer). Aucune
adresse du réseau local n'est lue, au départ comme à chaque saut, nom résolu compris. `--seulement` avec un identifiant absent du
registre s'arrête en erreur.

Derrière un proxy (`HTTPS_PROXY`), une adresse injoignable reste aussi « non vérifiée » : le refus peut venir du proxy.
L'essai est donc à jouer sur un poste au réseau sortant ouvert (runner, serveur). Le registre n'est jamais modifié : chaque source y garde
« non testée » et aucune autorisation d'exploitation. Le résultat d'un essai est versé à part, daté, dans `sources/registre/essais/`.

État au 25.12.2026, 23 h 15 : script et essais livrés. Le passage complet n'a pas été joué depuis la session cloud, dont le réseau sortant
est filtré. Les 104 sources qui ont une adresse attendent ce passage.

## Mesure du croisement (`GET /geodata/api/registre/selection`)

Le 25.12.2026, sur une base PostgreSQL 16 et PostGIS 3.4 locale, avec l'application construite et le registre livré (109 sources, 737 liens).
La colonne « serveur » lit l'en-tête `Server-Timing` ; la colonne « navigateur » compte la requête et la lecture de la réponse dans Chromium,
sur la même machine. Vingt appels de chauffe puis 200 mesurés sans filtre ; dix puis 60 avec filtre, à cause de la limite de requêtes.

| Filtre | Sources rendues | Serveur, médiane et 95 % | Navigateur, médiane et 95 % |
| --- | ---: | ---: | ---: |
| Aucun | 109 | 16,1 et 22,9 ms | 22,0 et 30,1 ms |
| Trois familles | 23 | 16,6 et 23,4 ms | 22,0 et 33,3 ms |
| Nature et famille | 0 | 16,6 et 24,1 ms | 21,4 et 29,4 ms |
| Territoire « Maroc », que le registre écrit « MA » | 0 | 16,6 et 20,6 ms | 21,3 et 27,5 ms |

Le temps ne dépend presque pas du filtre : la lecture en base domine. Ces chiffres ne valent pas pour la préproduction, plus chargée et
atteinte par le réseau.
