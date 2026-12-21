# Studio 06 · Analyse économique · Plan d'implémentation

**Version 1 · 20 décembre 2026.** Référence : [concept 06](../Fadi-Concept-Analyse-Economique.md) (§12 lots ECO-L00 à L09, §13 critères ECO-A01 à A22) et plan général, voie D, ligne S02 ([plan](../../analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md)).

## 1. Existant

| Élément | Où | État |
|---|---|---|
| Carte 06 de la Console, adresse `/studio/analyse-economique` | `apps/web/src/modules/studio/console/cartes.ts`, `routes-studio.ts` | Premier report S02 (voie D lot 3, Codex D), branche `claude/project-thread-1sgn9b-s02` |
| Session temporaire VAN / TRI, aucun défaut | `apps/web/src/modules/studio/etudes/scenario-economique.ts`, `economie/AnalyseEconomique.tsx` | Idem, TRI corrigé pour les zéros terminaux |
| Comparateur A/B dans un dossier autorisé (S03) et lien vers Studio 05 (S01) | `apps/web/src/modules/studio/etudes/scenarios/` | Idem |
| Contrat de l'étude économique | `packages/domain-model/src/studio06-etude.ts` | ECO-L00 |
| Étude autonome enregistrée, onglet Cadrer | `apps/api/src/routes/analyse-economique-etudes.ts`, migration 0103, `etudes/economie/CadrerEtude.tsx` | ECO-L01 |
| Sources de l'étude scellées, droits relus, onglet Données | `apps/api/src/lib/studio06-sources.ts`, migration 0104, `etudes/economie/DonneesEtude.tsx` | ECO-L02 |
| Scénarios et estimation initiale enregistrés avec l'étude | `etudes/economie/EstimationEtude.tsx`, `estimation.ts` | ECO-L03 |
| Comparaison de deux scénarios et plages de sensibilité, onglet Comparer | `studio06-comparaison.ts`, `etudes/economie/ComparaisonEtude.tsx`, `comparaison.ts` | ECO-L06 |
| Échéancier des postes, flux par période, VAN / TRI enregistrés | `studio06-flux.ts`, `etudes/economie/FluxEtude.tsx`, `flux.ts` | ECO-L07 |
| Diagnostic territorial (territoires, indicateurs, agrégations) et demande potentielle par scénario | `studio06-diagnostic.ts`, `etudes/economie/DiagnosticEtude.tsx`, `DemandeEtude.tsx`, `diagnostic.ts` | ECO-L05 |

Hors de ce plan : K5, S04 et P01 (voie D lot 4, Codex D) ; Studio 05 L07 à L09 (Codex D).

## 2. Lots

| Lot | Contenu | Dépend de | Preuve de sortie |
|---|---|---|---|
| ECO-L00 | Contrat `studio06.etude-economique/1` : étude, conventions, scénarios, postes et couverture, six états d'une valeur, résultat immuable, clé de calcul | — | Tests purs (`studio06-etude.test.ts`) |
| ECO-L01 | Étude autonome enregistrée et rouverte : tables `studio06_etudes*` (migration 0103), routes API par compte, onglet Cadrer | L00, maquette visée | Sauvegarde, réouverture, révisions immuables, aucun projet fictif |
| ECO-L02 | Sources et qualification : façades G23 (démographie) et G24 (prix affichés) par références autorisées | L01, façades G1-b | Provenance, période, manques et révocation restitués |
| ECO-L03 | Programme et estimation initiale | L01 | Unités, surfaces et ratios sourcés, couverture visible |
| ECO-L04 | Métrés, prix et couverture des postes | L01, contrat K2 (métrés F11) | Aucun double comptage silencieux |
| ECO-L05 | Diagnostic territorial et demande | L02 | Chaîne population, segments, hypothèses, scénarios explicite |
| ECO-L06 | Variantes, comparaisons et sensibilités | L01, S03 | Écarts attribués, différences de conventions visibles |
| ECO-L07 | Flux et calendriers | L01 | Corpus numérique de référence VAN / TRI |
| ECO-L08 | Rapport, publication et transmission à Parcours | L06, contrat K5 | Révision publiée figée, transmission traçable |
| ECO-L09 | Recette transversale | L01 à L08 | Autonomie, concurrence, révocation et reprise |

Un lot à la fois ; toute interface passe par une maquette visée avant le code.

## 3. Critères d'acceptation rattachés

| Critère | Lot | Preuve |
|---|---|---|
| ECO-A01 | L01 | Ouverture sans site ni projet (carte 06 déjà autonome) |
| ECO-A02, A08 | L04 | Import de métré versionné, adoption explicite |
| ECO-A03 | L01 | Enregistrer puis rouvrir |
| ECO-A04 | L00 | Prix absent, nul, non applicable distincts (test) |
| ECO-A05 | L00 | Unités incompatibles bloquées, aucune conversion implicite (test) |
| ECO-A06 | L00 | Chevauchement signalé, total sans double comptage (test) |
| ECO-A07 | L01 | Nouvelle révision, quantité source inchangée |
| ECO-A09 | L00, L06 | Devise différente bloquée (test) ; harmonisation sourcée en L06 |
| ECO-A10 à A12 | L05 | Dénominateurs, compatibilité, hypothèses de demande |
| ECO-A13 | L06 | Représentation sans recalcul |
| ECO-A14, A15 | L00 | Calcul tardif refusé, clé reproductible (test) |
| ECO-A16 | L03, L04 | Origine d'un montant |
| ECO-A17 | L02 | Révocation, cache compris |
| ECO-A18, A19 | L08 | Publication figée, transmission sans recalcul |
| ECO-A20 | L06 | Fourchette et simulation distinguées |
| ECO-A21 | L07 | Calendrier de paiement |
| ECO-A22 | L00 | Couverture partielle rendue (test) |

