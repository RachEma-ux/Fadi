/** Décomposition d'un escalier natif. Les noms et l'ordre des sous-groupes ne sont jamais des preuves. */
import { globalIdsNiveaux, guidIfc } from "./echanges-ifc.js";
import { niveauFini } from "./escaliers.js";
import { isolerEscalier } from "./escaliers-f10.js";
import { lireFouleeEscalier } from "./escaliers-foulee.js";
import { mesurerFouleesIfc, type MesureFouleeIfc } from "./escaliers-foulee-ifc.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { enumDe, lireStep, refDe, refsDe, texteDe } from "./ifc-step.js";
import type { LectureIfcStructure } from "./ifc-structure.js";
import { maillageDuSolide, type Maillage } from "./maillage.js";
import { matieresDuSolide, type MaillagePlanche } from "./representation.js";

interface Partie {
  readonly classe: "IfcStairFlight" | "IfcSlab" | "IfcMember";
  readonly globalId: string;
  readonly nom: string;
  readonly occurrences: readonly Id[];
  readonly maillages: readonly (Maillage & Pick<MaillagePlanche, "matieres" | "versoOmis">)[];
  /** Valeurs propres d'une volée, avec ce qui n'a pas pu être écrit ; absent pour les autres pièces. */
  readonly mesure?: MesureFouleeIfc;
}
export interface DecompositionEscalier {
  readonly occurrence: Id;
  readonly globalId: string;
  readonly nom: string;
  readonly depart: Id;
  /** GlobalId de l'étage de départ dans l'IFC exporté (Q15). */
  readonly etage: string;
  readonly arrivee: Id;
  readonly parties: readonly Partie[];
  readonly limites: readonly string[];
}

/**
 * `supports` : l'export général écrit aussi les supports déclarés (appuis, limons) en IfcMember agrégés (contre-revue de
 * A sur #890) ; l'export dédié, vérifié volées et paliers seulement, les laisse hors décomposition.
 */
