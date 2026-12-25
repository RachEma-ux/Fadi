import {
  appliquer, contexte, lireContexteEscalierDroit, matriceMonde, v3, lireEscalierNatifParOccurrence, longueurVolee, maillageDuSolide,
  boiteOccurrence, controlerCollisionEscalier, coupeEscalierF10, entitesCachees, lireFouleeEscalier, nomObjet, planEscalierF10, preparerControleVolee, TOL, varianteActive,
  type Id, type Modele, type PaquetExtension,
} from "@parcours/sandbox-planche-model";
import {
  FORMAT_CONTEXTE_DROIT_BIM, FORMAT_ESCALIER_BIM_V2, controlerEscalierBimV2, quantifierEscalierBimV2, ecrireEscalierBimV2, exporterEscalierBimIfcNatif,
  lireEscalierBimV2, mesurerVolumeEscalierNatif, proposerTremieEscalierBim, validerEscalierBimV2,
  type EscalierBimV2, type MesuresEscalierBimV2, type RadialEscalierBim,
} from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs } from "./escaliers-droit-raccord-hote";
import { exporterDocumentEscalierEtude, lireDocumentEscalierEtude, projeterEscalierEtudeNatif } from "./escaliers-v2-bim-etude";
import type { CapacitesBimEscalier, CibleBimEscalier, ControleVolee, DiagnosticObstacleEscalier, LigneVolee, ObstacleEscalier, PlanF10Escalier } from "./escaliers-v2-bim-actions";

export async function prouverCarteEscalierActive(paquet: PaquetExtension, lirePreuve: () => Promise<string | null>): Promise<boolean> {
  if (paquet.fiche.id !== "escaliers") return false;
  try {
    const [empreinte, preuve] = await Promise.all([empreinteEscaliersActifs(paquet), lirePreuve()]);
    return empreinte !== null && empreinte === preuve;
  } catch { return false; }
}

// Une empreinte courte associe le document et les mesures (pas une preuve de droits).
function empreinteMesures(signature: string): string {
  let n = 0x811c9dc5;
  for (let i = 0; i < signature.length; i++) n = Math.imul(n ^ signature.charCodeAt(i), 0x01000193);
  return `natif:${(n >>> 0).toString(16)}`;
}

export function lireVolleeBimNative(m: Modele, occurrence: Id): { document: EscalierBimV2 | null; mesures: MesuresEscalierBimV2 | null; hauteurPoseeM: number | null } | null {
  const luNatif = lireEscalierNatifParOccurrence(m, occurrence);
  if (luNatif?.genre !== "droit" || luNatif.geometrie !== "intacte") return null;
  const e = luNatif.objet;
  if (m.racine.occurrences[occurrence]?.masquee) return null;
  const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, L = longueurVolee(e);
  if (!(L > 0)) return null;
  const empreinte = empreinteMesures(e.signature);
  const indisponible = { document: null, mesures: null, hauteurPoseeM: null };
  try {
    const { positions, triangles } = maillageDuSolide(m, occurrence);
    if (!positions.length || !triangles.length) return indisponible;
    // La construction place n−1 contremarches dans la volée ; la dernière appartient à la dalle.
    // Les sommets du contenu dans son repère et le pied attesté sont indépendants des sols finis courants.
    let zMin = Infinity, zMax = -Infinity;
    for (const { position } of Object.values(contexte(m, occurrence).sommets)) {
      if (!Number.isFinite(position.z)) return indisponible;
      zMin = Math.min(zMin, position.z);
      zMax = Math.max(zMax, position.z);
    }
    const n = e.contremarches;
    const H = Math.round((zMax - e.a.z) * n / (n - 1) * 1e9) / 1e9;
    if (!Number.isInteger(n) || n < 2 || !Number.isFinite(H) || H <= 0 || Math.abs(zMin - e.a.z) > 1e-6) return indisponible;
    const lu = validerEscalierBimV2({
      format: FORMAT_ESCALIER_BIM_V2, id: e.id,
      parametres: { type: "droit", H, n, g: L / (n - 1), w: e.largeur, portee: "" },
      implantation: { origine: [e.a.x, e.a.y, e.a.z], orientationDeg: Math.atan2(dy, dx) * 180 / Math.PI },
      etatGeometrie: { empreinte },
      // Contexte E09 : références courantes, distinctes de la hauteur géométrique de la volée déjà posée.
      contexteDroit: { format: FORMAT_CONTEXTE_DROIT_BIM, ...lireContexteEscalierDroit(m, e) },
    });
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let p = 0; p < positions.length; p += 3) {
      const x = positions[p]! - e.a.x, y = positions[p + 1]! - e.a.y;
      const u = (x * dx + y * dy) / L, v = (-x * dy + y * dx) / L;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const volume = mesurerVolumeEscalierNatif(m, occurrence);
    return { document: lu.ok ? lu.document : null, hauteurPoseeM: H, mesures: {
      empreinte, largeurM: v1 - v0, longueurFouleeM: u1 - u0,
      // La dernière contremarche appartient à la dalle ; ni H total ni échappée ne sont mesurés par cette volée.
      ...(volume === null ? {} : { volumeM3: volume }),
    } };
  } catch { return indisponible; }
}

