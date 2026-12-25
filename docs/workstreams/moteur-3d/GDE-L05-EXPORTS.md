# GDE-L05 · Exports SVG multicouche, PDF et DXF sous verdict serveur

La base initiale de L05 était `4b94e4c7`. La reprise R4 part de `b0d49d53`, qui comprend déjà les gabarits L04.

**Portée de l’export.** Les trois formats prennent en charge les révisions libres et, depuis le 25 décembre 2026,
les révisions avec feuille (Situation, Topographie ou Superposition), pour tout le diagramme ou un calque seul.
La feuille exportée est une page A4 : orientation, titre, position de la légende, courbes de niveau cotées et crédits
du terrain sont repris, ainsi que les repères (flèche, texte, statut et valeur prouvée ; un calque seul n’emporte que
les siens). Les repères ne font jamais refuser la feuille : ceux qui ne tiennent pas en légende restent dessinés et leur
nombre est écrit sous le plan, comme celui des repères hors du cadre, qui ne sont pas dessinés. La teinte d’altitude n’est pas vectorielle et le fichier le dit (« Teinte d’altitude non incluse »).
La feuille écrit ses unités, la référence des altitudes (« non déclarée par la source » s’il n’y en a pas) et son échelle
approchée sur A4. La barre d’échelle a une longueur ronde (1, 2 ou 5 suivi de zéros) et s’adapte ; un plan libre garde
la sienne. Un crédit n’est jamais partagé entre deux colonnes. Dans le DXF, chaque courbe est à son altitude (Z).
Les mots de Fadi sont écrits dans une seule langue, celle de la personne qui exporte (`langue`, français par défaut) ;
les noms, crédits et licences des sources ne sont pas traduits. La langue n'est pas rangée : à la remise, l'empreinte
désigne la version française ou anglaise. Le nord est exact sur toute la feuille (projection de Mercator, méridiens
verticaux) ; la barre d'échelle est juste à la latitude centrale de la zone, d'où « approximative ».

Refus motivés, enregistrés sans empreinte de fichier : légende qui ne tient pas sur la feuille (rien n’est coupé),
trop de courbes dans le cadre, droit d’export manquant sur un calque ou sur le terrain. Une preuve de calcul illisible
ou altérée donne un 422 `preuve_alteree` pour tous les formats, et un 409 `relancer` à la remise.

## Ce qui est livré

- **Modèle pur** `packages/geodata-model/src/export-diagramme.ts` : `projectionDiagramme` (même cadrage Mercator que
  `diagrammeZone`), `composerPlanDiagramme` (groupes par calque dans l'ordre de la composition, puis traces de la zone ;
  cartouche : échelle, légende, attributions, mention du fond), encodeurs `svgDiagramme`, `pdfDiagramme`, `dxfDiagramme`
  et `encoderExportDiagramme`. Tous déterministes, sans image matricielle.
- **Migration 0078** `geodata_exports_diagramme` : une ligne par verdict (autorisé ou refusé, motifs, attributions,
  empreinte SHA-256, échéance à 30 jours). Aucun fichier stocké : la remise régénère et compare l'empreinte.