export function decomposerEscalier(m: Modele, occurrence: Id, options: { readonly supports?: boolean } = {}):
  { ok: false; motif: string } | { ok: true; escalier: DecompositionEscalier } {
  const source = isolerEscalier(m, occurrence);
  if (!source.ok) return source;
  const { lu, isole, solides } = source;
  const o = isole.racine.occurrences[occurrence]!;
  const globalId = o.ifc?.globalId ?? guidIfc("objet|" + occurrence);
  const nom = o.nom ?? isole.definitions[o.definition]!.nom;
  const { depart, arrivee } = lu.genre === "droit" ? lu.objet : lu.objet.pose;
  const parties: Partie[] = [];
  const limites = ["Géométrie triangulée en mètres monde, sans paramètres de fabrication ni géoréférencement."];
  const restants = new Set(solides);
  function partie(classe: Partie["classe"], cle: string, nom: string, occurrences: Id[]) {
    if (!occurrences.length || !occurrences.every(id => restants.delete(id))) return false;
    // Matière d'une pièce : celle de la face, sinon de la pièce, sinon de l'escalier.
    const maillages = occurrences.map(id => {
      const t = maillageDuSolide(isole,id);
      const piece = isole.definitions[o.definition]!.contenu.occurrences[id];
      return { ...t, ...matieresDuSolide(isole,id,t,piece?.materiau ?? o.materiau ?? null) };
    });
    if (maillages.some(t => !t.triangles.length || !t.positions.every(Number.isFinite))) return false;
    parties.push({ classe, globalId: guidIfc(JSON.stringify([globalId,classe,cle])), nom, occurrences, maillages });
    return true;
  }
  if (lu.genre === "droit") {
    if (!partie("IfcStairFlight",lu.objet.id,nom,[occurrence])) return { ok: false, motif: "volée droite non vérifiable" };
    limites.push("Paillasse intégrée au solide de la volée droite.");
  } else {
    const lien = lu.objet.liaison;
    if (!lien) return { ok: false, motif: lu.objet.parametres.type + " — correspondance des volées et des surfaces absente" };
    const parRang = new Map(lien.surfaces.map(s => [s.rang,s]));
    for (const v of lien.declaration.volees) {
      const marches = v.rangs.map(r => parRang.get(r)!).filter(s => s.role === "marche");
      if (!partie("IfcStairFlight",v.id,v.source,marches.map(s => s.occurrence)))
        return { ok: false, motif: "volée sans marches attestées ou déjà affectées" };
    }
    for (const s of lien.surfaces) {
      if (s.role === "palier" && !partie("IfcSlab",String(s.rang),"Palier " + s.rang,[s.occurrence]))
        return { ok: false, motif: "palier non vérifiable" };
    }
    for (const piece of lien.pieces) {
      if (options.supports) {
        if (!partie("IfcMember",piece.id,"Support " + piece.id,[piece.occurrence])) return { ok: false, motif: "support absent ou affecté deux fois" };
        continue;
      }
      if (!restants.delete(piece.occurrence)) return { ok: false, motif: "support absent ou affecté deux fois" };
      limites.push("Support " + piece.id + " hors décomposition volées et paliers, non exporté.");
    }
  }
  const declares = new Map<string, { contremarches: number; marches: number }>();
  if (lu.genre === "droit") declares.set(parties[0]!.globalId, { contremarches: lu.objet.contremarches, marches: lu.objet.contremarches - 1 });
  else {
    const { declaration, surfaces } = lu.objet.liaison!;
    declaration.volees.forEach((v, i) => declares.set(parties[i]!.globalId, {
      contremarches: declaration.source.volees.find((s) => s.id === v.source)!.contremarches,
      marches: surfaces.filter((s) => s.role === "marche" && v.rangs.includes(s.rang)).length }));
  }
  const foulee = lireFouleeEscalier(m, occurrence);
  const surfaces = parties.filter((p) => p.classe !== "IfcMember");
  const mesures = mesurerFouleesIfc(surfaces.map((p) => ({ palier: p.classe === "IfcSlab", maillages: p.maillages, declare: declares.get(p.globalId) ?? null })),
    niveauFini(m.annotations?.niveaux?.[depart]), niveauFini(m.annotations?.niveaux?.[arrivee]), foulee.ok ? foulee : null);
  for (const [i, p] of surfaces.entries()) if (p.classe === "IfcStairFlight") parties[parties.indexOf(p)] = { ...p, mesure: mesures[i]! };
  if (restants.size || new Set([globalId,...parties.map(p => p.globalId)]).size !== parties.length+1)
    return { ok: false, motif: "pièce non attribuée ou identité IFC ambiguë" };
  const etage = globalIdsNiveaux(Object.values(m.annotations?.niveaux ?? {})).get(depart) ?? guidIfc("niveau|" + depart);
  return { ok: true, escalier: { occurrence, globalId, nom, depart, etage, arrivee, parties, limites } };
}

/** Contrôler la relation, les classes et chaque triangle en coordonnées monde après relecture. */
export function verifierDecomposition(contenu: string, lu: LectureIfcStructure, escalier: DecompositionEscalier, hotes = 0): boolean {
  const entites = lireStep(contenu).entites;
  const tous = [...entites.values()];
  const parents = tous.filter(e => e.type === "IFCSTAIR");
  const parent = parents[0];
  if (parents.length !== 1 || !parent || texteDe(parent.args[0]) !== escalier.globalId || refDe(parent.args[6]) !== null) return false;
  const liens = tous.filter(e => e.type === "IFCRELAGGREGATES" && refDe(e.args[4]) === parent.id);
  if (liens.length !== 1) return false;
  const ids = refsDe(liens[0]!.args[5]);
  if (ids.length !== escalier.parties.length || lu.objets.length !== ids.length + hotes || new Set(ids).size !== ids.length) return false;
  const enfants = ids.map(id => entites.get(id));
  return escalier.parties.every(p => {
    const e = enfants.find(x => x && texteDe(x.args[0]) === p.globalId);
    const objet = lu.objets.find(x => x.globalId === p.globalId);
    if (!e || !objet || e.type !== p.classe.toUpperCase() || objet.classe !== p.classe ||
        objet.etage !== escalier.etage ||
        (p.classe === "IfcSlab" && enumDe(e.args[8]) !== "LANDING")) return false;
    let i = 0;
    for (const t of p.maillages) for (const indice of t.triangles) {
      const relu = objet.triangles[i++];
      if (relu === undefined) return false;
      for (let k = 0; k < 3; k++) {
        if (!(Math.abs(objet.positions[3*relu+k]! - t.positions[3*indice+k]!) <= 1e-6)) return false;
      }
    }
    return i === objet.triangles.length;
  });
}
