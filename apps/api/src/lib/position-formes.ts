/**
 * Ce que le serveur peut envoyer à un compte qui ne voit pas la position du terrain (`position-projet.ts`) : pour chaque
 * fichier de routes, ses routes et les champs de ses réponses. Tout ce qui n'est pas déclaré ici est retiré ou refusé.
 *
 * Une route ou un champ ajouté fait échouer `position-formes.test.ts`, qui dit son nom et l'endroit à compléter :
 *  - une route : `routes` du fichier où elle est écrite, et `DOCUMENTS` si elle envoie autre chose que du JSON ;
 *  - un champ : `champs` du même fichier, ou `RETIRES` s'il peut dire où est le terrain (lieu, adresse, commune, numéro
 *    de parcelle, coordonnées, altitude du site, système de coordonnées). En cas de doute : `RETIRES` ;
 *  - un champ dont les clés sont des identifiants (`Record<string, …>`) : aussi dans `dictionnaires` ;
 *  - un champ de type `unknown` : aussi dans `libres`. Son contenu suit la même règle, avec les champs du même fichier ;
 *  - un champ de texte libre qui peut nommer le lieu : aussi dans `phrases`. Son texte est remplacé, le champ reste.
 */
const mots = (t: string): ReadonlySet<string> => new Set(t.trim().split(/\s+/));

export interface Forme {
  readonly routes: readonly string[];
  readonly champs?: ReadonlySet<string>;
  readonly dictionnaires?: ReadonlySet<string>;
  readonly libres?: ReadonlySet<string>;
  readonly phrases?: ReadonlySet<string>;
  /** Fichier dont les champs sont servis ici aussi (un modèle de l'Atelier dans une version, un script, un journal). */
  readonly avec?: string;
  /** Refusé en entier : ce que ces routes servent ne se sépare pas de la position. */
  readonly refuse?: true;
}

/**
 * Champs qui peuvent dire où est le terrain : jamais servis sans le droit d'export, quelle que soit la réponse. `zoneId` ouvre
 * la zone dans GeoData.
 */
export const RETIRES = mots(`
  address adresse altitude altitudeZero bbox bounds commune contourMontre coordinates declination declinationSource emplacement
  empreinteGeoData empriseCouverte
  fuseau geographic georeference georeferencement lat latitude lieu localisation lon longitude parcelNumber
  parcoursPresentation referenceGeoData sourceFile sourceFilename zoneId zoningGeographic
`);

/**
 * Envois hors JSON. `morceaux` : JSON écrit au fil de l'envoi (`envoyer-json.ts`) ; un compte sans la position le reçoit
 * entier et relu, comme toute réponse JSON ; `compose` : texte composé par le serveur (SVG, HTML, CSV), relu avant l'envoi ; `image` : photo déposée,
 * servie sans ses métadonnées (JPEG, PNG) ou refusée ; `copie` : déjà composé sans position ; `export` : la route exige
 * elle-même le droit d'export ; `partage` : document remis par une diffusion à son destinataire ; `refuse` : format dont la position ne sait pas être retirée.
 */
export type Document = "morceaux" | "compose" | "image" | "copie" | "export" | "partage" | "refuse";
export const DOCUMENTS: Readonly<Record<string, Document>> = {
  "GET /projects/:projectId/archive": "export",
  "GET /projects/:projectId/steps/harmonie/rapport": "export",
  "GET /projects/:projectId/steps/:stepNumber/harmonie/rapport": "export",
  "GET /projects/:projectId/steps/:stepNumber/files/:fileId": "export",
  "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/export": "compose",
  "GET /projects/:projectId/studio/studies/:studyId/publications/:publicationId/files/:format": "compose",
  "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/bcf": "refuse",
  "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId/pieces/:sha256": "image",
  "GET /projects/:projectId/studio/studies/:studyId/sheets/:sheetId/files/:format": "compose",
  "GET /projects/:projectId/studio/studies/:studyId/dossiers/:dossierId/files/:format": "compose",
  "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/illustrations/:illustrationId/image": "image",
  "GET /projects/:projectId/sandbox/chiffrage/bordereaux/:revision/original": "export",
  "GET /projects/:projectId/sandbox/chiffrage/estimatifs/:id/csv": "export",
  "GET /projects/:projectId/atelier/model": "morceaux",
  "GET /projects/:projectId/atelier/planches/:plancheId/export.ifc": "export",
  "GET /projects/:projectId/atelier/journal.csv": "compose",
  "GET /projects/:projectId/atelier/solides-exacts/:objetId/export.step": "export",
  "GET /projects/:projectId/atelier/publications/:publicationId/fichiers/:volumeId": "export",
  "GET /projects/:projectId/design-review/rapport": "export",
  "GET /projects/:projectId/documents/plan/:levelId": "export",
  "GET /projects/:projectId/documents/surfaces": "export",
  "GET /projects/:projectId/documents/programme": "export",
  "GET /projects/:projectId/documents/fiches": "export",
  "GET /projects/:projectId/documents/dossier-exemple": "export",
  "GET /projects/:projectId/documents/atelier/modele.ifc": "export",
  "GET /projects/:projectId/documents/atelier/quantites.html": "export",
  "GET /projects/:projectId/documents/atelier/pid.svg": "export",
  "GET /projects/:projectId/documents/atelier/:dossier/:fichier": "export",
  "GET /projects/:projectId/documents/dessins/:exportId": "export",
  "GET /projects/:projectId/com/pieces/:pieceId": "copie",
  "GET /projects/:projectId/contenus/:id/planche": "copie",
  "GET /projects/:projectId/contenus/:id/presentation": "copie",
  "GET /projects/:projectId/reviews/:packageId/findings/:observationId/attachments/:digest": "image",
  "GET /reviews/:packageId/files/:format": "partage",
  "GET /reviews/:packageId/findings/:observationId/attachments/:digest": "image",
};

/** Champs servis par quatre fichiers de routes ou plus. */
export const COMMUNS = mots(`
  aResoudre accessExpiresAt acteur action actor actorId aire ajoutees anchor angle annotations apres architecture
  archived area at audience auteur auteurId author authorEmail authorId avant axis basculement base bloc body brep
  bulges calqueId camera canExport canWrite categorie center champ champs chemin cible cibleId cibles closed code
  colonnes color composantId composants computedAt conflits content contenu contexte contour contraintes controle
  controleId controles correctionRevisionId cote count createdAt createdBy creeLe crees crs current date de
  decision degreU degreV depth description detail details direction displayMode displayName document documentHash
  documentId documents domaine dx dy dz echeance echelle elements elevation email empreinte empreinteSha256 end
  endAngle entite epaisseur erreur error espacement etat etude exampleId expiresAt extrusion faces facteur famille
  fieldErrors fileName files finish first flange formErrors format fov frame freshness gravite group headRevisionId
  height holes hostId id identifiant importeLe indices inputHash invitation invitations invitedBy issueId journal
  justification kind label layerId le libelle liens lignes link links locked mail maillage mandateId message mime
  mine mode modelRevision modele modifies moteur motif name nativeHash nature niveau niveauId niveaux nom
  nomFichier nombre note numero objectId objectIds objects objet objetId objets observation observationId
  observations offset ok opacite operandes operation ordre organizationId origin origine outils owner params
  parentId participants participationId peut pieces placement plan poids point points portee position positions
  poteauxSource priority profile programme projectCode projectId projectLabel projectName projectRole projection
  projects projet proprietes provenance publicationId purpose queued radius raison rapport reason
  recontroleRevisionId recuLe ref reference references refs relation repere repereSource replayed
  representedOrganizationName requestId resolution responsable responsibility restrictions result resultat
  revision revisionBase revisionId role roles roomCount rotation rungs scenes schema scope scopeId scopeType
  second section segment sens seq sha256 sill since site size solidId solides sommet sommets source sources start
  startAngle status statut statutEpaisseur stepNumber study studyId studyName subdivision support supprimes
  surface symbole symetrie tangence target targetId texte thickness title titre toResolve total transformation
  type unit unite uniteLue uniteRetenue units updatedAt usage userId valeur value variant variantId variantName
  variante vers version versionFormat versionMoteur versions vertex visible visibleLayers volume vue web width x y you
  z
`);

