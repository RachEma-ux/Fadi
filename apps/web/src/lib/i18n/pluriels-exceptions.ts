// Exceptions de l'essai « vrais pluriels » (pluriels.test.ts) : fichier → textes « mot(s) » encore permis, cités un par un, et
// motif (« web:… » = apps/web/src/modules/…). Dans un texte, « … » tient lieu d'une valeur ; un texte long est cité par les
// abords de chaque « (s) ». La liste ne peut que diminuer : un texte corrigé en sort.
export const EXCEPTIONS_PLURIELS: Readonly<Record<string, { textes: readonly string[]; motif: string }>> = {
  "apps/api/src/lib/geodata/prix/sauvegarde.ts": {
    motif: "Faux positif du relevé : requête SQL, aucun texte affiché.",
    textes: [
      "to_jsonb(x) - 'geom' || jsonb_build_object('geom', CASE WHEN x.geom IS NULL THEN NULL ELSE encode(ST_AsEWKB(x.geom), 'hex') END)",
      "to_jsonb(x)",
      "SELECT coalesce(jsonb_agg(… ORDER BY to_jsonb(x)::text), '[]'::jsonb) AS lignes FROM … x",
    ],
  },
  "packages/atelier-model/src/documents/feuilles.ts": {
    motif: "Texte dessiné sur la feuille : il entre dans les empreintes SHA-256 du SVG et du PDF témoins (sous-sections-feuille.test.ts).",
    textes: [
      "… … ligne(s) de plus : voir le tableau complet.",
      "… … ligne(s) de plus : voir le tableau complet.",
    ],
  },
  "packages/atelier-model/src/documents/tableaux.ts": {
    motif: "Ligne de total : elle entre dans l'empreinte du tableau (empreinteDe), donc dans la fraîcheur des CSV et du rapport déjà produits.",
    textes: [
      "… pièce(s)",
      "porte(s)",
      "fenêtre(s)",
      "… mur(s)",
      "… pièce(s)",
      "… élément(s)",
      "… armature(s)",
      "… assemblage(s)",
      "… ligne(s)",
      "… tôle(s)",
      "… ligne(s)",
      "… phase(s)",
      "… installation(s)",
      "… perçage(s)",
      "… armature(s)",
      "… ligne(s)",
    ],
  },
  "packages/atelier-model/src/ontologies/mep/pid.ts": {
    motif: "Légende du schéma : l'empreinte du document est celle du SVG entier (atelier-documents.ts), déjà produit ou publié.",
    textes: [
      "<text x=\"…\" y=\"48\" font-size=\"11\" fill=\"#4a5a55\">Révision … · … réseau(x) · … segment(s) · … nœud(s) · … port(s) libre(s) · … connexion(s) incompatible(s)</text>",
      "… : … objet(s), … connexion(s), ……",
    ],
  },
  "packages/atelier-model/src/studio/echanges/matrice-echanges.ts": {
    motif: "Faux positif du relevé : code (expression régulière, appel), aucun texte affiché.",
    textes: [
      "const replay = await owner('POST', `${variantPath(s)}/commands`, envelope)",
      "const replay = await owner('POST', `${variantPath(s)}/commands`, envelope)",
    ],
  },
  "packages/planche-model/src/catalogue-outils.ts": {
    motif: "Consigne relevée mot pour mot sur le logiciel observé : une citation, pas un texte de l'interface.",
    textes: [
      "Select third corner or enter value(s). Alt = set protractor baseline.",
    ],
  },
  "packages/planche-model/src/debit.ts": {
    motif: "En-tête CSV : les en-têtes de fichier restent tels quels, d'autres outils les lisent.",
    textes: [
      "Repère(s)",
    ],
  },
  "packages/sandbox-planche-model/src/catalogue-outils.ts": {
    motif: "Consigne relevée mot pour mot sur le logiciel observé : une citation, pas un texte de l'interface.",
    textes: [
      "Select third corner or enter value(s). Alt = set protractor baseline.",
    ],
  },
  "packages/sandbox-planche-model/src/debit.ts": {
    motif: "En-tête CSV : les en-têtes de fichier restent tels quels, d'autres outils les lisent.",
    textes: [
      "Repère(s)",
    ],
  },
  "packages/sandbox-planche-model/src/nomenclature-electrique.ts": {
    motif: "En-tête CSV : les en-têtes de fichier restent tels quels, d'autres outils les lisent.",
    textes: [
      "Repère(s)",
    ],
  },
  "packages/sandbox-planche-model/src/schema-parametrique.ts": {
    motif: "Faux positif du relevé : code du patron généré, aucun texte affiché.",
    textes: [
      "const fini = (x) => { if (!Number.isFinite(x)) throw new Error(\"F18_SCHEMA_NUMBER\"); return x; };",
    ],
  },
  "packages/sandbox-planche-model/src/visionneuse-script.ts": {
    motif: "Faux positif du relevé : code de la visionneuse hors ligne, aucun texte affiché.",
    textes: [
      "{ return document.querySelector(s); }; var canvas = q(\"[data-sce [...] ource(s, src); gl.compileShader(s); return s; }; prog = gl.creat",
    ],
  },
  "web:accueil/DossierDashboard.tsx": {
    motif: "Fichier d'un autre lot en cours (champ vide) : hors champ de cette session.",
    textes: [
      "… conflit(s) à examiner",
      "… modification(s) en attente",
      "point(s) d’attention calculé(s) ·",
      "point(s) à documenter",
      "document(s) produit(s)",
    ],
  },
  "web:analyses/AnalysesModule.tsx": {
    motif: "Fichier d'un autre lot en cours (champ vide) : hors champ de cette session.",
    textes: [
      "objet(s) :",
      "niveau(x)",
      "zone(s)",
      "local(aux) lié(s) :",
    ],
  },
  "web:parcours/HarmoniePanel.tsx": {
    motif: "Fichier d'un autre lot en cours (champ vide) : hors champ de cette session.",
    textes: [
      "choix retenu(s)",
    ],
  },
  "web:parcours/MapTilerCard.tsx": {
    motif: "Fichier d'un autre lot en cours (champ vide) : hors champ de cette session.",
    textes: [
      "… tuile(s) demandée(s). Une observation datée reste à consigner ; aucune conclusion automatique sur le contexte.",
    ],
  },
  "web:studio/dossier/PanneauDossier.tsx": {
    motif: "Panneau Dossier du Studio : hors champ de cette session (autre lot en cours).",
    textes: [
      "· … solide(s) coupé(s) · …",
      "Section incomplète : … solide(s) non coupé(s), absents de la page :",
      "… · … ouverture(s)",
      "Rapport de fidélité joint (… feuille(s)).",
    ],
  },
  "web:studio/etudes/economie/messages.ts": {
    motif: "Studio 06 (études) : hors champ de cette session.",
    textes: [
      "{0} poste(s) valorisé(s) sur {1} retenu(s)",
      "Total partiel : {0} poste(s) valorisé(s) sur {1}.",
      "Partial total: {0} valued item(s) out of {1}.",
    ],
  },
  "web:studio/taches/journal-correlation.ts": {
    motif: "Erreur interne du journal de corrélation, jamais affichée.",
    textes: [
      "Journal non publiable : … violation(s) (…).",
    ],
  },
};