## 4. Règles du contrat (ECO-L00)

- Aucune devise, date, taxe, convention de montant, prix, taux ou ratio n'est choisi : une convention non déclarée vaut `null` et est listée par `conventionsManquantes`.
- Une valeur est observée (avec source), hypothèse (avec justification et auteur), calculée (avec méthode), manquante, non applicable ou non accessible ; zéro est une valeur.
- Un prix unitaire s'exprime en `<devise>/<unité>` ; l'unité doit être celle de la quantité.
- Un poste est autonome, inclus dans un autre, remplacé par un détail ou exclu : seuls les postes autonomes valorisés entrent au total ; un poste couvert qui porte un montant est signalé.
- Le résultat est gelé ; sa clé canonique couvre conventions, scénario et méthode versionnée ; un résultat d'une révision ou d'entrées antérieures ne s'engage pas.

## Note de passage ECO-L07 (21.12.2026)

Le bloc de session « Scénario local et rentabilité » quitte la page Studio 06 : ses fonctions passent dans les flux
enregistrés de l'étude (pas et horizon de Cadrer, échéancier par poste, taux justifié par scénario, VAN et TRI sur
les soldes). Le composant reste celui des outils d'analyse de projet (S03), déplacé dans
`apps/web/src/modules/studio/etudes/economie/ScenarioEconomique.tsx`. Correspondance fonction par fonction :
[ECO-L07-correspondance-bloc-session.md](ECO-L07-correspondance-bloc-session.md). Recette `studio-s02-s03.mjs` migrée
sur le même cas chiffré (-100 en période 0, 110 en période 1, taux 0 : VAN 10, TRI 10 %). Corpus de référence VAN / TRI
à solution fermée : `apps/web/src/modules/studio/etudes/scenario-economique.test.ts`.

## Note de passage ECO-L05 (21.12.2026)

Plan visé (points 1 à 4) et maquette visée dans ses quatre états (diagnostic, refus, demande, chaîne incomplète). Sans
migration : champ facultatif `diagnostic` du document de l'étude (`DiagnosticTerritorialSchema`). Les valeurs et sources
économiques passent dans `studio06-valeur.ts` (réexportées par `studio06-etude.ts`) pour éviter un import circulaire.
Agrégations (`evaluerAgregation`) : somme d'effectifs sur territoires disjoints (inclusions déclarées), moyenne pondérée
par les dénominateurs, moyenne simple toujours refusée (ECO-A10) ; période ou définition différente refusée sauf
transformation déclarée et justifiée (ECO-A11). Demande potentielle (`evaluerDemande`) : base d'effectif puis étapes
nommées en %, étape sans taux, chaîne non évaluée ; libellé fixe « pas une prévision de ventes » (ECO-A12). API : sources
du diagnostic contrôlées comme celles des postes, auteurs forcés, renvois inconnus en 422 `inconsistent_study`
(`diagnostic:<code>`). Les rubriques Démographie et Demande des onglets Données et Analyser suivent l'état réel du
diagnostic. Un élément cité ailleurs ne se retire pas avant ce qui y renvoie ; une demande suit son scénario.

## Note de passage ECO-L04 (21.12.2026)

ECO-L04a (modèle des métrés repris, `studio06-metres.ts`) livré par une session serveur, appliqué sur la pile. Décision
du maître d'ouvrage (21.12) : le raccordement K2 des métrés de la Planche lui est réservé ; pour avancer, les quantités
se **ressaisissent**. Aucune route `planches/:id/metre`, aucun producteur K2. ECO-L04b : l'API refuse tout poste lié à
un métré, quelle que soit l'origine du modèle (planche ou atelier), en 422 `metre_origin_not_connected` ; le modèle
L04a et le champ `metre` restent prêts, inutilisés par l'interface. ECO-L04c (maquette réduite visée, quatre états) :
ligne d'aide « Quantité ressaisie », colonne « Origine du montant » (ECO-A16), total partiel nommant les postes non
évalués et leur motif, détail de l'origine d'un montant avec la révision du scénario et ce qui a changé depuis la
révision enregistrée (ECO-A07), refus annoncé dans l'onglet et contrôlé avant l'envoi. La résolution du raccordement
K2 est inscrite à la liste de suivi du maître d'ouvrage.

## Note de passage ECO-L09 (21.12.2026)