export const FORMES: Readonly<Record<string, Forme>> = {
  "projects.ts": {
    routes: [
      "GET /projects",
      "POST /projects",
      "POST /projects/import",
      "GET /projects/:projectId/archive",
      "POST /projects/:projectId/copies",
      "GET /projects/:projectId",
      "DELETE /projects/:projectId",
    ],
    champs: mots(`
      approachStatus area backContext baseDocuments boundaryCount canApprove canPublish caption closedAt downgraded
      editingLock exampleMode frontContext frontageEdge harmony issues nativeId observationStatus observedAt
      ownerEmail ownerId owningOrganization parcel parcelFootprint parcelId parcelTransmission parcelsInitialized
      perimeter portees positionMasquee programmeState quality restored satelliteObserved siteContext siteObservations
      sourceAttachment sourceExampleId state studio supportExpiresAt trust validation warnings youAreMember
    `),
    libres: mots("sourceAttachment"),
  },
  "history.ts": {
    routes: [
      "GET /projects/history",
      "GET /projects/:projectId/history",
    ],
    champs: mots("authorLabel coverage events limit notice omittedInvalidDates project readAt truncated"),
  },
  "parcours-steps.ts": {
    routes: [
      "GET /projects/:projectId/steps",
      "GET /projects/:projectId/steps/harmonie/rapport",
      "GET /projects/:projectId/steps/:stepNumber",
      "GET /projects/:projectId/steps/:stepNumber/harmonie/rapport",
      "PUT /projects/:projectId/steps/:stepNumber/site",
      "PUT /projects/:projectId/steps/:stepNumber/site/elevation",
      "PATCH /projects/:projectId/steps/:stepNumber",
      "POST /projects/:projectId/steps/:stepNumber/harmonie/generate",
      "POST /projects/:projectId/steps/:stepNumber/harmonie/:proposalId",
      "GET /projects/:projectId/steps/:stepNumber/site/site-projet",
      "POST /projects/:projectId/steps/:stepNumber/site/site-projet",
      "POST /projects/:projectId/steps/:stepNumber/site/site-projet/ouvrir",
      "POST /projects/:projectId/steps/:stepNumber/site/site-projet/revenir",
    ],
    champs: mots(`
      acceptedHash adaptedText alternatives approachStatus backContext baseline benefit choice columns
      conditions confirme cree currentVersion decisionVersion decor deliverable donnee edge edgeAssumed etat
      expectedVersion fields floors form frontContext frontage frontageEdge generatedAt generatedHash geo goal
      gross harmonie harmonieOptions headline history hypothese hypothesis incoming inputs intro key local
      method model modifieLe modifiees notes number observedAt officialArea originLabel originStale originalText
      orphaned ouvertLe ouvertPar parMoi parcel parcelId parcelle parcelleChangee permis phase polys proof
      proposal proposals range raw recommendation recommended retained retainedCount retour revisionAttendue
      roomId rooms siteId slabNet snapshot sourceStatus sourceType spaceCount stage stairs stale
      staleRetainedCount stateLabel targets text topic tradeoff transmitsTo validation vertexCount vertexIds
      voidArea why zones zoning
    `),
    dictionnaires: mots("current fields proposals"),
    libres: mots("points"),
  },
  "step-files.ts": {
    routes: [
      "GET /projects/:projectId/steps/:stepNumber/files",
      "POST /projects/:projectId/steps/:stepNumber/files",
      "GET /projects/:projectId/steps/:stepNumber/files/:fileId",
      "DELETE /projects/:projectId/steps/:stepNumber/files/:fileId",
      "GET /projects/:projectId/files",
    ],
    champs: mots("addedAt file"),
  },
  "portfolio.ts": {
    routes: [
      "GET /projects/:projectId/portfolio",
      "GET /projects/:projectId/portfolio/validations",
      "GET /projects/:projectId/portfolio/versions/:numero",
      "POST /projects/:projectId/portfolio/versions",
    ],
    champs: mots("conclusions diagrammes familles k4 k5 parent peutEnregistrer qualifiee reserve sourceIndisponible surfaceM2 tete zoneEtude zoneNonMontree zoneRevision"),
  },
  "etudes-recues.ts": {
    routes: ["GET /projects/:projectId/etudes-recues/:studyId"],
    champs: mots("auteur dossier dossierTitre etude nom nommee question recueLe recues retireeLe revision revisionPubliee sansAcces suspendue variante"),
  },
  "limite-emprise.ts": {
    routes: ["GET /projects/:projectId/limite-emprise"],
    champs: mots("dateDocument documentNom etudeNom limite precedente publication publieLe reprenable valeurM2"),
  },
  "project-planning.ts": {
    routes: [
      "GET /projects/:projectId/planning",
      "PUT /projects/:projectId/planning/steps/:stepNumber",
      "POST /projects/:projectId/planning/baseline",
      "GET /projects/:projectId/planning/baselines",
      "GET /projects/:projectId/planning/baselines/:version",
    ],
    champs: mots(`
      baseline endDate expectedRevision missing nextAction responsible sourceRevision startDate steps updatedBy
    `),
    dictionnaires: mots("steps"),
  },
  "programme.ts": {
    routes: [
      "GET /projects/:projectId/programme",
      "POST /projects/:projectId/programme/case",
      "POST /projects/:projectId/programme/conflicts/:index/adopt",
      "PATCH /projects/:projectId/programme/case/spaces/:spaceId",
      "GET /projects/:projectId/programme/model-links",
      "POST /projects/:projectId/programme/case/links",
      "DELETE /projects/:projectId/programme/case/links/:spaceId/:roomId",
      "PATCH /projects/:projectId/programme/case/hypotheses/:hypothesisId",
      "POST /projects/:projectId/programme/case/transfer/preview",
      "POST /projects/:projectId/programme/case/transfer",
      "PUT /projects/:projectId/programme",
    ],
    champs: mots(`
      adjacencies adjacency adopted after amount applied baseArea before bucket capacity caseId check circulation
      components conflicts control convivialite created custom decisionHistoryCount decisionReview delta drawnArea
      field flows from fromCase harmonyType hasModel hash history hypotheses index jurisdiction key level levelName
      libraryCaseExists libraryVersion linked maintenance missing modes needName netArea netPercent nonEvalues options
      parois partiel performance principal profileLabel programmeCase proof proposed quantity range ratio readOnly referenceIds
      repartition replaceText required requirements resolvedExample roomId roomLinks rows rules sanitaires scenarioId
      scenarioLabel scenarioNote sourceConvention sourceRoomId space spaceCount spaceId spaceName spaces stage
      statusNote stored subtitle subtype sums supportArea supportAutres supportPercent technique to topic totals
      transfer typeLabel types unitArea updated use users verification
    `),
    dictionnaires: mots("custom roomLinks"),
    libres: mots("spaces"),
  },
  "studio.ts": {
    routes: [
      "GET /projects/:projectId/studio/studies",
      "POST /projects/:projectId/studio/studies",
      "GET /projects/:projectId/studio/studies/:studyId",
      "PATCH /projects/:projectId/studio/studies/:studyId",
      "PATCH /projects/:projectId/studio/studies/:studyId/workflow",
      "POST /projects/:projectId/studio/exemple",
      "POST /projects/:projectId/studio/studies/:studyId/archive",
      "POST /projects/:projectId/studio/studies/:studyId/unarchive",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/archive",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/unarchive",
      "PATCH /projects/:projectId/studio/studies/:studyId/variants/:variantId",
      "GET /projects/:projectId/studio/studies/:studyId/compare",
      "GET /projects/:projectId/studio/studies/:studyId/variants",
      "POST /projects/:projectId/studio/studies/:studyId/variants",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/revisions",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/revisions/:revisionId/changes",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/revisions/:revisionId",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/export",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/export/rapport",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/commands",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/comments",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/comments",
      "PATCH /projects/:projectId/studio/studies/:studyId/variants/:variantId/comments/:commentId",
      "DELETE /projects/:projectId/studio/studies/:studyId/variants/:variantId/comments/:commentId",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/comments/:commentId/observation",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/comments/:commentId/observation/transitions",
      "GET /projects/:projectId/studio/studies/:studyId/steps",
      "PUT /projects/:projectId/studio/studies/:studyId/steps",
      "GET /projects/:projectId/studio/studies/:studyId/site",
      "PUT /projects/:projectId/studio/studies/:studyId/site",
      "DELETE /projects/:projectId/studio/studies/:studyId/site",
      "GET /projects/:projectId/studio/steps/:stepNumber/studies",
    ],
    champs: mots(`
      absents actorEmail actorRole aireContour aireNette ajoute apparences approche assignable assignedToMe
      assigneeEmail assigneeId available axe axisEnd axisStart baieId baseRevisionId bcfRefs blocs calques canManage
      cascade changedKeys cle cles commands comments comptes conditionCloture conflitsRampe contrainte contrat
      conventions conversion converties convertis convertisseur copies cotes cotesFaces created creerTache croisements
      dalles decider decisions declaration deletedAt deplace deplacement derive3d derivedFrom difference dimensions
      distance distanceBord distanceCentre domainesInvalides effects elementsSurCalquesMasques enregistreeLe
      epaisseurDeclaree epaisseurRepresentation epaisseursStructurellesNonEvaluees etape event eventId exact exacts
      exemple facade face factor fenetres fichierSha256 flux from fromRevisionId fromStatut fromVariantId graphismes
      guid haut hauteursDeclarees hauteursNonEvaluees identique identiques identites ids includeVolumes inconnus
      initialVariantId insertion insertions jobId journalDecisions keepSource layers liaison lier masques
      materiauxNonEvalues me modifie modifier murHoteId murs newId niveauDepart nomExporte nomsLocaux nonCouvert
      nonLus nonNatifs nonRepresentes noteId number occurrences par parcelles parentRevisionId phase planSeul planche
      polylignes portes possibles poteaux prefix prochesFosse proposer proposition rampe rampeId recontroles redefinir
      referencesBcf refus refusees refuses renommes reperes resoudre responsableEmail responsableId resume retirees
      reviewPackageId revisionSortie revisions revisionsExaminees rubrique schemaVersion sectionsNonEvaluees sourceId
      sourcesControle steps studies studyArchived subdivisions sujet summary supprime surfaces systemeProjet taches
      textes to toStatut toolId totaux traitementMasques transactionId transformations valideLe validePar variants
      verrouilles vides videsConvertis workflowPhase written xactId classe hauteur local origineClasse origineHauteur
      ouvrage surfaceSource choices etudeAnalyseId etudeId expectedRevision reprisLe reprisPar reprisParNom
      revisionAnalyse
      aireDeclaree aireTraces airesDeclarees airesEnEcart anomalies contacts cotesCourts locaux locauxSource notes repris
      sansTrace sommetsRepetes traces
    `),
    dictionnaires: mots("identites"),
    libres: mots("referenceGeoData"),
  },
  "studio-preferences.ts": {
    routes: [
      "GET /projects/:projectId/studio/preferences/outils",
      "PUT /projects/:projectId/studio/preferences/outils",
      "GET /projects/:projectId/studio/preferences/outils/export",
      "POST /projects/:projectId/studio/preferences/outils/import",
      "GET /projects/:projectId/studio/preferences/catalogue",
    ],
    champs: mots(`
      autorise avec capacite capacites droit droits ecartes ecriture entrees favoris groupes importeDe lecture
      manifeste personnel profil profileId proprietaire raccourci raccourcis retires toolId tools
    `),
    dictionnaires: mots("raccourcis"),
  },
  "studio-publications.ts": {
    routes: [
      "GET /projects/:projectId/studio/publications",
      "GET /projects/:projectId/studio/studies/:studyId/publications",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/publications",
      "GET /projects/:projectId/studio/studies/:studyId/publications/:publicationId",
      "GET /projects/:projectId/studio/studies/:studyId/publications/:publicationId/controle-approbation",
      "GET /projects/:projectId/studio/studies/:studyId/publications/:publicationId/verification",
      "GET /projects/:projectId/studio/studies/:studyId/publications/:publicationId/files/:format",
      "GET /projects/:projectId/studio/delegations",
      "POST /projects/:projectId/studio/delegations",
      "POST /projects/:projectId/studio/delegations/:delegationId/revoquer",
      "POST /projects/:projectId/studio/studies/:studyId/publications/:publicationId/:action",
    ],
    champs: mots(`
      allowed approval approvedSelfControl approvers authority autoControle autorise by canRevoke comment conclusion
      coordinatedVariantIds courante delegate delegateId delegation delegationId delegations delegator diffusion
      diffusionStatus documentsCheck dossier dossierId drift endsAt events execution figee formats fromStatus
      identical manifest manifestBuiltAt manifestDocuments manifestHash meta metre omis packageHash
      packageHashRecomputed packages presentation presentations publicationAction publications rapports recomputed
      regles relatedPublicationId replacedBy replacement revisionCourante revisionCreatedAt revisionFigee
      revisionsAuteur revocation selfControl soumisParLui startsAt state stored toStatus withdrawal workStatus
    `),
  },
  "studio-exigences.ts": {
    routes: [
      "GET /projects/:projectId/studio/studies/:studyId/exigences",
      "GET /projects/:projectId/studio/studies/:studyId/exigences/versions/:version",
      "POST /projects/:projectId/studio/studies/:studyId/exigences",
      "POST /projects/:projectId/studio/studies/:studyId/exigences/acceptations",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/controles",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/controles/:checkId",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/controles",
    ],
    champs: mots(`
      acceptation auteurEmail baseVersion comparaison compte conclusion conclusionNormative courante ecart ecarts
      execution exigenceId exigences grandeur justificationRefusee messageErreur mesure metrique motifExecution
      non-evaluee non-satisfaite non-utilisee nonApplicables normative par parEmail peutAccepter rapprochements
      satisfaite statutMesure suivi tolerance valeurExigee
    `),
  },
  "studio-quantites.ts": {
    routes: [
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/ajustements-quantites",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/resultats-quantitatifs",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/ajustements-quantites",
    ],
    champs: mots(`
      ajustements arrondiPresentation auteurEmail baseSequence decimales deductions derivee displayValue etatCible
      exclusions freshnessStatus grandeur manualAdjustment motifNonEvalue peutAjuster precisionInterne quantityId
      rawValue resultats revisions revue ruleId ruleVersion sequence sourceId sourceObjectIds sourceRevisionSet
      sourceType statuts
    `),
    libres: mots("etatCible"),
  },
  "studio-observations.ts": {
    routes: [
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/rapprochements",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/rapprochements",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/bcf",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/bcf",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId/pieces/:sha256",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId/transitions",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId/liens",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId/taches",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId/taches/:taskId/transitions",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/observations/:observationId/decisions",
    ],
    champs: mots(`
      absents actorEmail actorRole assignable assignedToMe assigneeEmail assigneeId avertissements bcfRefs checkId
      conditionCloture contrat creerTache decider decisions fichierSha256 flux fromStatut guid haut homonymes inconnus
      issue issueIdsAutresContextes journalDecisions liaison lier me noteId objetsInconnus observationStatus possibles
      proposer rapprochements reconnus recontroles referencesBcf responsableEmail responsableId resultats
      revisionsExaminees sourcesControle suivi sujet taches toStatut
    `),
  },
  "studio-dossiers.ts": {
    routes: [
      "GET /projects/:projectId/studio/dossiers",
      "GET /projects/:projectId/studio/studies/:studyId/sheets",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/sheets",
      "PATCH /projects/:projectId/studio/studies/:studyId/sheets/:sheetId",
      "DELETE /projects/:projectId/studio/studies/:studyId/sheets/:sheetId",
      "GET /projects/:projectId/studio/studies/:studyId/sheets/:sheetId/files/:format",
      "GET /projects/:projectId/studio/studies/:studyId/dossiers",
      "POST /projects/:projectId/studio/studies/:studyId/dossiers",
      "GET /projects/:projectId/studio/studies/:studyId/dossiers/:dossierId",
      "PATCH /projects/:projectId/studio/studies/:studyId/dossiers/:dossierId",
      "GET /projects/:projectId/studio/studies/:studyId/dossiers/:dossierId/files/:format",
      "GET /projects/:projectId/studio/studies/:studyId/section-views",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/section-views",
      "GET /projects/:projectId/studio/studies/:studyId/section-views/:viewId",
      "PATCH /projects/:projectId/studio/studies/:studyId/section-views/:viewId",
      "DELETE /projects/:projectId/studio/studies/:studyId/section-views/:viewId",
    ],
    champs: mots(`
      aRevoir ajustements approche assembly bilan borneAjustements brut cadrage calqueMasque calques cartouche
      coherent conversion cotes coupe declaration decoupee deductions deductionsDeclarees deduit definition deleted
      derive3d derived dossiers ecartMax editable elementsSurCalquesMasques empreinteDonnees empreinteSection
      enVigueur evalues exact exactsNonCoupes exclus feuilleId feuilles fidelite grandeur hachure hidden horsCadrage
      horsCalques ids includeFidelity json lignesControlees masques metre motifBrut motifDeduit motifNet net
      nomExporte nonCouvert nonEvalues normal orientation pdf quantities quantitiesAdjustmentSeq renommes reperes
      revisionDate sectionViewIds segments selection sheetCount sheetIds sheets sourceId sourceType styles svg totaux
      trait traitementMasques unites verrouilles visibilite vueSource vues xMax xMin yMax yMin
    `),
    libres: mots("details"),
  },
  "studio-modeles-externes.ts": {
    routes: [
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/modeles-externes",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/modeles-externes/:modelId",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/modeles-externes/:modelId/provenance",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/modeles-externes/:modelId/contenu",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/modeles-externes",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/modeles-externes/:modelId/:action",
    ],
    champs: mots(`
      comparaison concorde contentSha256 declaree discipline facteurLu lue modeleId modeles par parEmail peutDecider
      peutRecevoir recuPar recuParEmail repereCible revisionComparee schemaFichier teteRevisionId uniteDeclaree
    `),
    libres: mots("rapport"),
  },
  "studio-illustrations.ts": {
    routes: [
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/illustrations/fournisseurs",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/illustrations",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/illustrations",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/illustrations/:illustrationId/image",
    ],
    champs: mots(`
      classification classificationsAdmises consentement cout creePar creeParEmail devise disponible empreinteImage
      fournisseur fournisseurs hauteur illustrations image largeur manque montant parametres reseau styles
    `),
    libres: mots("parametres"),
  },
  "studio-agents.ts": {
    routes: [
      "GET /projects/:projectId/studio/agents/jetons",
      "POST /projects/:projectId/studio/agents/jetons",
      "POST /projects/:projectId/studio/agents/jetons/:tokenId/revoquer",
      "GET /projects/:projectId/studio/agents/propositions",
      "POST /projects/:projectId/studio/agents/propositions/:proposalId/confirmer",
      "POST /projects/:projectId/studio/agents/propositions/:proposalId/refuser",
      "GET /projects/:projectId/studio/agents/journal",
      "GET /projects/:projectId/studio/extensions",
      "POST /projects/:projectId/studio/extensions/evaluer",
    ],
    champs: mots(`
      apercu axe axisEnd axisStart baseRevisionId canal cascade chargement cleId commandes confiance contact
      convertisseur copies decideLe declaration dependances distance echec editeur enregistreeLe evaluation evenements
      expireLe extensions face factor ids includeVolumes insertion jeton jetonId jetons joursValidite keepSource
      mecanisme misesAJour modifier motDePasse motifs newId outil permissions planche politique prefix proposition
      propositionId propositions redefinir resoudre revoque revoqueLe signature toolId
      classe hauteur local origineClasse origineHauteur ouvrage surfaceSource vides
    `),
    libres: mots("apercu"),
  },
  "studio-cmd.ts": {
    routes: [
      "GET /projects/:projectId/studio/studies/:studyId/contexte",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/essais",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/essais/:jobId/abandon",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/essais/:jobId/confirmer",
      "GET /projects/:projectId/studio/jobs/:jobId",
      "GET /projects/:projectId/studio/studies/:studyId/variants/:variantId/journal",
      "POST /projects/:projectId/studio/studies/:studyId/migrations",
      "GET /projects/:projectId/studio/studies/:studyId/migrations",
      "GET /projects/:projectId/studio/studies/:studyId/migrations/:migrationId",
      "POST /projects/:projectId/studio/studies/:studyId/migrations/:migrationId/accorder",
      "POST /projects/:projectId/studio/studies/:studyId/migrations/:migrationId/appliquer",
      "POST /projects/:projectId/studio/studies/:studyId/migrations/:migrationId/retour-arriere",
      "GET /projects/:projectId/studio/studies/:studyId/migrations/:migrationId/documents/:revisionId",
      "GET /projects/:projectId/studio/bascule",
      "POST /projects/:projectId/studio/bascule/preparer",
      "POST /projects/:projectId/studio/bascule/basculer",
      "POST /projects/:projectId/studio/bascule/retour-arriere",
    ],
    champs: mots(`
      acces accord allerRetourExact appliqueeLe associations autorite bascule baseRevisionId blocs compares comptes
      conserves contrainte convertisseur cotes cotesFaces derivedFrom dimensions documentsMigres domainesInvalides
      ecarts ecriture effects element enregistreeLe etape evenements eventId exacts finishedAt graphismes historique
      identifiants identites insertions jobId layers lecture migrations migree nonNatifs occurrences par parcelles
      parentRevisionId planche pointRetour retirees retourArriereLe revisionSortie revisions schemaVersion
      sourceRevisionId subdivisions surfaces systemeProjet transactionId valideLe validePar verdict xactId
      classe hauteur local origineClasse origineHauteur ouvrage surfaceSource vides
      aireDeclaree locauxSource notes
    `),
    dictionnaires: mots("identites"),
    libres: mots("document pointRetour result"),
  },
  "studio-fusion.ts": {
    routes: [
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/fusion/apercu",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/fusion",
      "POST /projects/:projectId/studio/studies/:studyId/variants/:variantId/fusion/annulation",
    ],
    champs: mots(`
      aFusionner ancetre ancetreRevisionId apercu appliques blocs changementsCible changementsSource cle cles
      contrainte convertisseur cotesFaces derivedFrom desaccords dimensions domainesInvalides effects empreinteSource
      enregistreeLe etats eventId exacts fusion graphismes identites insertions layers nonNatifs nonResolus
      occurrences parentRevisionId path planche plancheId prendre propriete provisoire resolutions
      resolutionsInconnues retirees revisionAnnulee revisionRendue revisionSortie schemaVersion sourceRevisionId
      sourceVariantId subdivisions supprimeDans surfaces systemeProjet valeurs valide
      classe hauteur local origineClasse origineHauteur ouvrage surfaceSource vides
      aireDeclaree locauxSource notes
    `),
    dictionnaires: mots("identites resolutions"),
    libres: mots("base cible source"),
  },
  "sandbox-assistant.ts": {
    routes: [
      "GET /projects/:projectId/sandbox/assistant",
      "PUT /projects/:projectId/sandbox/assistant",
    ],
    champs: mots("interdit"),
  },
  "sandbox-chiffrage.ts": {
    routes: [
      "GET /projects/:projectId/sandbox/chiffrage/bordereaux",
      "GET /projects/:projectId/sandbox/chiffrage/bordereaux/:revision/original",
      "GET /projects/:projectId/sandbox/chiffrage/bordereaux/:revision",
      "POST /projects/:projectId/sandbox/chiffrage/bordereaux",
    ],
    champs: mots("bordereau bordereaux devise ligne nombreLignes prix prixUnitaire"),
    libres: mots("bordereau"),
  },
  "sandbox-chiffrage-estimatifs.ts": {
    routes: [
      "POST /projects/:projectId/sandbox/chiffrage/estimatifs/lignes",
      "POST /projects/:projectId/sandbox/chiffrage/estimatifs/apercu",
      "POST /projects/:projectId/sandbox/chiffrage/estimatifs",
      "GET /projects/:projectId/sandbox/chiffrage/estimatifs",
      "GET /projects/:projectId/sandbox/chiffrage/estimatifs/:id/csv",
      "POST /projects/:projectId/sandbox/chiffrage/estimatifs/comparaison-sources",
      "POST /projects/:projectId/sandbox/chiffrage/estimatifs/comparer",
      "DELETE /projects/:projectId/sandbox/chiffrage/estimatifs/:id",
    ],
    champs: mots(`
      bordereau calcul classement coefficient devise empreinteApercu empreinteBordereau estimatifs estimation evalues
      genre grandeurs horsBordereau horsQuantite lecteurs limite lot lots montant motifsQuantite partageLe partageOuvert peutRetirer postes prixUnitaire quantite
      refus regleSurface sourcePrix sousTotal
    `),
  },
  "temps-reel.ts": {
    routes: [
      "GET /projects/:projectId/temps-reel/sessions",
      "POST /projects/:projectId/temps-reel/sessions",
      "GET /projects/:projectId/temps-reel/sessions/:sessionId",
      "POST /projects/:projectId/temps-reel/sessions/:sessionId/presentateur",
      "POST /projects/:projectId/temps-reel/sessions/:sessionId/hote",
      "POST /projects/:projectId/temps-reel/sessions/:sessionId/reprendre",
      "POST /projects/:projectId/temps-reel/sessions/:sessionId/revision",
      "POST /projects/:projectId/temps-reel/sessions/:sessionId/clore",
      "POST /projects/:projectId/temps-reel/sessions/:sessionId/annotations",
      "GET /projects/:projectId/temps-reel/annotations",
    ],
    champs: mots(`
      actif actorEmail actorRole affichage annotation assignedToMe assigneeEmail assigneeId bcfRefs commentId
      conditionCloture connectes contrat creerTache decider decisions deletedAt expireLe fichierSha256 flux fromStatut
      guid h haut hote hoteAbsent hoteId inconnus journalDecisions liaison lier noteId pointDeVue possibles
      presentateur presentateurId proposer publicationChangee recontroles referencesBcf rejoue reperes
      responsableEmail responsableId reviewPackageId revisionsExaminees session sessionId sessions sourceRevisionId
      sourcesControle sujet taches toStatut unites w
    `),
    libres: mots("camera"),
  },
  "sessions-dessin.ts": {
    routes: [
      "GET /projects/:projectId/sessions-dessin",
      "POST /projects/:projectId/sessions-dessin",
      "GET /projects/:projectId/sessions-dessin/:id",
      "POST /projects/:projectId/sessions-dessin/:id/participants",
      "PATCH /projects/:projectId/sessions-dessin/:id/participants/:userId",
      "DELETE /projects/:projectId/sessions-dessin/:id/participants/:userId",
      "POST /projects/:projectId/sessions-dessin/:id/clore",
      "POST /projects/:projectId/sessions-dessin/:id/reservations",
      "DELETE /projects/:projectId/sessions-dessin/:id/reservations/:genre/:cible",
      "POST /projects/:projectId/sessions-dessin/:id/operations",
    ],
    refuse: true,
  },
  "atelier-commands.ts": {
    routes: [
      "GET /projects/:projectId/atelier/model",
      "GET /projects/:projectId/atelier/planches/:plancheId/export.ifc",
      "GET /projects/:projectId/atelier/model/niveaux/:niveauId",
      "GET /projects/:projectId/atelier/journal",
      "GET /projects/:projectId/atelier/journal.csv",
      "GET /projects/:projectId/atelier/problemes",
      "POST /projects/:projectId/atelier/commands",
      "POST /projects/:projectId/atelier/commands/essai",
      "POST /projects/:projectId/atelier/nuages",
      "POST /projects/:projectId/atelier/import-ifc",
      "GET /projects/:projectId/atelier/solides-exacts/:objetId/export.step",
      "POST /projects/:projectId/atelier/import-step",
      "POST /projects/:projectId/atelier/commands/annuler",
      "POST /projects/:projectId/atelier/commands/retablir",
    ],
    champs: mots(`
      a aReparer aVerifier aireDeclaree aireOfficielle alignement allege angleDebut angleFin area assemblageId attache
      attendues avertissements axeDe b baseRevision bilan bord bornes boulons cadastral calques caracteristique
      catalogueId centre changements chantier charniere cintre classe classes classesIfc collisions commands
      composition conformant contremarches copies cordon couches couleur coupeZ crinolineDepuis da dalleId db ddl
      debord debut decalage decalageBase decalagePivot declaree declares definitionId definitions degrade depouille
      designation diagnostic diametre diametreNominal diff distance documentsPerimes dormant ea eb ecartsAudit effets
      empreinteBrep empreinteContour emprise entraxe entraxeBarreaux entraxeMontants entraxeTraverses entrees envelope
      epaisseurAile epaisseurCoupe epaisseurPaillasse epaisseurProfil epaisseurVitrage escalierId essence etiquette
      exterieur externe facteurK ferme fin fixe fleche fluide fonctionsTrous forme formeId gaineId gele generation
      genre globalId gorge groupe groupeId groupes hauteur hauteurAFranchir hoteId hypotheses ifc ifcClasse
      inclinaison intermittente inverse inverseOf issues largeur largeurProfil lecture lectureSeule liensIfcNoyaux
      local longueur lots marches masseLineique masseVolumique materiau materiauNom max menuiserie min miroir mode
      moins motifLignes motifs murHoteId murIds nativeId niveauArriveeId niveauDepartId niveauHautId niveauxTouches
      nombrePoints nonReprises notes noyauId noyaux nuance objetGlobalIds ontologies origineLocale ossatureId ouvrant pa panneaux
      parCommande parRangee parametre parcelle pas pb pente percage perimeter peripherique phase
      phaseChantier platine pliage plis plus polygones porteId ports pose poteaux pourId poutres prefabrique prefixe
      problemes procede profil profilVertical profondeur profondeurProfil propositions proprietaireId qualifies
      quincaillerie rang rangees rangs rayon rayonB rayonInterieur recognized referenceId referencePlanSeulement
      referencesAReparer relationGlobalId relations remarques remplissage renflement renflements representation reseau
      reserves reservesPrioritaires resultRevision retenus retombee reviewStale revisionCourante revisionSource rule
      rx ry rz s schemaVersion sectionLisse sectionMontant setback seuil sideLengths sommetsCadastraux sourceCrs
      sourceId sources specificationId state statutConception stries structure suspendu systeme taille tangentes
      tolerance trameId tremies tremiesDeclarees tremiesLiees trous uniformValue validation vantaux verrouille vitrage
      za zb aretes boiteCoupe coupeHorizontale flux liaisonBcf positionCoupe presentation x0 x1 y0 y1
    `),
    dictionnaires: mots("calques definitions groupes niveaux objets problemes proprietes references relations"),
    libres: mots("commands details effets entrees valeur inverse"),
    phrases: mots("notes"),
  },
  "atelier-versions.ts": {
    routes: [
      "GET /projects/:projectId/atelier/versions",
      "POST /projects/:projectId/atelier/versions",
      "GET /projects/:projectId/atelier/versions/:versionId",
      "POST /projects/:projectId/atelier/versions/:versionId/restaurer",
      "GET /projects/:projectId/atelier/comparer",
      "GET /projects/:projectId/atelier/variantes",
      "POST /projects/:projectId/atelier/variantes",
      "GET /projects/:projectId/atelier/variantes/:varianteId/fusion",
      "GET /projects/:projectId/atelier/variantes/:varianteId/mise-a-jour",
      "POST /projects/:projectId/atelier/variantes/:varianteId/mise-a-jour",
      "POST /projects/:projectId/atelier/variantes/:varianteId/fusion",
      "GET /projects/:projectId/atelier/publications",
      "POST /projects/:projectId/atelier/publications",
      "GET /projects/:projectId/atelier/publications/:publicationId",
      "GET /projects/:projectId/atelier/publications/:publicationId/fichiers/:volumeId",
      "POST /projects/:projectId/atelier/publications/:publicationId/restaurer",
      "GET /projects/:projectId/atelier/verrous",
      "POST /projects/:projectId/atelier/verrous",
      "DELETE /projects/:projectId/atelier/verrous/:cle",
      "POST /projects/:projectId/atelier/verrous/:cle/transferer",
      "GET /projects/:projectId/atelier/collisions",
      "GET /projects/:projectId/atelier/objets/:objetId/historique",
      "POST /projects/:projectId/atelier/reprise/apercu",
      "POST /projects/:projectId/atelier/reprise",
      "GET /projects/:projectId/atelier/references-externes",
      "GET /projects/:projectId/atelier/references-externes/:refId/mise-a-jour",
    ],
    champs: mots(`
      a aReparer accessible actuel affectes ajoutes ajouts autres b baseRevision catalogue catalogues cataloguesActuels
      change classe cle cles collisions coupe decalageAltitude definitions dejaFusionnes depuis derniere difference
      differences ecarts empreinteSource entrees epinglee existe forkRevision fusionRevision homonymes identique
      identiques journalId lot lots lotsDepuisBifurcation lotsPropres modifications modifiees moi niveauSourceId
      niveauSourceNom niveauSourcePresent nonEvalues nonRepris origineLocale parClasse projetSourceId publications publie rejeu
      remarques representation reprises revisionSource successeurs supprimees syncRevision traits traitsApres
      traitsAvant tronc variantes verrous versionId vide volumeId
    `),
    dictionnaires: mots("ajouts catalogues cataloguesActuels"),
    libres: mots("modele"),
    avec: "atelier-commands.ts",
  },
  "atelier-automatisation.ts": {
    routes: [
      "GET /projects/:projectId/atelier/scripts",
      "POST /projects/:projectId/atelier/scripts",
      "GET /projects/:projectId/atelier/scripts/:scriptId/versions",
      "POST /projects/:projectId/atelier/scripts/:scriptId/essai",
      "POST /projects/:projectId/atelier/scripts/:scriptId/executer",
      "POST /projects/:projectId/atelier/assistant/propositions",
      "GET /projects/:projectId/atelier/graphes",
      "POST /projects/:projectId/atelier/graphes/:grapheId/proposer",
      "GET /projects/:projectId/atelier/assistant/propositions",
      "POST /projects/:projectId/atelier/assistant/propositions/:propositionId/accepter",
      "POST /projects/:projectId/atelier/assistant/propositions/:propositionId/refuser",
    ],
    champs: mots(`
      a aide commande commandes decidedAt defaut depuisCache documentsARecalculer effets explication expression
      fournisseur generateur graphe hypotheses integres intention iterations max min niveauxTouches noeuds parametres
      pour problemes proposition propositions referencesAReparer regle regles revisionCourante revisionResultat script
      typeParametre variable
    `),
    libres: mots("commandes effets params script"),
    avec: "atelier-commands.ts",
  },
  "parcels.ts": {
    routes: [
      "GET /projects/:projectId/parcels",
      "GET /projects/:projectId/parcels/:parcelId",
      "PUT /projects/:projectId/parcels/:parcelId",
      "DELETE /projects/:projectId/parcels/:parcelId",
      "POST /projects/:projectId/parcels/:parcelId/transmit",
    ],
    champs: mots(`
      boundaryCount data file initialized nativeId next number parcel parcelId perimeter removed signature
      transmission updated_at
    `),
    libres: mots("data transmission"),
  },
  "design-review.ts": {
    routes: [
      "GET /projects/:projectId/design-review",
      "GET /projects/:projectId/design-review/status",
      "GET /projects/:projectId/design-review/apercu",
      "POST /projects/:projectId/design-review/review",
      "GET /projects/:projectId/design-review/rapport",
      "PUT /projects/:projectId/design-review/compass",
      "PUT /projects/:projectId/design-review/observation",
      "PUT /projects/:projectId/design-review/elevation",
    ],
    champs: mots(`
      analysis assumptions audit auditGaps auditToDocument automatic basis capacity centerMethod cibleNonEvaluee circulation columns
      compass confirmed conflicts convivialite counts css delta designTrace doors element entry entryId events example
      exampleRooms facadeReason facing facts field floors footprint furniture generatedAt geo geometryMutation
      gridBearing gross gua history html hypothesis inside insideSetback issues level levelName levelTable levels
      method metrics missing modelSignature mountainBoundary n natal nativeId net observationStatus observedAt
      officialArea parcelArea parois planLevel plans principal priorityIssues profileLabel projectNorth proposed
      quality ratio reading ready review reviewStale reviewedAt roomArea rooms sanitaires satelliteObserved sector
      series setbackArea setbacks signature siteContext sitting slabNet sourceSummary stage stairs stale step summary
      supportAutres svg synthesis technique topic totals trueBearing uncertainty validation values voidArea wallId
      walls windows
    `),
    dictionnaires: mots("rooms base plans"),
    libres: mots("rooms values"),
  },
  "analyses.ts": {
    routes: [
      "GET /projects/:projectId/analyses",
    ],
    champs: mots(`
      a-verifier average building checks circulation conforme convivialite deltaProgramme dimension domain example
      finance financement footprint gross inside insideSetback investissement levels linkedDrawn linkedRooms
      linkedTarget method net non-conforme non-evalue of officialArea parcel parois principal profileLabel quantities
      results roomArea rooms sanitaires sans-objet scenarioLabel scenarios score setbackArea setbacks slabNet solde
      spaces statements step structure sums supportAutres technique totals updated use voidArea
    `),
    dictionnaires: mots("totals"),
    libres: mots("result"),
  },
  "documents.ts": {
    routes: [
      "GET /projects/:projectId/documents",
      "GET /projects/:projectId/documents/plan/:levelId",
      "GET /projects/:projectId/documents/surfaces",
      "GET /projects/:projectId/documents/programme",
      "GET /projects/:projectId/documents/fiches",
      "GET /projects/:projectId/documents/dossier-exemple",
      "GET /projects/:projectId/documents/atelier/modele.ifc",
      "GET /projects/:projectId/documents/atelier/quantites.html",
      "GET /projects/:projectId/documents/atelier/pid.svg",
      "GET /projects/:projectId/documents/atelier/:dossier/:fichier",
      "POST /projects/:projectId/documents/dessins",
      "GET /projects/:projectId/documents/dessins/:exportId",
      "DELETE /projects/:projectId/documents/dessins/:exportId",
    ],
    champs: mots(`
      diffusedAt diffusedBy diffusionStatus dossierId hash href levelId levelName packageHash produced producedAt
      replacedBy revisionShort sheetCount studioDossiers studioDossiersError studioPackages withdrawnAt
    `),
  },
  "demandes.ts": {
    routes: [
      "GET /projects/:projectId/collaboration/demandes",
      "POST /projects/:projectId/collaboration/demandes",
      "GET /projects/:projectId/collaboration/demandes/:demandeId",
      "POST /projects/:projectId/collaboration/demandes/:demandeId/transitions",
    ],
    champs: mots(`
      aAcces accessible clientRequestId cloturer enRetard lien question reattribuer repondre requester responder
      responderId rouvrir sourceMessageId
    `),
    dictionnaires: mots("lien"),
  },
  "collaboration.ts": {
    routes: [
      "GET /projects/:projectId/collaboration",
      "GET /projects/:projectId/collaboration/comments",
      "POST /projects/:projectId/collaboration/comments",
      "PATCH /projects/:projectId/collaboration/comments/:commentId",
      "DELETE /projects/:projectId/collaboration/comments/:commentId",
    ],
    champs: mots(`
      access accessExpired atelierRevision authorLabel available comments journalEntries lastModelWrite lock members
      offline ownerEmail project sharing sync
    `),
  },
  "com.ts": {
    routes: [
      "GET /projects/:projectId/com/conversations",
      "POST /projects/:projectId/com/conversations",
      "GET /projects/:projectId/com/conversations/:conversationId",
      "POST /projects/:projectId/com/conversations/:conversationId/lu",
      "PATCH /projects/:projectId/com/conversations/:conversationId/audience",
      "POST /projects/:projectId/com/conversations/:conversationId/participants",
      "DELETE /projects/:projectId/com/conversations/:conversationId/participants/:userId",
      "PUT /projects/:projectId/com/conversations/:conversationId/animateur",
      "POST /projects/:projectId/com/conversations/:conversationId/messages",
      "PATCH /projects/:projectId/com/messages/:messageId",
      "DELETE /projects/:projectId/com/messages/:messageId",
      "GET /projects/:projectId/com/messages/:messageId/versions",
      "POST /projects/:projectId/com/messages/:messageId/accuse",
      "POST /projects/:projectId/com/conversations/:conversationId/pieces",
      "GET /projects/:projectId/com/pieces/:pieceId",
      "GET /projects/:projectId/com/plan",
      "POST /projects/:projectId/com/conversations/:conversationId/partages/apercu",
      "POST /projects/:projectId/com/conversations/:conversationId/partages",
      "POST /projects/:projectId/com/messages/:messageId/actions/apercu",
      "POST /projects/:projectId/com/messages/:messageId/actions",
      "GET /projects/:projectId/com/responsabilites",
      "GET /projects/:projectId/com/activite",
      "GET /projects/:projectId/com/revues",
      "GET /com/boite",
    ],
    champs: mots(`
      aAcces aTraiter accessible accuses accusesAttendus ackRequired acknowledgedAt addedAt anterieurs approuveLe
      approuvePar audienceLabel auteurs capturedAt captureeLe context conversation conversationId conversations
      conversationsAnimees deEmail demandeId demandesARepondre demandesOuvertes depuis destinataires
      destinatairesListe diffuseLe diffusePar ecrire editedAt enAttente enRetard epingle gerer historyFrom items
      lastMessageAt lien lu majLe membres mentions mentionsSansAcces messageId messages moi nonLus objetIds openedAt
      ouverts partage photos precisionM preparePar question remise removedAt replacedAt replyToId retire steward svg
      targetType tete urgent versEmail withdrawn
    `),
    dictionnaires: mots("lien"),
  },
  "members.ts": {
    routes: [
      "GET /projects/:projectId/members",
      "DELETE /projects/:projectId/members/invitations/:invitationId",
      "POST /projects/:projectId/members/preview",
      "POST /projects/:projectId/members",
      "POST /projects/:projectId/members/mandates/:mandateId/preview",
      "POST /projects/:projectId/members/mandates/:mandateId",
      "PATCH /projects/:projectId/members/:userId",
      "DELETE /projects/:projectId/members/:userId",
      "POST /projects/:projectId/members/:userId/propriete",
    ],
    champs: mots(`
      aReattribuer access accessExpired accountExists awaiting baseRole blocking canApprove canPublish
      invitationExpiresAt members narrowScopes organization organizationJobTitle organizationName organizationRole par
      pendingInvitation preview problems representative resent reviewPackage selfSignup voientPosition warnings
    `),
    libres: mots("details"),
  },
  "projet-contenus.ts": {
    routes: [
      "GET /projects/:projectId/contenus",
      "GET /projects/:projectId/contenus/candidats",
      "POST /projects/:projectId/contenus",
      "DELETE /projects/:projectId/contenus/:id",
      "GET /projects/:projectId/contenus/partage",
      "PUT /projects/:projectId/contenus/partage/:compte",
      "DELETE /projects/:projectId/contenus/partage/:compte",
      "GET /projects/:projectId/contenus/:id/apercu",
      "PUT /projects/:projectId/contenus/:id/montre",
      "GET /projects/:projectId/contenus/:id/etat",
      "GET /projects/:projectId/contenus/:id/planche",
      "GET /projects/:projectId/contenus/:id/carte",
      "GET /projects/:projectId/contenus/:id/jeu",
      "GET /projects/:projectId/contenus/:id/collection",
      "GET /projects/:projectId/contenus/:id/presentation",
    ],
    champs: mots(`
      accordeLe ailleurs autres candidats carte cartes collection compte contenus coteM couches detacheLe empechement facesRetirees filtre fragment genre jeu km membres mien
      montre nombre partages personnes plafond planche present presentation privees prives projet propriete refus situees sonsRetires tous valeurs
    `),
  },
  "participants.ts": {
    routes: [
      "GET /projects/:projectId/participants",
      "GET /projects/:projectId/participants/team",
      "GET /projects/:projectId/participants/search",
      "POST /projects/:projectId/participants/contacts",
      "PATCH /projects/:projectId/participants/:participationId",
      "POST /projects/:projectId/participants/:participationId/roles",
      "DELETE /projects/:projectId/participants/:participationId/roles/:roleId",
      "GET /projects/:projectId/participants/:participationId/impact",
      "POST /projects/:projectId/participants/:participationId/status",
      "POST /projects/:projectId/participants/:participationId/return",
      "POST /projects/:projectId/participants/:participationId/erase",
      "PUT /projects/:projectId/participants/closure",
    ],
    champs: mots(`
      access accessRestored accessWithdrawn account accountExists businessRole canApprove canErase canManage
      canPublish change closedAt editingLockReleased emailMatch endReason endedRepresentatives endsOn erased
      hasAccount invitable invitationsCancelled isOwner isParty isYou jobTitle openObservations openTasks organization
      organizations ownerGrantsAccess ownerPerson participationStatus parties pendingInvitations people person project
      projectSide representatives representedOrganization responsibilities responsible rolesKeptAsHistory startsOn
      team workEmail workPhone youAreMember
    `),
  },
  "reviews.ts": {
    routes: [
      "GET /projects/:projectId/reviews",
      "POST /projects/:projectId/reviews",
      "GET /projects/:projectId/reviews/:packageId",
      "PATCH /projects/:projectId/reviews/:packageId",
      "DELETE /projects/:projectId/reviews/:packageId",
      "POST /projects/:projectId/reviews/:packageId/assignments/preview",
      "POST /projects/:projectId/reviews/:packageId/assignments",
      "POST /projects/:projectId/reviews/:packageId/assignments/:assignmentId/revoke",
      "POST /projects/:projectId/reviews/:packageId/assignments/:assignmentId/resend",
      "POST /projects/:projectId/reviews/:packageId/share",
      "POST /projects/:projectId/reviews/:packageId/versions",
      "POST /projects/:projectId/reviews/:packageId/close",
      "POST /projects/:projectId/reviews/:packageId/notes",
      "POST /projects/:projectId/reviews/:packageId/findings/:observationId/replies",
      "GET /projects/:projectId/reviews/:packageId/findings/:observationId/attachments/:digest",
      "GET /reviews",
      "GET /reviews/:packageId",
      "GET /reviews/:packageId/controle-approbation",
      "GET /reviews/:packageId/files/:format",
      "GET /reviews/:packageId/report",
      "POST /reviews/:packageId/findings",
      "POST /reviews/:packageId/findings/:observationId/replies",
      "POST /reviews/:packageId/findings/:observationId/recheck",
      "GET /reviews/:packageId/findings/:observationId/attachments/:digest",
      "POST /reviews/:packageId/response",
      "POST /reviews/:packageId/approve",
      "POST /reviews/:packageId/refuse",
    ],
    champs: mots(`
      accepted actions approved approvedAt approvedSelfControl approvers assignmentId assignmentStatuses assignments
      attach attachments autoControle autorise awaiting blockedDecision canSeeContacts canSend carriedFrom closeReason
      closedAt comment conclusion constats coordinator correctionsOwner decisionBlock diffusionStatus dossier download
      dueOn execution expectedResponse export findings followUp generatedAt internalNotes invitationExpiresAt
      lineageId location manifest manifestHash matchesPackage me meta metre notPermitted omis openFindings
      organizationMembership overdue package packageId packageVersion packages permissions permitted personId
      presentation preview projectAccess publication publicationWorkStatus questions rapports recipient recipients
      regles replacedAt replacedBy replies respondedAt responseNote responses responsibilities reviews
      revisionCreatedAt revisionsAuteur revoked satisfaisante selfControl sharedAt sharedBy soumisParLui supersedes
      view workStatus
    `),
  },
  "lock.ts": {
    routes: [
      "GET /projects/:projectId/lock",
      "PUT /projects/:projectId/lock",
      "DELETE /projects/:projectId/lock",
    ],
    champs: mots("lock yours"),
  },
  "support-grants.ts": {
    routes: [
      "GET /projects/:projectId/support-grants",
      "POST /projects/:projectId/support-grants",
      "DELETE /projects/:projectId/support-grants/:grantId",
    ],
    champs: mots(`
      active adminEmail adminId adminName admins grant grantedAt grants lastAccessAt maxHours revokedAt
    `),
  },
  "project-journal.ts": {
    routes: [
      "GET /projects/:projectId/journal",
    ],
    champs: mots("entries families family ip nextCursor subjects"),
    dictionnaires: mots("details projects subjects"),
  },
  "auth.ts": {
    routes: [
      "POST /auth/register",
      "POST /auth/login",
      "POST /auth/login/mfa",
      "POST /auth/logout",
      "GET /auth/me",
      "PATCH /auth/me",
      "POST /auth/me/password",
      "GET /auth/me/sessions",
      "GET /auth/me/history",
      "GET /auth/me/deletion-effects",
      "DELETE /auth/me/sessions/:sessionId",
      "DELETE /auth/me/sessions",
      "POST /auth/me/mfa/setup",
      "POST /auth/me/mfa/enable",
      "POST /auth/me/mfa/disable",
      "POST /auth/me/mfa/recovery-codes",
      "GET /auth/me/mfa",
      "POST /auth/verify-email/request",
      "POST /auth/verify-email/confirm",
      "POST /auth/forgot-password",
      "POST /auth/reset-password",
      "POST /auth/invitations/lookup",
      "POST /auth/invitations/accept",
      "POST /auth/invitations/decline",
      "POST /auth/activate",
      "GET /auth/me/export",
      "DELETE /auth/me",
      "POST /auth/cancel-deletion",
    ],
    champs: mots(`
      absoluteExpiresAt accepted accountExists adminEnabled atelierRevision auditLog cancelled changed comments
      declined deletedAt deletionAt emailVerified emailVerifiedAt enabled entries expiree exportedAt family geodataLastAdmin ip lastLoginAt
      lastSeenAt locale memberships metadata mfaEnabled mfaRequired mfaVerified nextCursor notificationPreferences
      openObservations openTasks organizationJobTitle organizationName organizationRole otpauthUri passwordChangedAt
      payloadHash pendingWork platformRole projectsOwned qrSvg recoveryCodes recoveryCodesRemaining refusal required
      reset reviewPackage reviewPackageId revoked revokedAt revokedSessions secret selfSignup sessions signedInAs
      studioComments subjects targetType user userAgent verified
    `),
    dictionnaires: mots("details projects subjects"),
    libres: mots("metadata notificationPreferences"),
  },
  "admin/addons.ts": {
    routes: [
      "DELETE /admin/addons/paquets/:id",
      "GET /admin/addons",
      "GET /admin/addons/paquets",
      "GET /admin/addons/paquets/:id",
      "PATCH /admin/addons/:id",
      "PATCH /admin/addons/paquets/:id",
      "POST /admin/addons/paquets",
    ],
    champs: mots(`
      activeParDefaut activeParDefautLivre addon addons commande commandes en fiche fr importedAt importedBy
      outil panneau panneaux paquet paquets permissions protocole reglee remplace servie updatedBy
    `),
    libres: mots("paquet"),
  },
  "admin/bibliotheque-matieres.ts": {
    routes: [
      "GET /admin/addons/bibliotheque-matieres/fichiers",
      "POST /admin/addons/bibliotheque-matieres",
    ],
    champs: mots(`
      couleur decalage deja fichier fichiers hauteur hauteurPx imageCreux imageMetal imageRelief imageRugosite largeur
      largeurPx licence ligne lueLe matieres metal nouvelles refus rugosite sensRelief taille texture
    `),
  },
  "admin/bibliotheque.ts": {
    routes: [
      "GET /admin/addons/bibliotheque/fichiers",
      "GET /admin/addons/bibliotheque/fichiers/:id",
      "POST /admin/addons/bibliotheque",
      "POST /admin/addons/bibliotheque/bois/:genre",
    ],
    champs: mots(`
      aAjouter ajoutes allege appareil chant deja dimensions fichier fichierId fichiers format-panneau genre
      hauteur largeur largeur-caisson lecture ligne longueur matiere-panneau nouveaux options parametres
      profil-facade profondeur quincaillerie refus taille vantaux
    `),
  },
  "admin/classifications.ts": {
    routes: [
      "GET /admin/addons/classifications",
      "GET /admin/addons/classifications/:id",
      "POST /admin/addons/classifications",
    ],
    champs: mots("codes edition fichier ligne refus table tables taille"),
  },
  "admin/exigences.ts": {
    routes: [
      "GET /admin/addons/exigences",
      "GET /admin/addons/exigences/:id",
      "POST /admin/addons/exigences",
    ],
    champs: mots("classe classes edition ensemble ensembles exigences fichier ligne refus taille"),
  },
  "admin/fournisseurs-carte.ts": {
    routes: [
      "DELETE /admin/fournisseurs-carte/:id",
      "DELETE /admin/fournisseurs-carte/:id/secrets/:nature",
      "GET /admin/fournisseurs-carte",
      "POST /admin/fournisseurs-carte",
      "POST /admin/fournisseurs-carte/:id/essai",
      "PUT /admin/fournisseurs-carte/:id",
      "PUT /admin/fournisseurs-carte/:id/secrets/:nature",
    ],
    champs: mots(`
      actif attribution cleRequise conditions erreurs exportAutorise fournisseur fournisseurs modifieLe
      natureCle origineConfirmee poseLe present relaisAutorise revisionCourante secrets styles utilisable
      zoomMax
    `),
  },
  "admin/index.ts": {
    routes: [
      "DELETE /admin/invitations/:invitationId",
      "DELETE /admin/users/:userId",
      "GET /admin/invitations",
      "GET /admin/trash",
      "GET /admin/users",
      "GET /admin/users/:userId",
      "PATCH /admin/users/:userId/role",
      "PATCH /admin/users/:userId/self-control",
      "POST /admin/users/:userId/anonymize",
      "POST /admin/users/:userId/reactivate",
      "POST /admin/users/:userId/restore",
      "POST /admin/users/:userId/revoke-sessions",
      "POST /admin/users/:userId/suspend",
      "POST /admin/users/invitations",
    ],
    champs: mots(`
      actorEmail anonymisationAt anonymized audit deletionAt deletionRequestedAt emailVerified geodataLastAdmin graceDays ip
      items lastLoginAt lastSeenAt metadata mfaEnabled organizationJobTitle organizationName organizationRole
      page pageSize platformRole projectsCount requestedBy resent reviewPackage revoked revokedAt
      selfControlAllowed selfSignup sessions sharedProjects supportGrants targetType user userAgent users
    `),
    libres: mots("metadata"),
  },
  "admin/journal.ts": {
    routes: [
      "GET /admin/audit",
    ],
    champs: mots("available entries export families family ip nextCursor subjects"),
    dictionnaires: mots("details projects subjects"),
  },
  "admin/nuanciers.ts": {
    routes: [
      "GET /admin/addons/nuanciers/fichiers",
      "POST /admin/addons/nuanciers",
    ],
    champs: mots("couleur deja fichier fichiers ligne nouvelles nuancier nuanciers refus taille teintes"),
  },
  "admin/surveillance.ts": {
    routes: [
      "GET /admin/surveillance",
    ],
    champs: mots(`
      alertes arrayBuffers chargements courriels dernierEchec dernierSucces derniere derniereDureeMs
      derniereErreur dureeDernierChargementMs dureeMaxMs dureeTotaleMs echecs echecsChargement echecsConsecutifs
      echecsFenetre enAttente enCalcul erreurs executions external fenetre fenetreMs heapUsed instant jobs
      memoire memoireApresChargement memoireAvantChargement mesure nonEvalue noyau noyaux parOperation periodeMs
      plusAncienMs regle regles resultats rss seuil totalFenetre workers
    `),
    dictionnaires: mots("parOperation"),
  },
  "notifications.ts": {
    routes: [
      "GET /notifications",
      "POST /notifications/seen",
    ],
    champs: mots("com conversationId demandeId items mandate masquees packageId review seenAt studio text unread"),
  },
  "notification-invitations.ts": {
    routes: [
      "GET /notifications/invitations",
      "POST /notifications/invitations/:id/accept",
      "POST /notifications/invitations/:id/decline",
    ],
    champs: mots("accepted baseRole declined emailVerified openObservations openTasks pendingWork replay"),
  },
  "organizations.ts": {
    routes: [
      "GET /organizations",
      "POST /organizations",
      "POST /organizations/mandates/:mandateId/accept",
      "POST /organizations/mandates/:mandateId/decline",
      "POST /organizations/mandates/:mandateId/resign",
      "GET /organizations/:orgId",
      "PATCH /organizations/:orgId",
      "POST /organizations/:orgId/status",
      "GET /organizations/:orgId/directory",
      "PATCH /organizations/:orgId/memberships/:membershipId",
      "GET /organizations/:orgId/memberships/:membershipId/departure",
      "POST /organizations/:orgId/memberships/:membershipId/end",
      "GET /organizations/:orgId/invitations",
      "POST /organizations/:orgId/invitations",
      "DELETE /organizations/:orgId/invitations/:invitationId",
      "GET /organizations/:orgId/groups",
      "POST /organizations/:orgId/groups",
      "PATCH /organizations/:orgId/groups/:groupId",
      "PUT /organizations/:orgId/groups/:groupId/members/:membershipId",
      "DELETE /organizations/:orgId/groups/:groupId/members/:membershipId",
      "GET /organizations/:orgId/templates",
      "POST /organizations/:orgId/templates",
      "POST /organizations/:orgId/templates/:templateId/versions",
      "POST /organizations/:orgId/templates/:templateId/versions/:version/preview",
      "POST /organizations/:orgId/templates/:templateId/versions/:version/apply",
      "GET /organizations/:orgId/projects",
      "PUT /organizations/:orgId/projects/:projectId/participation",
      "PUT /organizations/:orgId/projects/:projectId/owner",
      "DELETE /organizations/:orgId/projects/:projectId/owner",
      "POST /organizations/:orgId/mandates",
      "POST /organizations/:orgId/mandates/:mandateId/cancel",
      "POST /organizations/:orgId/mandates/:mandateId/end",
    ],
    champs: mots(`
      accessChanged activeMandateId added administrators alreadyApplied application applications appliedAt
      businessRole can cancelledInvitations changeStatus consequence created endReason ended endedAt endsOn entries
      grantsAccess groupId groups impact index jobTitle manage mandate mandates members membership membershipId
      memberships organization organizationJobTitle organizationName organizationRole outcome owned ownedProjects
      owningIsThis owningOrganizationId participation personId projectAccess projectAccessChanged projectSide
      proposedAt proposedRoles read refusal removed replacesMandateId representations representativeName representedBy
      resent respondedAt responsibilities retroactive reviewPackage selfSignup startsOn summary template templates
      yourProjects
    `),
    libres: mots("details plan"),
  },
};

