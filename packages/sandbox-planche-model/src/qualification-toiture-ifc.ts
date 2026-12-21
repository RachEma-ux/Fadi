/** Qualification d'un aller-retour, sans correction de l'IFC ni du modèle. */
import { porteIdentiteIfc } from "./ifc-toiture-importee.js";
import type { Modele } from "./geometrie-libre.js";
import { enumDe, listeDe, type ArgStep, lireStep, nombreDe, refDe, refsDe, texteDe, type EntiteIfcStep } from "./ifc-step.js";
import { exporterIfcStructure, lireIfcStructure, type OptionsExportIfcStructure } from "./ifc-structure.js";
import { creerLecteurQualificationIfc, PAS_COORDONNEE_IFC, type ObjetIfcQualificationRelu } from "./lecture-qualification-ifc.js";

export interface SourceToiture {
  readonly toit: string;
  readonly etage: string;
  readonly altitude: number | null;
  readonly usage: "couverture" | "acrotère" | null;
  readonly pente: number | null;
  readonly pans: readonly {
    readonly globalId: string;
    /** Aire nette projetée (m²) et longueur de toutes les boucles (m), issues de la source. */
    readonly projection: number | null;
    readonly perimetre: number | null;
  }[];
}

/** Un pan plan orienté vers le haut. Des normales divergentes ne forment pas un pan unique. */
export function mesurerDessus({ positions, triangles }: Pick<ObjetIfcQualificationRelu, "positions" | "triangles">) {
  if (triangles.length % 3 || positions.length % 3) return null;
  let surface = 0, projection = 0;
  let normale: number[] | undefined;
  let origine: readonly number[] | undefined;
  const vus = new Set<string>();
  for (let i = 0; i < triangles.length; i += 3) {
    const points = triangles.slice(i, i+3).map(k => positions.slice(3*k, 3*k+3));
    if (points.some(p => p.length !== 3 || !p.every(Number.isFinite))) return null;
    const [a,b,c] = points;
    const [u,v,w] = b!.map((x,j) => x - a![j]!) as [number,number,number];
    const [r,s,t] = c!.map((x,j) => x - a![j]!) as [number,number,number];
    const x = v*t-w*s, y = w*r-u*t, z = u*s-v*r;
    const longueur = Math.hypot(x,y,z);
    if (!Number.isFinite(longueur) || longueur <= PAS_COORDONNEE_IFC**2) return null;
    if (z <= 0) continue; // Sous-face et rives verticales.
    const cle = points.map(p => p.join(",")).sort().join("|");
    if (vus.has(cle)) return null;
    vus.add(cle);
    const n = [x,y,z].map(q => q/longueur);
    if (normale && n.some((q,j) => Math.abs(q - normale![j]!) > 1e-6)) return null;
    origine ??= a!;
    normale ??= n;
    if (points.some(p => Math.abs(p.reduce((d,q,j) => d + (q-origine![j]!)*normale![j]!, 0))
      > 2*PAS_COORDONNEE_IFC)) return null;
    surface += longueur/2;
    projection += z/2;
  }
  if (!normale || !Number.isFinite(surface)) return null;
  return { surface, projection, pente: Math.atan2(Math.hypot(normale[0]!, normale[1]!), normale[2]!)*180/Math.PI };
}

// Adaptateur provisoire en attendant le lecteur commun. Retirer toutes les
// définitions concurrentes avant indexation, y compris pour la lecture métier.
function isolerDefinitions(texte: string) {
  const brut = texte.replace(/'(?:[^']|'')*'|\/\*[\s\S]*?\*\//g, t => t.startsWith("'") ? t : " ");
  const vus = new Set<number>(), definitionsRepetees = new Set<number>();
  const touches = new Set<number>(), identites = new Set<string>();
  for (const [, numero] of brut.matchAll(/'(?:[^']|'')*'|#(\d+)\s*=/g)) {
    if (!numero) continue;
    const id = Number(numero);
    if (vus.has(id)) definitionsRepetees.add(id);
    vus.add(id);
  }
  const contenu = !definitionsRepetees.size ? brut : brut.replace(/'(?:[^']|'')*'|#(\d+)\s*=(?:[^;']|'(?:[^']|'')*')*;/g,
    (ligne, numero) => {
      if (!numero || !definitionsRepetees.has(Number(numero))) return ligne;
      // Seule la portée du refus est conservée, jamais la valeur d'une définition.
      const e = lireStep("ISO-10303-21;DATA;" + ligne + "ENDSEC;").entites.get(Number(numero))!;
      const id = texteDe(e.args[0]);
      if (id && porteIdentiteIfc(e.type)) identites.add(id);
      if (e.type === "IFCRELAGGREGATES" || e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
        const agregat = e.type === "IFCRELAGGREGATES";
        const parent = refDe(e.args[4]);
        if (agregat && parent !== null) touches.add(parent);
        for (const enfant of refsDe(e.args[agregat ? 5 : 4])) touches.add(enfant);
      }
      return "";
    });
  return { contenu, definitionsRepetees, touches, identites };
}