Plan visé tel quel. Recette transversale `apps/web/e2e/studio06-transversale.mjs` (CI et `E2E_DEFAUT`, FR 1 280 / EN 390) :
autonomie sans projet ni site, poste incomplet, affichage sans recalcul ni écriture, reprise après rechargement (document
réenregistré identique), concurrence de deux onglets (409 sans écrasement), révocation d'une source (indisponible, 422,
retrait), API Studio 06 hors cache du service worker. Matrice des critères :
[ECO-L09-matrice-acceptation.md](ECO-L09-matrice-acceptation.md). ECO-A02 et A08 « Modèle seul » (raccordement K2 réservé
au maître d'ouvrage) ; ECO-A18 et A19 « En attente » jusqu'à L08c et L08d, après quoi la recette reçoit un volet
« publier puis modifier ». Aucun critère déclaré accepté.

## Note de passage ECO-L08c et fin de ECO-L09 (21.12.2026)

ECO-L08c (onglet Publier, transmission, page d'administration des transmissions) livré par la session serveur et intégré
sur la pile : rattachement relu depuis le projet renvoyé par GET /etudes/:id, règle L08b-4 gardée dans les routes
d'administration (rapport masqué sans lecture du projet, quatre yeux, pagination `suite`), LIMIT paramétré, cliquet
design tenu avec des valeurs existantes, onglets resserrés sous 480 px. Relecture serveur : P1-1 traité (recette DB-3
d'une version du Portfolio de production enregistrée avec la référence K5 06 approuvée : 201, rejeu 200, empreinte
altérée 409, lecteur 403, tiers 404, refus après retrait) ; P2-2 traité (le Portfolio explique un refus
`source_indisponible` par l'état relu des familles : famille sans autorité ou validation retirée). La recette
transversale reçoit le volet « publier puis modifier » ; ECO-A18 et ECO-A19 passent en « Vérifié » dans la
[matrice](ECO-L09-matrice-acceptation.md).

Suites hors lot (acceptées par le coordinateur) :
- page d'administration des transmissions sans la pagination `suite` (200 décisions les plus récentes) ;
- autorité Portfolio composite 05 + 06, à faire à l'intégration d'ASP-L14d (relecture L08c, P2-1) ;
- garde par ligne de `situationPublication` dans la liste des publications (relecture L08c, P3) ;
- ECO-A17 côté publications : droits relus par le serveur, à éprouver par une recette ou un DB-3 et à afficher dans le
  détail d'une publication.

## Note de passage ECO-L08d (21.12.2026)

Décision du maître d'ouvrage (21.12) : chaque projet a sa propre étude économique. Maquette visée en quatre états
(autonome, choix, rattachée, refus). Onglet Cadrer : bouton « Rattacher à un projet » qui lit GET /projects seulement à la
demande (ECO-A01 tenu : ouvrir Studio 06 ne lit aucun projet), projets modifiables seuls proposés (propriétaire, éditeur),
avis « ce rattachement ne pourra plus changer », refus 422 `project_not_accessible` affiché dans le bloc sans révision
écrite ; une étude rattachée affiche « Projet code, nom » en lecture et la révision où le rattachement a été enregistré
(recherche dichotomique sur les révisions, le rattachement étant immuable). Écrans Publier et Transmettre : ECO-L08c.
Recette `apps/web/e2e/studio06-rattachement.mjs`.

## Note de passage : suites de la relecture de la PR 881 (21.12.2026)

Maquette visée (sources dans Publier, suite de la liste d'administration), sans nouvelle couleur.
- Administration des transmissions : sous la liste, le nombre de demandes affichées et « Afficher les demandes plus
  anciennes » tant que le serveur renvoie une `suite` ; la page suivante (`avant`, filtre en cours) s'ajoute à la fin, la
  demande ouverte reste ouverte, un échec se réessaie.
- ECO-A17 côté publications : bloc « Sources de la publication » dans le détail (table des sources de Données sans
  Retirer, droits relus à l'ouverture, une alerte par source devenue indisponible) ; DB-3 dans
  `analyse-economique-publications.test.ts` et volet de `studio06-publier.mjs`.
- Liste des publications : garde par ligne de la situation ; une ligne aux clés illisibles est listée sans situation,
  la liste reste lisible (témoin DB-3).
- Relecture P3 : le Portfolio fige le motif d'un refus `source_indisponible` une fois le catalogue relu ; la recette
  transversale ne garde plus `etat.publiees`.
- Relecture de la relivraison (P3) : le détail d'une publication signale aussi une source encore consultable dont le
  calcul ou le stockage est refusé depuis la publication (même règle que la publication) ; le Portfolio annonce un refus
  `source_indisponible` par un texte de repli quand la relecture du catalogue échoue ; `studio06-publier.mjs` éprouve
  l'échec puis le nouvel essai de la suite de la liste d'administration.

## Suite possible hors lot (visa ECO-L05, 21.12.2026)

- Lecture automatique G23 : lire dans GeoData les indicateurs d’une source retenue (territoire, période, définition) pour préremplir le diagnostic territorial de ECO-L05. Hors ECO-L05, qui ne connaît que les valeurs déclarées dans l’étude ; à engager comme lot distinct.
