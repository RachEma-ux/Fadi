# F17 — Autorité du temps légal

L'API Sandbox sert, à un compte déjà authentifié, `GET /sandbox/preferences/fuseau-solaire?zone=…&annee=…`. Aucun point géographique, objet de projet ou identifiant utilisateur n'est envoyé par ce service. `fuseau-solaire/1` décrit zone, version tzdata réellement utilisée par Node, intervalle UTC semi-ouvert, décalage initial (minutes) et transitions en UTC. La demande contient une année 1970–2100 ; le serveur couvre l'année et la suivante avec une marge d'un jour ; les secondes historiques ne sont pas inventées. Les plans annuels ne font pas une requête par relevé. L'ancien préfixe SW couvre le chemin.

La source est l'ICU du processus serveur, contrôlée par `process.versions.tz`, plancher **IANA 2026c** et témoin Casablanca +60 le 19 septembre 2026 puis GMT le 21 septembre et le 21 décembre. Un runtime qui ne qualifie pas son jeu renvoie `non-evalue` avec motif, même si un navigateur serait plus récent. L'interface ne dispose d'aucune table de repli. Deux instants possibles ou aucun lors d'un changement d'heure : le temps légal reste non évalué. Le mode heure solaire existant, en l'absence de fuseau sélectionné, reste distinct.

Le lecteur pur résout le décalage de chaque instant, le Worker reçoit la même table versionnée et l'origine d'un diagramme natif conserve la zone, la version, le décalage et l'instant UTC. Les anciens diagrammes restent relisibles ; leur provenance historique n'est pas recalculée. L'irradiation EPW garde son propre temps standard issu du fichier. Aucun autre module ou moteur n'est couplé.

## Qualification de l'environnement avant mise en ligne

**Ne pas confondre le Node du runner et celui de l'API effectivement lancée.** Avant déploiement, vérifier dans l'image candidate `node -p "process.versions.tz"`, puis jouer la recette d'API/Chromium : autorité qualifiée et mêmes UTC/azimut/hauteur sous deux fuseaux du navigateur, y compris si son Intl est inutilisable. L'attendu légal est conservé. Si l'image actuelle ne passe pas le canari, qualifier et épingler une image avec la bonne ICU avant mise en ligne ; indiquer le changement dans la PR, le message de fusion et la vérification après déploiement E‑19. Ne pas publier en affirmant que l'heure légale fonctionne si la qualification de l'image manque.

Aucun retest du navigateur n'est déduit des seuls tests unitaires. Le test métier de #747 portant directement sur le navigateur ancien demeure la preuve du défaut initial, pas le contrat nouvellement fourni.

## Sonde Casablanca et mise à jour de tzdata

La qualification (`apps/api/src/lib/fuseau-solaire.ts`, fonction `qualifie`) lit trois instants de `Africa/Casablanca` : +60 min le 19.09.2026 à 11 h UTC, 0 le 21.09.2026 à 12 h UTC et 0 le 21.12.2026 à 12 h UTC. **Si une version de tzdata change la règle du Maroc pour ces dates, la sonde échoue et toutes les zones répondent `non-evalue` (motif `source-incoherente`)**, pas seulement Casablanca. Ce choix est volontaire : une ICU dont le témoin diverge n'est pas qualifiée.

Procédure quand une nouvelle tzdata est publiée ou que l'image de l'API change :
1. Dans l'image candidate, relever `node -p "process.versions.tz"` et lire les décalages de Casablanca aux trois instants (`new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Casablanca",timeZoneName:"longOffset"}).format(…)`).
2. Si les valeurs diffèrent, lire l'annonce IANA (fichier `africa`, entrée Morocco) qui motive le changement. Choisir trois instants de la nouvelle règle, publiés par l'IANA, et remplacer les valeurs du canari dans `qualifie`. Relever `MIN_TZ` à la version qui les contient.
3. Mettre à jour en même temps le test de `fuseau-solaire.test.ts` qui simule Casablanca et ce paragraphe. Puis jouer la recette d'API et de Chromium décrite plus haut avant la mise en ligne (E-19).
4. Ne jamais adapter le canari à une image non qualifiée pour rétablir le service : tant que la nouvelle règle n'est pas vérifiée à sa source, l'heure légale reste non évaluée.

