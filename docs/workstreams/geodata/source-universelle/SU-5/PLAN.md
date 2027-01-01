# SU-5 — Plan d'implémentation et choix structurants

## 1. Modèle pur (`packages/geodata-model/src/registre/plan-acquisition.ts`)

| Élément | Contenu |
| --- | --- |
| Machine d'états | `ETATS_PLAN` (brouillon, refuse, autorise, en-cours, termine, echoue, annule), `transitionPlan(etat, action, admissible)` ; évaluer / autoriser / lancer / reprendre **réévaluent** la porte : une condition qui ne tient plus mène à « refusé » ; terminé et annulé sont terminaux |
| Demande | `lireDemandePlan` strict : tout champ inconnu refusé ; `url`, `adresse`, `geometrie`, `emprise`, `bbox`… refusés en clair ; la cible est `{ type: terrain \| fiche-qualifiee, fiche: <nom> }` (nom de fiche du dépôt, jamais un chemin ni une adresse) |
| Porte | `evaluerPlan` = porte de SU-1 (`evaluerAcquisition`) avec **usage commercial toujours exigé**, stockage commun, aucune divulgation ; + fiche approuvée trouvée, fiche inchangée depuis l'activation (`version`), adaptateur disponible (`adaptateur`), durée de cache ≤ 30 jours ; tous les motifs rendus |
| Adaptateurs | `modalitesAdaptateur` : terrain téléchargement / fenêtre → permanent ; terrain distant → hybride ou distant ; fiche qualifiée livrée → permanent ; fiche qualifiée à adresse et dépôt manuel → aucune |
| Stockage sélectif | `stockagePour` : permanent → `versions-publiees` ; hybride → `cache-borne` ; distant → `aucune-copie` |
| Activation | `lireSaisieActivation` (cible, preuve de couverture, preuve de qualité ou null, motif ; **droits jamais saisis**) ; `motifsActivation` (fiche approuvée trouvée, `commercial` et `consultation` autorisés **par la fiche**) ; `conditionsActivees` (registre seul = inactif ; activation = conditions vérifiées) |
| Cache hybride | `planEvictionHybride` : blocs expirés d'abord (âge depuis l'écriture ≥ durée de vie), puis LRU jusqu'à la cible ; protégés jamais |
| Capacités | `preparer-acquisition` (gestionnaire de données : créer, lancer, reprendre) ; `autoriser-acquisition` (responsable de publication : activer, révoquer, autoriser) ; l'administrateur n'a ni l'une ni l'autre |

## 2. Base (migration `0027_geodata_acquisitions.sql`, expand pur)

- `geodata_acquisitions_activations` : source, fiche approuvée, `version_ref` (`<type>:<fiche>@<sha256 de la fiche>`),
  empreinte de la fiche, droits relus (CHECK `commercial = autorise`), preuves, motif, décideur ; révocation sans effacement ;
  une seule activation courante par source (index unique partiel). Le registre documentaire n'est **pas** modifié
  (`autorisation_exploitation` reste false, CHECK de SU-1).
- `geodata_acquisitions_plans` : aucune colonne d'adresse ; CHECK sur modalité, portée, usage, état, budget ≥ 0, durée de
  cache réservée à l'hybride, refus ⇒ motifs, autorisé / en cours / terminé ⇒ date d'autorisation, privé ⇔ espace.
- `geodata_acquisitions_executions` : tentative n (unique par plan), une seule active par plan (index unique partiel),
  bail, mesures (octets, requêtes, empreinte), ressource produite, erreur.
- `geodata_acquisitions_provenance` (ajout seul) : qui, quand, quoi, fiche, adresse (CHECK : `https://` et fiche présente),
  empreinte, détails.