function indexer(texte: string) {
  let fichier, controle;
  try {
    controle = isolerDefinitions(texte);
    fichier = lireStep(controle.contenu);
  } catch { return null; }
  const { contenu, definitionsRepetees, touches, identites } = controle;
  const { entites, schema } = fichier;
  const relations = new Map<number, EntiteIfcStep[]>();
  const membres = new Map<number, (number | null)[]>();
  const produits = new Map<string, EntiteIfcStep[]>();
  const parents = new Map<number, number[]>(), niveaux = new Map<number, number[]>();
  for (const e of entites.values()) {
    const id = texteDe(e.args[0]);
    if (id && porteIdentiteIfc(e.type)) produits.set(id, [...(produits.get(id) ?? []), e]);
    const agregat = e.type === "IFCRELAGGREGATES";
    if (!agregat && e.type !== "IFCRELCONTAINEDINSPATIALSTRUCTURE") continue;
    const table = agregat ? parents : niveaux;
    const parent = refDe(e.args[agregat ? 4 : 5]);
    const enfants = listeDe(e.args[agregat ? 5 : 4]).map(refDe);
    if (agregat && parent !== null) membres.set(parent, [...(membres.get(parent) ?? []), ...enfants]);
    for (const enfant of enfants) {
      if (enfant === null) continue;
      if (agregat) relations.set(enfant, [...(relations.get(enfant) ?? []), e]);
      table.set(enfant, [...(table.get(enfant) ?? []), parent ?? -1]);
    }
  }
  function unique(id: string) {
    const lignes = produits.get(id);
    return lignes?.length === 1 ? lignes[0] : undefined;
  }
  function lien(e: EntiteIfcStep | undefined, table: Map<number, number[]>) {
    const ids = e && table.get(e.id);
    return ids?.length === 1 ? entites.get(ids[0]!) : undefined;
  }
  function corps(e: EntiteIfcStep | undefined) {
    const forme = entites.get(refDe(e?.args[6]) ?? -1);
    const reps = refsDe(forme?.args[2]).map(id => entites.get(id))
      .filter(r => r?.type === "IFCSHAPEREPRESENTATION" && texteDe(r.args[1]) === "Body");
    const rep = reps.length === 1 ? reps[0] : undefined;
    const objets = refsDe(rep?.args[3]);
    const item = objets.length === 1 ? entites.get(objets[0]!) : undefined;
    const profil = item?.type === "IFCEXTRUDEDAREASOLID" ? entites.get(refDe(item.args[0]) ?? -1) : undefined;
    return { type: texteDe(rep?.args[2]), item: item?.type,
      evidement: profil?.type === "IFCARBITRARYPROFILEDEFWITHVOIDS" && refsDe(profil.args[3]).length > 0 };
  }
  function relation(e?: EntiteIfcStep) {
    const liens = e && relations.get(e.id);
    const ligne = liens?.length === 1 ? liens[0] : undefined;
    const id = texteDe(ligne?.args[0]);
    return id && unique(id) === ligne ? id : null;
  }
  function dependDuDoublon(ids: string[]) {
    if (!definitionsRepetees.size) return false;
    const visites = new Set<number>();
    function atteint(id: number): boolean {
      if (definitionsRepetees.has(id) || touches.has(id)) return true;
      if (visites.has(id)) return false;
      visites.add(id);
      return entites.get(id)?.args.some(visiter) ?? false;
    }
    function visiter(arg: ArgStep): boolean {
      const ref = refDe(arg);
      if (ref !== null) return atteint(ref);
      if (arg && typeof arg === "object" && "valeur" in arg) return visiter(arg.valeur);
      return listeDe(arg).some(visiter);
    }
    return ids.some(id => identites.has(id) || produits.get(id)?.some(e => atteint(e.id)));
  }
  function membresConformes(toit: string, attendus: Set<string>) {
    const parent = unique(toit);
    const bruts = parent?.type === "IFCROOF" && membres.get(parent.id);
    if (!bruts) return true; // L'absence de relation reste diagnostiquée à la relecture.
    if (bruts.length !== attendus.size || new Set(bruts).size !== bruts.length) return false;
    const restants = new Set(attendus);
    for (const ref of bruts) {
      if (ref === null) return false;
      // Le refus ciblé prime sur la résolution du GUID d'un numéro répété.
      if (definitionsRepetees.has(ref)) continue;
      const id = texteDe(entites.get(ref)?.args[0]);
      if (!id || !restants.delete(id)) return false;
    }
    return true;
  }
  return { contenu, dependDuDoublon, schema, unique, corps, relation, membresConformes, parent: (e?: EntiteIfcStep) => lien(e, parents),
    niveau: (e?: EntiteIfcStep) => lien(e, niveaux), ambigu: (id: string) => (produits.get(id)?.length ?? 0) > 1 };
}