/**
 * Contrat BIM v2 d'un escalier natif courbe ou hélicoïdal (F07.4 P1) : paramètres déclarés de l'objet, pose monde
 * relue sur l'occurrence et bloc radial. Aucune mesure : le document ne porte pas d'empreinte de géométrie, donc
 * les grandeurs mesurées restent non évaluées. Null hors objet natif intact de ces deux formes.
 */
export function documentBimFormeRadiale(m: Modele, occurrence: Id): EscalierBimV2 | null {
  const lu = lireEscalierNatifParOccurrence(m, occurrence);
  if (lu?.genre !== "v2-etude" || lu.geometrie !== "intacte" || m.racine.occurrences[occurrence]?.masquee) return null;
  const p = lu.objet.parametres;
  if (p.type !== "courbe" && p.type !== "helicoidal") return null;
  const monde = matriceMonde(m, occurrence);
  if (!monde) return null;
  const o = appliquer(monde, v3(0, 0, 0));
  const radial: RadialEscalierBim = {
    sens: p.sens,
    ...("rayonInterieurM" in p && p.rayonInterieurM !== undefined ? { rayonInterieurM: p.rayonInterieurM } : {}),
    ...(p.fouleeM !== undefined ? { fouleeM: p.fouleeM } : {}),
    ...(p.type === "helicoidal" ? { degagementEntreToursM: p.degagementEntreToursM } : {}),
    // Instantané du tracé tel qu'enregistré dans l'objet, sans lien vivant vers la courbe source.
    ...(p.type === "courbe" && p.trajetM ? { traceM: p.trajetM.map(([x, y]) => [x, y] as const) } : {}),
  };
  const r = validerEscalierBimV2({
    format: FORMAT_ESCALIER_BIM_V2, id: lu.objet.id,
    parametres: { type: p.type, H: p.hauteurM, n: p.contremarches, g: p.gironM, w: p.largeurM, portee: "" },
    implantation: { origine: [o.x, o.y, o.z], orientationDeg: lu.objet.pose.angleRad * 180 / Math.PI },
    radial, materiau: p.materiau, contexte: p.contexte,
  });
  return r.ok ? r.document : null;
}

/** Plan F10 de l'escalier relu et plans de coupe du dessin, dans l'ordre du dessin ; aucun n'est choisi d'avance. */
export function lirePlanF10(m: Modele, occurrence: Id): PlanF10Escalier {
  const r = planEscalierF10(m, occurrence);
  if (!r.ok) return { genre: "plan-f10", ok: false, motif: r.motif };
  return { genre: "plan-f10", ok: true, signature: r.signature, plan: r.plan, foulee: r.foulee, reperes: r.reperes,
    ...(r.coupeNonEvaluee ? { coupeNonEvaluee: r.coupeNonEvaluee } : {}),
    coupes: Object.values(m.annotations?.plansDeCoupe ?? {}).map(({ id, nom }) => ({ id, nom })) };
}