/** Champs des messages des canaux en direct (`MessageServeur`, `MessageServeurDessin`) : identifiants et vues locales. */
export const CANAUX = mots(`
  affichage at audience auteurId battementMs camera code commentId connecte connexionId connexions de droit espace
  evenement expireLe fov genre h height hote hoteId id inference message nature nom objectIds outil par participants
  plan point points portee position presentateurId projection publicationId reprise resynchronise revisionId roles
  saisie seq session sessionId statut studyId suit target titre type userId v variantId vue w x y z
`);

/** Champs des réponses faites à l'agent d'un compte (`studio-agents.ts`), en plus de ceux des routes de Studio. */
export const AGENTS = mots("approchee dimensions emprise ensemble famille legende max metresParPixel min nombres nonDessines objetsOmis supprimes vue");

/** Champs, dictionnaires et phrases libres d'une forme, avec ceux du fichier qu'elle reprend. */
export function champsServis(f: Pick<Forme, "champs" | "dictionnaires" | "phrases" | "avec">): { champs: ReadonlySet<string>; dictionnaires: ReadonlySet<string>; phrases: ReadonlySet<string> } {
  const autre = f.avec ? FORMES[f.avec] : undefined, unir = (a?: ReadonlySet<string>, b?: ReadonlySet<string>) => new Set([...(a ?? []), ...(b ?? [])]);
  return { champs: unir(f.champs, autre?.champs), dictionnaires: unir(f.dictionnaires, autre?.dictionnaires), phrases: unir(f.phrases, autre?.phrases) };
}