interface Diagnostic {
  schema: string;
  etape: "source" | "retour";
  toit: string;
  pan: string | null;
  champ: string;
  motif: string;
}

/**
 * L'appelant fournit les correspondances de l'entrée publique. L'instantané privé
 * inclut les paramètres non écrits dans le STEP. L'égalité ne vaut que pour ce
 * modèle sérialisable, cet écrivain, ces options et cet instant, sans attester
 * la fidélité de l'import ni l'équivalence entre deux fichiers IFC différents.
 */
export function capturerToituresIfc(modele: Modele, options: OptionsExportIfcStructure,
  entree: string, sources: readonly SourceToiture[]) {
  const fixe = { ...options, maintenant: new Date(options.maintenant.getTime()) };
  const etat = JSON.stringify(modele);
  const attentes: readonly SourceToiture[] = structuredClone(sources);
  const initial = indexer(entree);
  // Comparer les ensembles sans dépendre de l'ordre du SET. Les identités
  // attendues ne peuvent pas être créditées deux fois, même entre deux toits.
  const toitsVus = new Set<string>(), pansVus = new Set<string>();
  for (const { toit, pans } of attentes) {
    const attendus = new Set(pans.map(p => p.globalId));
    if (toitsVus.has(toit) || attendus.size !== pans.length || pans.some(p => pansVus.has(p.globalId))
      || initial?.membresConformes(toit, attendus) === false) {
      throw new RangeError("membres-attendus-non-bijectifs");
    }
    toitsVus.add(toit);
    for (const id of attendus) pansVus.add(id);
  }
  const pertesSource = initial ? lireIfcStructure(initial.contenu).pertesToitures ?? [] : [];
  const { contenu, pertesToitures = [] } = exporterIfcStructure(modele, fixe);
  const { schema } = fixe;

  function relire(m: Modele, fichier: string) {
    const retour = indexer(fichier);
    let structure: ReturnType<typeof lireIfcStructure> | undefined;
    const relireStructure = () => structure ??= lireIfcStructure(fichier);
    const lecteur = creerLecteurQualificationIfc(fichier, relireStructure);
    const motifs: Diagnostic[] = [];
    const memeEtat = JSON.stringify(m) === etat;
    const memesOctets = fichier === contenu && exporterIfcStructure(m, fixe).contenu === fichier;
    const concordant = memeEtat && memesOctets && retour?.schema === schema;
    const toitures = attentes.map(({ toit, etage, altitude, pente, usage, pans }) => {
      function signaler(etape: Diagnostic["etape"], champ: string, motif: string, pan: string | null = null) {
        motifs.push({ schema, etape, toit, pan, champ, motif });
      }
      if (!memeEtat) signaler("retour", "modele", "etat-divergent");
      if (!memesOctets) signaler("retour", "fichier", "octets-divergents");
      if (retour?.schema !== schema) signaler("retour", "schema", "schema-divergent");
      const parent = initial?.unique(toit), niveau = initial?.niveau(parent);
      const parentValide = parent?.type === "IFCROOF" && !initial?.ambigu(toit);
      if (!parentValide) signaler("source", "classe", parent ? "classe-divergente" : "parent-absent");
      const niveauValide = !initial?.ambigu(etage) && niveau?.type === "IFCBUILDINGSTOREY" && texteDe(niveau.args[0]) === etage
        && altitude !== null && nombreDe(niveau.args[9]) === altitude;
      if (!niveauValide) signaler("source", "niveau", "niveau-non-resolu");
      const corpsParent = initial?.corps(parent).type ?? null;
      if (!corpsParent) signaler("source", "representation", "corps-absent");
      if (!usage) signaler("source", "usage", "usage-inconnu");
      if (!pans.length) signaler("source", "pans", "pans-absents");
      const retourParent = retour?.unique(toit);
      if (!retourParent) signaler("retour", "globalId", "parent-perdu");
      else if (retourParent.type !== "IFCROOF") signaler("retour", "classe", "classe-divergente");
      const penteSource = pente !== null && Number.isFinite(pente) ? pente : null;
      const doublon = initial?.dependDuDoublon([toit, etage, ...pans.map(p => p.globalId)]);
      if (doublon) signaler("source", "definition", "definition-step-dupliquee");
      const refusLecture = pertesSource.filter(p => (p.motif === "agregation-non-attestee" || p.motif === "pan-non-atteste")
        && (p.toit === toit || pans.some(a => a.globalId === p.pan)));
      for (const perte of refusLecture) signaler("source", "agregation", perte.motif, perte.pan);
      const refusEcrivain = pertesToitures.filter(p => p.toit === toit || pans.some(a => a.globalId === p.pan));
      for (const perte of refusEcrivain) signaler("retour", "agregation", perte.motif, perte.pan);
      const lignes = pans.map(({ globalId, projection, perimetre }) => {
        const perte = (champ: string, motif: string) => signaler("retour", champ, motif, globalId);
        const manque = (champ: string, motif: string) => signaler("source", champ, motif, globalId);
        const pan = initial?.unique(globalId), objet = retour?.unique(globalId);
        const lie = !!parent && initial?.parent(pan) === parent;
        if (!lie) manque("parent", "agregation-invalide");
        const classeValide = pan?.type === "IFCSLAB" && enumDe(pan.args[8]) === "ROOF";
        if (!classeValide) manque("classe", pan ? "classe-divergente" : "pan-absent");
        const corps = initial?.corps(pan);
        const representationValide = (corps?.type === "SweptSolid" && corps.item === "IFCEXTRUDEDAREASOLID")
          || (corps?.type === "Tessellation" && corps.item === "IFCTRIANGULATEDFACESET");
        if (!representationValide) manque("representation", "representation-invalide");
        if (penteSource === null) manque("pente", "pente-absente");
        if (!retourParent || retour?.parent(objet) !== retourParent) perte("parent", "agregation-perdue");
        if (!objet) perte("globalId", retour?.ambigu(globalId) ? "identite-ambigue" : "pan-perdu");
        else if (objet.type !== "IFCSLAB") perte("classe", "classe-divergente");
        const type = enumDe(objet?.args[8]);
        const representation = retour?.corps(objet).type ?? null;
        if (!representation) perte("representation", "corps-absent");
        else if (representation !== corps?.type) perte("representation", "representation-transformee");
        if (type !== "ROOF") perte("type", "type-roof-perdu");
        const candidats = Object.values(m.racine.occurrences).filter(o => o.ifc?.globalId === globalId);
        const occurrence = candidats.length === 1 ? candidats[0] : undefined;
        const nv = occurrence?.niveau ? m.annotations?.niveaux?.[occurrence.niveau] : undefined;
        const relationSource = initial?.relation(pan) ?? null;
        const relationRetour = retour?.relation(objet) ?? null;
        // La contenance appartient au toit. Le maillage et le type restent ceux du pan.
        function lirePan() {
          if (!occurrence) return undefined;
          // Une relation rejetée invalide le groupe entier, y compris un pan
          // réémis isolément. Le repli direct est réservé à l'ancien export.
          if (doublon || refusLecture.length || refusEcrivain.length) return { ok: false as const, motif: "agregation-refusee" };
          const demande = { occurrenceId: occurrence.id, niveau: nv ?? null };
          if (!retourParent && !relationRetour && type !== "ROOF") {
            // Ancien export sans parent : garder le diagnostic des pertes et la mesure directe.
            return lecteur.lire({ ...demande, globalId, classe: "IfcSlab" });
          }
          const identite = lecteur.lireIdentite({ ...demande, globalId: toit, classe: "IfcRoof" });
          if (!identite.ok) return identite;
          const refus = (motif: string) => ({ ok: false as const, motif });
          if (!concordant || !objet || objet.type !== "IFCSLAB" || !retourParent ||
            retour?.parent(objet) !== retourParent || !relationSource || relationSource !== relationRetour) {
            return refus("agregation-non-concordante");
          }
          const lecture = relireStructure();
          const preuve = lecture.pansToiture?.find(p => p.pan === globalId);
          const niveau = texteDe(retour.niveau(retourParent)?.args[0]);
          if (!preuve?.roof || preuve.lien?.toit !== toit || preuve.lien.relation !== relationRetour
            || preuve.lien.etage !== niveau) return refus("agregation-non-attestee");
          const [mesh, autre] = lecture.objets.filter(o => o.globalId === globalId);
          const item = retour.corps(objet).item;
          const conforme = schema === "IFC2X3"
            ? representation === "SurfaceModel" && item === "IFCSHELLBASEDSURFACEMODEL"
            : representation === "Tessellation" && item === "IFCTRIANGULATEDFACESET";
          if (!conforme || lecture.echelle !== 1 || !mesh || autre || mesh.classe !== "IfcSlab" || mesh.etage !== niveau
            || !mesh.positions.every(Number.isFinite) || mesh.positions.length % 3
            || mesh.triangles.some(i => !Number.isInteger(i) || i < 0 || i >= mesh.positions.length / 3)) {
            return refus("corps-ifc-non-concordant");
          }
          return { ok: true as const, niveauId: identite.niveauId, corps: mesh };
        }
        const lecture = lirePan();
        if (!lecture) perte("occurrence", candidats.length ? "identite-ambigue" : "occurrence-absente");
        else if (!lecture.ok) perte("lecture", lecture.motif);
        const niveauConserve = !!nv && nv.altitude === altitude
          && Object.values(m.annotations?.niveaux ?? {}).filter(n => n.altitude === altitude).length === 1;
        if (!niveauConserve) perte("niveau", nv?.altitude === altitude ? "niveau-ambigu" : "altitude-divergente");
        const mesure = concordant && parentValide && niveauValide && niveauConserve && lie && classeValide
          && representationValide && lecture?.ok ? mesurerDessus(lecture.corps) : null;
        // Borne d'aire au premier ordre : déplacement d'un sommet au pas STEP × périmètre total.
        const tolerance = perimetre !== null && perimetre > 0 && Number.isFinite(perimetre)
          ? perimetre * PAS_COORDONNEE_IFC : null;
        const net = mesure && projection !== null && projection > 0 && tolerance !== null
          && Math.abs(mesure.projection - projection) <= tolerance;
        if (!mesure) perte("mesure", "face-non-attribuable");
        else if (!net) perte("surface", projection === null || tolerance === null ? "reference-absente" : "projection-divergente");
        if (mesure && corps?.evidement && projection !== null && tolerance !== null
          && mesure.projection > projection + tolerance) perte("surface", "evidement-perdu");
        if (mesure && pente !== null && Math.abs(mesure.pente - pente) > 1e-6) perte("pente", "pente-divergente");
        return { globalId, relationSource, relationRetour, classeSource: pan?.type ?? null, typeSource: enumDe(pan?.args[8]),
          parentSource: texteDe(initial?.parent(pan)?.args[0]), parentRetour: texteDe(retour?.parent(objet)?.args[0]),
          etageSource: lie ? texteDe(niveau?.args[0]) : null, etageRetour: texteDe(retour?.niveau(retourParent ?? objet)?.args[0]),
          globalIdRetour: texteDe(objet?.args[0]), classe: objet?.type ?? null, type,
          niveau: lecture?.ok ? lecture.niveauId : null, altitude: lecture?.ok ? nv?.altitude ?? null : null,
          representationSource: corps?.type ?? null, representation,
          penteSource, penteGeometrique: mesure?.pente ?? null, projectionLue: mesure?.projection ?? null,
          surface: net ? mesure.surface : null };
      });
      return { toit, usage, classeSource: parent?.type ?? null, niveauSource: texteDe(niveau?.args[0]), corpsParent,
        niveauRetour: texteDe(retour?.niveau(retourParent)?.args[0]), corpsRetour: retour?.corps(retourParent).type ?? null,
        parentRetour: texteDe(retourParent?.args[0]), classeRetour: retourParent?.type ?? null, pans: lignes };
    });
    return { schema, concordant, toitures, motifs };
  }
  return { contenu, relire };
}