/** Objets de la base et de la variante active, l'escalier excepté, visibles ou masqués. */
function objetsAutour(m: Modele, occurrence: Id) {
  const e = boiteOccurrence(m, occurrence), horsVariante = entitesCachees(m);
  return Object.values(m.racine.occurrences).flatMap((o) => {
    const b = o.id === occurrence || horsVariante.has(o.id) ? null : boiteOccurrence(m, o.id);
    if (!b) return [];
    const aplomb = !!e && b.min.x <= e.max.x + TOL && b.max.x >= e.min.x - TOL && b.min.y <= e.max.y + TOL && b.max.y >= e.min.y - TOL;
    return [{ id: o.id, aplomb, visible: !o.masquee && (!o.balise || m.annotations?.balises?.[o.balise]?.visible === true) }];
  });
}

/** Objets visibles, l'escalier excepté. « À l'aplomb » : emprises en plan qui se recouvrent, sans autre jugement. */
export const listerObstaclesEscalier = (m: Modele, occurrence: Id): ObstacleEscalier[] => objetsAutour(m, occurrence)
  .flatMap(({ id, aplomb, visible }) => (visible ? [{ id, nom: nomObjet(m, id) ?? id, aplomb }] : []));

const ORDRE_VOLEE = { collision: 0, contact: 1, "non-evaluee": 2, separes: 3 } as const;

/** Toute la volée contre les objets visibles à l'aplomb. Rend la main à l'écran entre deux objets : un dessin en a des centaines. */
export async function controlerVolee({ modele: m, occurrence }: CibleBimEscalier, valable: () => boolean): Promise<ControleVolee | null> {
  const p = preparerControleVolee(m, occurrence);
  if (!p.ok) return { ok: false, motif: p.motif };
  const autour = objetsAutour(m, occurrence).filter((o) => o.aplomb);
  const lignes: LigneVolee[] = [];
  let debut = performance.now();
  for (const { id } of autour.filter((o) => o.visible)) {
    if (performance.now() - debut > 40) {
      await new Promise((suite) => setTimeout(suite));
      if (!valable()) return null;
      debut = performance.now();
    }
    const r = p.controler(id);
    // Séparé et au-dessus d'aucune marche : au-dessous ou à côté, il ne gêne pas le passage.
    if (r.rapport !== "separes" || r.hauteurM !== null) lignes.push({ ...r, nom: nomObjet(m, id) ?? id });
  }
  lignes.sort((a, b) => ORDRE_VOLEE[a.rapport] - ORDRE_VOLEE[b.rapport] || (a.hauteurM ?? 0) - (b.hauteurM ?? 0) || (a.marches?.de.rang ?? 0) - (b.marches?.de.rang ?? 0));
  const entreVolees = p.entreVolees();
  const minimum = [...lignes, entreVolees].reduce<ControleMin>((min, l) => (l.hauteurM !== null && (min?.hauteurM == null || l.hauteurM < min.hauteurM) ? l : min), null);
  return { ok: true, lignes, entreVolees, minimum, facesDe: p.facesDe,
    portee: { variante: varianteActive(m)?.nom ?? null, masques: autour.filter((o) => !o.visible).length } };
}
type ControleMin = Extract<ControleVolee, { ok: true }>["minimum"];

/** Diagnostic F10 d'un obstacle désigné ; l'échappée n'est mesurée qu'au rang de foulée choisi. */
export function diagnostiquerObstacle(m: Modele, occurrence: Id, obstacle: Id, rang: number | null): DiagnosticObstacleEscalier {
  const foulee = rang === null ? null : lireFouleeEscalier(m, occurrence);
  const marche = foulee?.ok ? foulee.marches.find((x) => x.rang === rang) : undefined;
  const r = controlerCollisionEscalier(m, occurrence, obstacle, marche?.point);
  const nom = nomObjet(m, obstacle) ?? obstacle;
  const echappee = rang === null ? null : foulee && !foulee.ok ? { ok: false, motif: foulee.motif } as const
    : !r.ok ? { ok: false, motif: r.motif } as const
    : r.echappee.ok && marche ? { ok: true, hauteurM: r.echappee.hauteurM, marche } as const
    : { ok: false, motif: r.echappee.ok ? "point de mesure absent ou invalide" : r.echappee.motif } as const;
  return { obstacle, nom, rapport: r.ok ? r.etat as "collision" | "contact" | "separes" : "non-evaluee", ...(r.ok ? {} : { motif: r.motif }), echappee };
}