- Numérotation : 0025 (SU-3) et 0026 (SU-4) sont réservées à d'autres lots non encore fusionnés ; renuméroter si
  nécessaire avant fusion (aucune migration n'est encore appliquée nulle part).

## 3. Serveur

- `apps/api/src/lib/geodata/acquisitions/fiches.ts` : fiches approuvées (liste fermée du dépôt, à côté du bundle) ;
  adresse **construite depuis la fiche relue** ; référence de version = empreinte de la fiche.
- `.../acquisitions/plans.ts` : conditions réelles (registre + activation courante), activation / révocation, création,
  actions sous verrou de ligne, provenance, journal (`acquisition.*`). Requêtes écrites en entier (BD-2.5).
- `.../acquisitions/execution.ts` : travailleur (`FOR UPDATE SKIP LOCKED` + bail ; bail expiré = reprise) ; porte
  réévaluée avant toute exécution ; garde de sortie (`gardePorteePrivee`, point d'accroche de la garde de SU-3) ;
  adaptateurs `adaptateurTerrain` (réutilise `acquerir`, `importerTerrain`, `importerTerrainDistant`) et
  `adaptateurFicheQualifiee` (délègue à `geodata-reference --fiche <nom> --preparateur <courriel>`).
- Réutilisations modifiées a minima : `terrain/acquisition.ts` (`acquerir(…, { maxOctets })` : flux coupé au-delà du
  budget, rien n'est déposé) ; `terrain/import.ts` (`dejaImporteDepuisFiche` exporté pour la reprise) ;
  `terrain/distant.ts` (option `ttlMs` : un bloc expiré n'est plus servi, il est relu à l'origine et évincé d'abord) ;
  `db/geodata-terrain.ts` (`--acquisitions [--continu-acquisitions s]`, `GEODATA_TERRAIN_DISTANT_TTL_S`).
- Routes `apps/api/src/routes/geodata/acquisitions.ts` (montées dans `/geodata/api`) : voir l'en-tête du fichier. Aucune
  route n'exécute ni ne sort vers un fournisseur.

## 4. Sortie réseau (TER-09)

Le travailleur tourne dans `geodata-terrain --acquisitions`, c'est-à-dire dans le service autorisé à sortir
(`terrain-import`) ; jamais dans l'API ni dans le travailleur terrain sans réseau. Un test vérifie que la route et
`plans.ts` n'importent pas le travailleur et n'appellent pas `fetch`. Le déploiement (service, cadence) n'est pas modifié
dans ce lot.

## 5. Choix structurants (décisions du lot, délégation GeoData)

1. **Activation séparée du registre** : le registre reste documentaire (CHECK SU-1) ; l'activation vit dans sa table, liée
   à une fiche approuvée dont les droits sont relus. Aucune activation n'est possible sans fiche (preuve documentaire seule
   refusée).
2. **Rôles** : le gestionnaire de données prépare et lance ; le responsable de publication active et autorise. Le contrôle
   « quatre yeux » (auteur ≠ autorisant) n'est pas imposé (comptes uniques de déploiement) : à décider si souhaité.
3. **Durée de cache** : bornée à 30 jours par plan ; le service distant applique une durée unique
   (`GEODATA_TERRAIN_DISTANT_TTL_S`) ; un plan hybride n'est exécuté que si elle est fixée et ≤ celle du plan.
4. **Accès distant sans copie** : aucun adaptateur dans le premier lot. Depuis le 25 décembre 2026 (GWS-517), une fiche
   distante l'admet ; à l'exécution, le travailleur demande au service en marche s'il lit cette fiche sans copie
   (`GEODATA_TERRAIN_DISTANT_SANS_COPIE`, rendu par `/sante`). Un service injoignable ou réglé autrement : plan refusé.
5. **Fiche qualifiée à adresse** : refusée (la chaîne d'import télécharge sans borne d'octets : budget non tenable) ; seule
   la fiche à fichiers livrés est exécutée.
6. **Portée privée** : refusée par la porte (portée + confidentialité) et par la garde de sortie ; un plan ne porte aucune
   géométrie.

## 6. Limites déclarées

- Fenêtre COG : les requêtes de plage de `geotiff` ne sont pas comptées (`requetes: null`) ; seul le budget d'octets de
  l'extrait est tenu. Hybride : l'en-tête est lu par le budget du service distant (octets et requêtes non mesurés par le plan).
- Annulation pendant l'exécution : le résultat (version importée ou préparée) reste dans sa chaîne de revue ; l'exécution
  est consignée « annulée ».
- La publication reste le geste existant (revue terrain TER-04, publication GeoData) : « terminé » signifie version
  importée ou préparée.
- Interface : aucune recette e2e ajoutée (`geodata.mjs` non étendue) ; PostGIS absent du poste.