La sonde de recherche des transitions avance par pas d'une heure (`SONDE`). Deux transitions espacées de plus d'une heure sont donc relevées toutes les deux, et la table est mise en cache par zone et année.

## Intégration (6.12.2026)

- Image de l'API : `node:22-bookworm-slim` (étiquette flottante) résout aujourd'hui Node 22.23.5, dont `process.versions.tz` vaut `2026e` (≥ 2026c), comme le Node 22.23.5 de la CI et du poste d'intégration. Aucun épinglage n'est donc requis ; une image plus ancienne ferait répondre la route « non évaluée » (`version-perimee`) au lieu d'un temps légal faux. Vérification après déploiement (E-19) : `node -p "process.versions.tz"` dans le conteneur de l'API.
- Changement d'heure dans une période (Heures d'ensoleillement, Europe/Zurich de février à octobre au pas de 15 min) : le premier patch refusait toute la période dès qu'une heure civile tombait dans l'heure sautée ou répétée, ce qui cassait `planche-heures-ensoleillement`. Correction : `instantsSolairesCivils` rend aucun instant pour une heure sautée (elle n'existe pas), deux pour une heure répétée (elle existe deux fois) ; seules une table absente ou une heure hors de la table refusent la période (`refus: "fuseau"`). Une heure ponctuelle (étude solaire, ombres capturées) reste refusée si elle n'est pas unique.

### Changements d'heure signalés (condition du coordinateur, 7.12.2026)

Une heure civile sautée (passage à l'heure d'été) ou répétée (retour à l'heure d'hiver) n'est jamais retirée en silence.
Chaque calcul la signale avec son motif dans le panneau Ombres (`data-planche-f17-changements-heure`) :
- diagramme solaire 3D : heure sautée, points exclus ; heure répétée, les deux instants sur la course (ordre du temps
  universel), le premier sur la ligne d'heure ; heure des Ombres non unique, soleil du moment non placé et motif dit
  (`data-planche-f17-fuseau="sautee|repetee"`) ;
- course solaire depuis un point : heure sautée exclue, heure répétée tracée une fois (premier instant), signalée ;
- heures d'ensoleillement (période) : pas de calcul sautés exclus, répétés comptés deux fois, signalés par jour ;
- ombre capturée, étude solaire et série d'images : refus motivé (« heure absente » ou « instant non unique ») avec la
  date et l'heure.
Témoins : `fuseau-solaire-periode.test.ts` (modèle) et `planche-etude-solaire.mjs` (25 octobre et 29 mars à 2:30).

### Fuseaux ambigus et pôles (22.12.2026, oublis O47 et O48)

- Un fuseau est un lieu (« Région/Ville ») ou « UTC » : `estFuseauLieu` (`packages/core-geometry/src/soleil.ts`), seule règle
  pour le serveur (motif `zone-ambigue`), la Planche et le Studio 05. Une abréviation (CST, IST) désigne plusieurs heures ; un
  décalage signé, « Etc/GMT+5 » compris, ignore les changements d'heure. Un ancien dessin qui en porte un garde sa valeur
  écrite : l'heure est « non évaluée » avec ce motif, jamais convertie.
- À un pôle, `positionSoleil` rend `azimut: null` (« non évalué ») et la hauteur ; ni ombre, ni course, ni diagramme, ni
  étude, ni irradiation. Sous les tropiques, le soleil au zénith exact rend aussi `null`.
- Studio 05 : durée d'exposition et visibilité non évaluées à un pôle.
- Essais : `soleil-pole.test.ts`, `fuseau-solaire.test.ts`, `analyse-sites/soleil.test.ts` ; recettes
  `planche-heure-legale.mjs` (FR et EN, 1 280 et 390 px) et `studio05-soleil.mjs`.

### Lecture manquée (22.12.2026, relecture de F17)

`useFuseauSolaire` distingue la lecture en cours, la lecture manquée (réseau, refus, 20 s sans réponse) et la table lue. Une
lecture manquée est dite hors des sections pliées (« Heure légale non lue ») avec « Réessayer », et refaite au retour du réseau et à
l'ouverture du panneau Ombres. Un fuseau ambigu n'est pas demandé au serveur. Témoin : `planche-heure-legale.mjs` (coupure, puis
les trois reprises).