const capacitesDiagnostic = {
  listerObstacles: (c) => listerObstaclesEscalier(c.modele, c.occurrence),
  listerPointsFoulee: (c) => { const f = lireFouleeEscalier(c.modele, c.occurrence); return f.ok ? f.marches : []; },
  controlerObstacle: (c, obstacle, rang) => diagnostiquerObstacle(c.modele, c.occurrence, obstacle, rang),
  controlerVolee,
} satisfies CapacitesBimEscalier;

export const capacitesLectureBimNatives = (m: Modele, occurrence: Id): CapacitesBimEscalier => {
  const natif = lireEscalierNatifParOccurrence(m, occurrence);
  if (natif?.genre === "v2-etude") {
    const { hauteurM, gironM, contremarches } = natif.objet.parametres;
    // Objet natif version 2 : plan F10 avec foulée, coupe sur un plan choisi. Les études version 1 gardent leur projection.
    const f10 = natif.objet.version === 2 && natif.geometrie === "intacte";
    const plan = !f10 && natif.geometrie === "intacte" ? projeterEscalierEtudeNatif(m, occurrence) : null;
    const bim = documentBimFormeRadiale(m, occurrence);
    // Revue E (#884) : une forme radiale intacte sans document v2 garde ses rubriques, marquées non évaluées avec leur
    // motif, au lieu de disparaître de la carte.
    const t = natif.objet.parametres.type;
    const sansDocument = (t === "courbe" || t === "helicoidal") && natif.geometrie === "intacte" && !bim
      ? { etat: "non-evaluee", raison: "document-bim-indisponible" } as const : undefined;
    const radial = bim ? quantifierEscalierBimV2(bim).radial : sansDocument;
    return {
      controler: () => ({ signatureIntacte: natif.geometrie === "intacte",
        // Courbe, hélicoïdal : contrôles du contrat v2, tous non évalués faute de mesure ; jamais de conformité.
        ...(bim ? { dimensions: controlerEscalierBimV2(bim), conformiteReglementaire: null }
          : sansDocument ? { dimensions: sansDocument, conformiteReglementaire: null } : {}) }),
      ...(f10 ? { lirePlansCoupes: (c) => lirePlanF10(c.modele, c.occurrence),
        couperSurPlan: (c, planId) => coupeEscalierF10(c.modele, c.occurrence, planId) }
        : plan ? { lirePlansCoupes: () => plan } : {}),
      ...(natif.geometrie === "intacte" ? capacitesDiagnostic : {}),
      ...(natif.geometrie === "intacte" ? { exporterJsonV2: (c) => exporterDocumentEscalierEtude(c.modele, c.occurrence),
        relireJsonV2: (texte) => lireDocumentEscalierEtude(texte) !== null } : {}),
      ...(natif.geometrie === "intacte" ? { quantifier: () => ({ hauteurDeclareeM: hauteurM, gironDeclareM: gironM, contremarchesDeclarees: contremarches,
        ...(radial ? { radial } : {}) }) } : {}),
      // Étude native, mais pas de sémantique IfcStair, ni dalle choisie. Le document d’étude n’est pas un format de fabrication.
    };
  }
  const actif = lireVolleeBimNative(m, occurrence);
  if (!actif) return {};
  const { document, mesures, hauteurPoseeM } = actif;
  return {
    ...capacitesDiagnostic,
    quantifier: () => ({ largeurM: mesures?.largeurM ?? null, longueurFouleeM: mesures?.longueurFouleeM ?? null,
      volumeM3: mesures?.volumeM3 ?? null, hauteurPoseeM,
      gironDeclareM: document?.parametres.g ?? null, contremarchesDeclarees: document?.parametres.n ?? null, echappeeM: null }),
    controler: () => ({ signatureIntacte: true, dimensions: document ? controlerEscalierBimV2(document, mesures ?? undefined) : null, conformiteReglementaire: null }),
    proposerTremie: (c) => proposerTremieEscalierBim(c.modele, c.occurrence),
    ...(document ? { exporterJsonV2: () => ecrireEscalierBimV2(document), relireJsonV2: (contenu: string) => lireEscalierBimV2(contenu).ok } : {}),
    exporterIfcNatifProuve: (c) => exporterEscalierBimIfcNatif(c.modele, c.occurrence, { schema: "IFC4", nom: "Escalier", maintenant: new Date() }),
  };
};
