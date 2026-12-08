# ASP-L15 — revue de sortie

Le passage J6 reste ouvert. Ce relevé distingue la recette du shell, les preuves sectorielles sur des branches séparées et l’acceptation de l’assemblage final.

| QA | Preuve disponible et écart à couvrir sur le candidat final |
|---|---|
| 01 | L01 vérifie l’ouverture autonome et les sept onglets. L03 teste la réouverture avec des réponses HTTP simulées. |
| 02 | L01 et L15 testent le clavier, le bouclage et le focus après changement d’onglet. La restauration du focus de chaque dialogue reste à vérifier. |
| 03 | L00 inventorie les 7 écrans et 34 planches. L01 couvre 16 familles et L06 dérive 36 capacités. La fidélité visuelle de chaque planche reste ouverte. |
| 04 | Le code du globe gère les pointeurs et le zoom. Le parcours L15 mesure la rotation par glisser. Le pincement réel et les clics parasites demandent une recette tactile dédiée. |
| 05 | L01 vérifie une sélection de catalogue synthétique. Rejouer les pays et villes nommés du jeu approuvé. |
| 06 | L01 contrôle chevauchement et catégorie vide. Rejouer les effectifs 2/10/7 du catalogue gelé. |
| 07 | Le navigateur L01 vérifie le report du territoire vers Cadrer. |
| 08 | L03 conserve le brouillon. Rejouer la sauvegarde pendant le délai de molette et vérifier tous les états du globe après réouverture. |
| 09 | Vérifier sélection de petits pays, identités dupliquées et complément du Honduras sur la géographie d’origine. |
| 10 | L03 ajoute les versions épinglées et protège les archives. Tester les routes avec une base DB-3 attestée. |
| 11 | Les tests L04 couvrent trous, multipolygones, rôles, datum et distinction des surfaces. Vérifier aussi les références en environnement intégré. |
| 12 | L02 teste la lecture /1 et le refus d’une conversion destructrice. |
| 13 | L04 lit le service Sites. Rejouer l’identité partagée avec les transferts du lot L11. |
| 14 | L03 teste les contrats de droit ; L05 et L10 couvrent des refus sur données synthétiques. Tester les droits actuels sur API intégrée après révocation. |
| 15 | Les lots de méthode testent les données manquantes. Rejouer le parcours multi-familles sur le candidat intégré. |
| 16 | L05 confirme 66 m² couverts sur 96 dans PostgreSQL/PostGIS réels, avec doublon et trou. |
| 17 | L07 vérifie le cas astronomique SPA, les ambiguïtés DST et les masques synthétiques. Les obstacles qualifiés restent nécessaires à la durée occultée. |
| 18 | L09 teste la politique E0 à E3, la résolution, le hors-emprise et NoData. Tester également le service avec les droits d’une base attestée. |
| 19 | Vérifier les jobs concurrents et réponses tardives sur une même étude et révision intégrées. |
| 20 | L06 vérifie changement de représentation sans appel Compute avec réponses HTTP de recette. Relier un résultat analytique réel. |
| 21 | Les tests L06 exercent verrou, historique, brouillon et application. Vérifier la reconnexion pour les palettes privées. |
| 22 | L12 teste la sensibilité, les valeurs absentes et le veto avec des résultats d’emprise. Vérifier sauvegarde et reprise des paramètres. |
| 23 | L13 teste ordre, titres, navigation clavier/tactile et mouvement réduit sur le composant réel (HTTP de session simulé). Vérifier la restitution avec un véritable résultat qualifié. |
| 24 | L03 conserve les saisies en cas de conflit dans Chromium. Rejouer deux sessions avec la base attestée. |
| 25 | Tester deux exports du prototype avec leurs octets de référence, dont une version antérieure au globe. |
| 26 | Comparer les données calculées, tables et figures de L14 avec la même version d’étude. |
| 27 | Rejouer publication puis révision sur le service intégré et vérifier l’immuabilité du dossier antérieur. |
| 28 | Retirer un droit de source après publication et réessayer chaque format d’export sur la version intégrée. |
| 29 | Rejouer les reçus des vrais destinataires après intégration L11/L14. |
| 30 | L15 teste l’accès clavier et le focus en mouvement réduit sous Chromium. Vérifier lecteur d’écran, contraste et solutions de repli sur appareils de référence. |
| 31 | L15 mesure entrée, trames et ressources après 20 cycles sur deux largeurs du shell. Refaire en build de livraison, sur les appareils nommés, avec le jeu géographique de référence. |
| 32 | La CI push de la base 8903e129 a échoué. Relire la CI de la tête finale et les parcours des modules voisins. |
| 33 | L15 vérifie le titre Cadrer dans les deux langues. Relire les nouveaux panneaux, erreurs et exports après assemblage. |
| 34 | Le dossier privé P.118 nécessite des données et un contexte autorisés pour cette recette. Aucun dossier privé utilisé. |

## Mesures locales du shell

Chromium 156.0.8078.79 headless sous Linux, Node 24.22.3, Vite local, HTTP de compte et de catalogue simulé, SHA applicatif 0ffd08cf, DPR 1, mouvement réduit, 8 décembre 2026. Le petit format utilise une émulation de viewport sur le même poste.

| Format et langue | Entrée p95 (ms) | Trames p95 (ms) | Nœuds min–max | Écouteurs min–max | Tas JS après GC min–max (Mio) |
|---|---:|---:|---:|---:|---:|
| 1440×1000 fr | 259.3 | 16.8 | 409–413 | 230–236 | 23.13–24.06 |
| 390×844 en | 202.1 | 16.8 | 409–411 | 230–230 | 26.31–27.40 |

Un document conservé après chaque sortie sur les deux formats. Les 40 échantillons sont dans mesures-chromium.json. Aucun débordement horizontal relevé.