- **API** `apps/api/src/routes/geodata/exports-diagramme.ts`
  - `POST /geodata/api/diagrammes/:id/:revision/exports` `{ format, calque? }` : révision relue par `charger` (même chemin
    que la réouverture) ; révision périmée = 409 `indisponible` avec actualisation volontaire ; calque non visible = 400.
    Par calque visible : calque matriciel refusé, droit `export` exigé (`verifierUsage`). Un seul refus bloque tout
    l'export, avec un motif par calque. Plus de 5 000 objets dans le cadre : refus motivé.
  - `GET /geodata/api/diagrammes/exports/:exportId/fichier` : demandeur seul (404 sinon), 410 après l'échéance ; révision
    relue et fichier régénéré. Révision devenue indisponible (source retirée, zone révisée), verdict différent ou empreinte
    différente = 409 `relancer` (avec les motifs si le verdict recalculé est un refus). Chaque issue est journalisée.
  - Correction d'intégration (21.12.2026) : le 403 `droit_retire` initial est supprimé. Les droits d'une version publiée
    sont figés par `geodata_version_immuable` (seul le retrait est admis) : aucun cas réel ne pouvait l'atteindre.
  - Extractions minimales : `charger`, `Refus`, `Portee` exportés de `diagrammes.ts` ; `categoriesDeCouche` extrait de
    `consultation.ts` (la route `/couches/:id/categories` l'appelle).
- **Interface** : bouton **Exporter** (`file-export`, Alt+N) dans la barre d'actions du diagramme, actif seulement sur une
  révision enregistrée et non modifiée (sinon « Enregistrez le diagramme avant de l'exporter. »). Le panneau
  `ExportDiagramme.tsx` prend la place de la colonne Couches : format (`file-type-svg`, `file-type-pdf`, `file-vector`),
  portée (`stack-front` tout le diagramme, `square-rounded` un calque seul), verdict serveur, téléchargement.
  Un retrait (409), une expiration (410 ou échéance atteinte) ou un reçu introuvable après purge (404)
  retire l’autorisation et désactive le téléchargement. Le bouton « Vérifier à nouveau » (`arrow-back-up`)
  redemande un verdict pour les mêmes choix. Une réponse tardive ne peut pas modifier un autre verdict.
- **Raccourci** : commande `exporter-diagramme` dans la table unique `raccourcis.ts`, Alt+N, active seulement lorsque le
  diagramme est ouvert, hors saisie ; listée dans l'aide « ? ». Y reste en réserve. Aucune porte : GeoData n'a pas de menu
  par familles.
- **Anglais** : l’interface et les messages du serveur sont traduits dans `apps/web/src/lib/i18n/en.json`,
  y compris « Check again » et les motifs de refus propres aux feuilles.

## Décisions

- **Fond cartographique exclu** : les tuiles ne sont pas vectorielles. Le fichier le déclare (« Fond non inclus · Basemap
  not included ») dans le cartouche et les métadonnées ; l'export n'est pas refusé pour autant.
- **Calque matriciel visible** : refus motivé (le masquer crée une nouvelle révision), jamais d'omission silencieuse.
- **Encodeur PDF propre** : le plan prévoyait de réemployer `pdfPage` d'`atelier-model`. Ce n'est pas possible :
  `geodata-model` est un module pur dont `manifest.json` n'autorise que `zod` (ADR-GEODATA-02, contrôle
  `check-module-deps`), et l'encodage doit rester dans le modèle pour que la remise régénère le même fichier côté serveur.
  L'encodeur est minimal (PDF 1.4, RVB, transparences ExtGState, découpe au cadre, Helvetica WinAnsi), déterministe et
  relu par les tests (table xref, longueurs de flux). Accepté par le coordinateur.
- **DXF** : R12 en mètres (échelle locale approximative, `barreMetres / 50` par unité de dessin), un calque DXF par calque
  du diagramme (`CALQUE_<ID>`), plus `ZONE_*`, `CADRE`, `LEGENDE`, `ATTRIBUTION` ; caractères non ASCII en `\U+XXXX`.
- Rien n'est inventé : une valeur thématique absente garde la couleur neutre et l'entrée « Valeur absente » (jamais zéro) ; une catégorie sans rang est « Catégorie non évaluée » ; au-delà de 12 catégories présentes, le reste est compté dans la légende (« Autres catégories : n »).

## Contrôles

- Modèle : `export-diagramme.test.ts` (plan libre et feuilles : SVG relu par un analyseur XML strict, ordre des groupes, calque seul,
  aucune image, PDF xref et flux, DXF par paires, égalité de projection avec `diagrammeZone`, emprise de vue).
- Web : `raccourcis.test.ts` (Alt+N seulement diagramme ouvert, 23 lettres Alt uniques), tests GeoData et i18n.
- **T04** `apps/api/src/routes/geodata-diagrammes-exports.scenarios.ts` (suite DB-3 `geodata-diagrammes-exports.test.ts`, CI) :
  format inconnu, calque non visible, révision d'autrui, SVG autorisé et relu, remise identique, autre compte 404, calque
  seul, PDF, DXF, version publiée avec export refusé (refus motivé à la demande, calque autorisé seul exporté), vrai retrait
  d'une source (409 `relancer` à la remise, 409 indisponible à la demande), zone révisée (409 indisponible).
  R4 vérifie aussi le contenu des groupes SVG après filtrage par nom, code et propriété JSON, puis l’export
  d’une feuille Situation pour les deux portées et les trois formats, avec remise identique. La topographie et ses courbes
  sont vérifiées dans `geodata-gde-gabarits-postgis.scenarios.ts`.
- **T07** `apps/web/e2e/geodata-gde-exports.mjs` (CI, shard `complements`) : hôte Études, serveur simulé qui rend les
  fichiers du vrai module pur ; aide « ? », Alt+N, verdict autorisé, SVG relu par DOMParser, PDF, DXF, calque seul, droit
  retiré à la remise, reçu expiré ou purgé, échéance locale simulée, nouveau verdict sans réutilisation du reçu,
  refus par calque et par feuille, révision périmée, brouillon modifié. Captures FR 1 280 et EN 390 (`OUT`).

Rejouer depuis `apps/web` : `CHROMIUM_PATH=/usr/bin/chromium OUT=/tmp/gde-l05 node e2e/geodata-gde-exports.mjs`.

**Reprise R4 du 21 décembre.** T07 vérifié sur Chromium en français à 1 280 px et en anglais à 390 px.
Les nouvelles assertions de T04 restent à exécuter sur la base attestée en CI. Les doubles SQL du banc local
vérifient les paramètres et les verdicts, sans exécuter les requêtes PostGIS.

## GDE-L05-R3 · correctifs de la relecture (21.12.2026)

Base : `-gde-l05-r2` `33835da9`. Sans migration.

- **P2-1, calcul hors transaction.**
  - Les lectures (`charger` et ses verrous `FOR SHARE`, droits, zone, objets) restent dans une transaction courte (`lire`).
  - `composerPlanDiagramme` et `encoderExportDiagramme` tournent après, verrous relâchés (`composer`).
  - À la demande, l'inscription de l'export est une seconde transaction.
  - Un changement entre lecture et inscription est rattrapé : une version publiée est immuable, et la remise relit,
    recompose et compare l'empreinte (409 `relancer`).
  - Débit limité **par compte**, en plus de la limite par adresse de l'API :
    - 20 demandes par minute sur `POST …/exports`, réglable par `GEODATA_EXPORT_DIAGRAMME_RATE_LIMIT` ;
    - 60 remises par minute sur `GET …/fichier`, réglable par `GEODATA_EXPORT_DIAGRAMME_FICHIER_RATE_LIMIT` ;
    - au-delà, 429 `trop_de_demandes` avec un message (traduit).
    - le compteur est en mémoire, **propre à chaque processus de l'API** : avec plusieurs processus, la limite vaut
      par processus, pas pour l'ensemble.
  - Une révision effacée entre la lecture et l'inscription (clé étrangère, code 23503) répond 409 `indisponible`,
    jamais 500.
- **P2-2, purge.**
  - Chaque demande efface au plus 100 exports expirés (`expire_le < now()`), tous comptes confondus, dans la
    transaction d'inscription. Il n'y a aucune tâche de fond. La purge est **globale** (la base est partagée par tous
    les processus), contrairement au débit.
  - Un export expiré répond 410 tant qu'il n'est pas effacé, puis 404.
  - Sans index sur `expire_le` (pas de migration), la sélection parcourt la table. C'est acceptable à ce volume ; un
    index est à prévoir avec la prochaine migration GeoData.
- **P2-3, noms de calques DXF uniques.** `nomsCalquesDxf` donne à deux calques dont le nom tronqué à 31 caractères
  coïncide (ou qui reprendraient `CADRE`, `LEGENDE`, `ATTRIBUTION`) les suffixes `_2`, `_3`… La base est raccourcie
  pour tenir dans 31 caractères.
- **Nit.** `texteDxf` remplace les sauts de ligne (`\r\n`, `\r`, `\n`, U+2028, U+2029) par une espace : un texte DXF
  tient sur une ligne.
- **Contrôles.**
  - `export-diagramme.test.ts` : 11 tests, dont noms uniques et texte sur une ligne.
  - `exports-diagramme-debit.test.ts` : 429 par compte sur la demande et la remise, l'autre compte n'étant pas touché.
    Aucune base n'est lue.
  - T04 complété : l'export expiré répond 410, il est effacé à la demande suivante, puis répond 404. **Non joué par
    l'auteur** (aucun PostgreSQL sur le poste).

## GDE-L05-R4 du 21 décembre 2026

Sur la base `b0d49d53`, la requête des objets utilise neuf paramètres fixes. Les trois derniers sont la propriété,
l’opérateur et la valeur du filtre. Sans filtre, ils valent tous les trois NULL. Le filtre précède le tri et la limite.
Les deux opérateurs conservent la comparaison sans distinction de casse pour le code, le nom et les propriétés JSON.
La garde BD-2.5 ne relève plus d’interpolation dans `exports-diagramme.ts`. Les trois occurrences de `diagrammes.ts`
sur cette base relèvent de L04-R3. Les deux tests de la garde passent en vérification croisée avec ce fichier de G2.
