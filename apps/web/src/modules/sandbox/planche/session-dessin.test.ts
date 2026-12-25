/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6) — côté navigateur : file d'envoi (une opération à la fois, la suivante
 * reportée sur ce que le serveur a enregistré), refus annoncé, annuler / rétablir ses seules opérations. Serveur simulé
 * avec la même règle de report que la route (`reporterOperation`).
 */
import { describe, expect, it } from "vitest";
import { aContenuSite, ajouterRectangle, appliquerDeltaPlanche, differencePlanche, marquerSiteImporte, modeleVide, modelePartage, modifierAnnotations, REGLAGES_DEFAUT, reporterOperation, suivreSiteImporte, v3, type DeltaPlanche, type Modele, type PlageRenumerotee, type PositionAnnoncee } from "@parcours/sandbox-planche-model";
import { suivrePressePapiers, suivreSelection } from "./presse-papiers-session";
import { ApiSessionsDessin, SuiviSession, couleursParticipants, estInvite, zeroAEnvoyer, operationAAnnulerSession, operationARetablirSession, type OperationSession } from "./session-dessin";

const rectangle = (m: Modele, x: number) => ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Serveur simulé : opérations dans l'ordre d'arrivée, report, conflit 409. */
function serveur(base: Modele) {
  const ops: OperationSession[] = [];
  const modeleA = (n: number) => ops.slice(0, n).reduce((m, o) => appliquerDeltaPlanche(m, o.delta), base);
  let attente: Promise<void> | null = null;
  const api = new ApiSessionsDessin(async (adresse, init) => {
    if (attente) await attente;
    const reponse = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status });
    if (init?.method === "POST" && adresse.endsWith("/operations")) {
      const c = JSON.parse(String(init.body)) as { baseSeq: number; delta: DeltaPlanche; libelle: string; annule?: number };
      const r = reporterOperation(modeleA(c.baseSeq), ops.slice(c.baseSeq).map((o) => o.delta), c.delta);
      if (!r.ok) return reponse(409, { error: "conflit", entrees: r.entrees, seq: ops.length });
      ops.push({ seq: ops.length + 1, auteurId: "moi", auteur: "Moi", libelle: c.libelle, delta: json(r.delta), annule: c.annule ?? null });
      return reponse(201, { seq: ops.length, delta: r.delta, rejoue: false });
    }
    const depuis = Number(new URL(adresse, "http://x").searchParams.get("depuis") ?? 0);
    return reponse(200, { session: {}, participants: [], droit: "dessine", operations: ops.slice(depuis) });
  });
  return {
    api,
    ops,
    /** Opération d'un autre, enregistrée directement. */
    autre: (delta: DeltaPlanche) => ops.push({ seq: ops.length + 1, auteurId: "lea", auteur: "Léa", libelle: "Rectangle", delta: json(delta), annule: null }),
    retenir: () => { let liberer!: () => void; attente = new Promise((r) => { liberer = r; }); return () => { attente = null; liberer(); }; },
  };
}

function suivi(base: Modele, s: ReturnType<typeof serveur>, position: PositionAnnoncee = null) {
  const dessins: Modele[] = [];
  const refus: string[] = [];
  const sv = new SuiviSession(s.api, "p1", "sd_1", base, [], { dessin: (m) => dessins.push(m), refus: (r) => refus.push(r.genre === "refus" ? r.code : r.genre), etat: () => {} }, position);
  return { sv, dessins, refus };
}
const attendre = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 1)); };

describe("dessiner à plusieurs — suivi de la session", () => {
  it("une opération faite pendant qu'une autre est en route part ensuite, reportée sur ce que le serveur a enregistré", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base);
    const { sv, dessins } = suivi(base, s);
    const liberer = s.retenir();
    const m1 = rectangle(base, 2);
    sv.operer("Rectangle", base, m1);
    // Pendant ce temps, Léa enregistre un rectangle ; puis une seconde opération est faite ici.
    s.autre(differencePlanche(base, rectangle(base, 9))!);
    const m2 = rectangle(m1, 5);
    sv.operer("Rectangle", m1, m2);
    liberer();
    await attendre(() => sv.enAttente === 0 && dessins.length > 0);
    expect(s.ops.map((o) => o.auteurId)).toEqual(["lea", "moi", "moi"]);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(4);
    expect(dessins.at(-1)).toBe(sv.dessin);
  });

  it("ce qui arrive pendant la relecture qui suit un envoi n'est pas perdu : dessin d'un autre affiché, opération faite ici envoyée", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base), lire = s.api.lire.bind(s.api);
    const { sv, dessins, refus } = suivi(base, s);
    const m1 = rectangle(base, 2);
    let lectures = 0;
    s.api.lire = async (...a: Parameters<typeof lire>) => {
      lectures += 1;
      // Le canal annonce l'opération d'ici avant qu'elle soit relue : une seconde relecture suit.
      if (lectures === 1) sv.annonce(1);
      const r = await lire(...a);
      if (lectures === 2) {
        s.autre(differencePlanche(m1, rectangle(m1, 9))!);
        sv.annonce(2);
        sv.operer("Rectangle", m1, rectangle(m1, 5));
      }
      return r;
    };
    sv.operer("Rectangle", base, m1);
    await attendre(() => s.ops.length === 3 && sv.seq === 3 && sv.enAttente === 0);
    expect(refus).toEqual([]);
    expect(s.ops.map((o) => o.auteurId)).toEqual(["moi", "lea", "moi"]);
    await attendre(() => Object.keys(dessins.at(-1)?.racine.faces ?? {}).length === 4);
    expect(Object.keys(dessins.at(-1)!.racine.faces)).toHaveLength(4);
  });

  it("annuler l'import d'un site retire ses objets, pas la mémoire du dessin", async () => {
    const base = json(rectangle(modeleVide(), 0)), s = serveur(base), { sv, dessins } = suivi(base, s);
    sv.operer("Importer", base, suivreSiteImporte(base, marquerSiteImporte(rectangle(base, 2))));
    await attendre(() => sv.enAttente === 0 && dessins.length > 0);
    expect(sv.annuler(sv.operations[0]!, "Annuler")).toBe(true);
    await attendre(() => sv.seq === 2);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(1);
    expect(aContenuSite(sv.dessin)).toBe(true);
  });

  it("conflit : annoncé, la file est vidée, rien n'est fusionné en silence", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base);
    const { sv, refus } = suivi(base, s);
    const face = Object.keys(base.racine.faces)[0]!;
    const { pousserTirer } = await import("@parcours/sandbox-planche-model");
    s.autre(differencePlanche(base, pousserTirer(base, face, 1).modele)!);
    sv.operer("Pousser", base, pousserTirer(base, face, 2).modele);
    await attendre(() => refus.length > 0);
    expect(refus).toEqual(["conflit"]);
    expect(sv.enAttente).toBe(0);
    expect(s.ops).toHaveLength(1);
  });

  it("création renumérotée par le serveur : l'édition en file suit les nouveaux numéros (codex PR #578)", async () => {
    const base = json(modeleVide());
    const s = serveur(base);
    const { sv, dessins, refus } = suivi(base, s);
    const liberer = s.retenir();
    // Léa crée d'abord ; ici, un rectangle puis le déplacement d'un de ses sommets, en file.
    s.autre(differencePlanche(base, rectangle(base, 9))!);
    const m1 = rectangle(base, 0);
    sv.operer("Rectangle", base, m1);
    const { deplacer } = await import("@parcours/sandbox-planche-model");
    const arete = Object.keys(m1.racine.aretes)[0]!;
    const m2 = deplacer(m1, [arete], v3(0, 0, 1)).modele;
    sv.operer("Déplacer", m1, m2);
    liberer();
    await attendre(() => sv.enAttente === 0 && dessins.length > 0);
    expect(refus).toEqual([]);
    expect(s.ops.map((o) => o.auteurId)).toEqual(["lea", "moi", "moi"]);
    // Le rectangle de Léa est intact ; l'arête déplacée est la sienne (renumérotée), montée de 1.
    const zs = Object.values(sv.dessin.racine.sommets).map((x) => x.position.z);
    expect(zs.filter((z) => Math.abs(z - 1) < 1e-9)).toHaveLength(2);
    expect(Object.values(sv.dessin.racine.sommets).filter((x) => x.position.x >= 9 && x.position.z !== 0)).toHaveLength(0);
  });

  it("la copie et la sélection d'un objet pas encore enregistré le suivent, jamais l'objet d'une autre personne au même numéro", async () => {
    const base = json(modeleVide());
    const s = serveur(base);
    const plages: PlageRenumerotee[] = [];
    const sv = new SuiviSession(s.api, "p1", "sd_1", base, [], { dessin: (_m, _n, r) => plages.push(...r), refus: () => {}, etat: () => {} }, null);
    const liberer = s.retenir();
    s.autre(differencePlanche(base, rectangle(base, 9))!);
    const m1 = rectangle(base, 0), m2 = rectangle(m1, 3);
    sv.operer("Rectangle", base, m1);
    sv.operer("Rectangle", m1, m2);
    const [f1, f2] = Object.keys(m2.racine.faces) as [string, string];
    const copie = { ids: [f2], dans: undefined, source: m2 };
    // Le même numéro est, dans le dessin enregistré, le rectangle de Léa.
    expect(Object.keys(sv.dessin.racine.faces)).toEqual([]);
    liberer();
    await attendre(() => sv.enAttente === 0 && plages.length > 1);
    expect(plages.every((p) => (p.decalage ?? 0) > 0)).toBe(true);
    const x = (m: Modele, face: string) => Math.min(...m.racine.faces[face]!.exterieur.map((id) => m.racine.sommets[id]!.position.x));
    expect(x(sv.dessin, f1)).toBe(9);
    const suivie = suivrePressePapiers(copie, plages);
    expect(suivie.ids).not.toEqual([f2]);
    expect(x(sv.dessin, suivie.ids[0]!)).toBe(3);
    expect(x(suivie.source, suivie.ids[0]!)).toBe(3);
    expect(suivreSelection([f1, f2], plages).map((id) => x(sv.dessin, id))).toEqual([0, 3]);
    // Une copie d'avant ces créations ne change pas.
    const ancienne = { ids: ["f1"], dans: undefined, source: base };
    expect(suivrePressePapiers(ancienne, plages)).toBe(ancienne);
    // Une fois le dessin posé, l'écran porte les nouveaux numéros : rien à suivre deux fois.
    expect(sv.prendreRenumerotees()).toEqual([]);
  });

  it("création refusée : sa copie se colle par son contenu, elle ne reste pas choisie", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base);
    const recues: PlageRenumerotee[] = [];
    const sv: SuiviSession = new SuiviSession(s.api, "p1", "sd_1", base, [], { dessin: () => {}, refus: () => recues.push(...sv.prendreRenumerotees()), etat: () => {} }, null);
    const face = Object.keys(base.racine.faces)[0]!;
    const { pousserTirer } = await import("@parcours/sandbox-planche-model");
    const liberer = s.retenir();
    // Léa et moi tirons la même face : la seconde opération est refusée, avec ce qu'elle créait.
    s.autre(differencePlanche(base, pousserTirer(base, face, 2).modele)!);
    const m1 = pousserTirer(base, face, 1).modele;
    sv.operer("Pousser", base, m1);
    liberer();
    await attendre(() => recues.length > 0);
    const neuve = Object.keys(m1.racine.faces).find((id) => !base.racine.faces[id])!;
    expect(suivreSelection([face, neuve], recues)).toEqual([face]);
    const copie = { ids: [neuve], dans: undefined, source: m1 };
    expect(suivrePressePapiers(copie, recues)).toEqual({ ...copie, autreDessin: true });
  });

  it("Annuler → Rétablir → Annuler, seul : chaque pas est accepté (codex PR #578)", async () => {
    const base = json(modeleVide());
    const s = serveur(base);
    const { sv, refus } = suivi(base, s);
    sv.operer("Rectangle", base, rectangle(base, 0));
    await attendre(() => s.ops.length === 1 && sv.enAttente === 0);
    const pas = async (o: OperationSession | null, n: number) => {
      expect(o).not.toBeNull();
      await attendre(() => sv.annuler(o!, "Annuler"));
      await attendre(() => s.ops.length === n && sv.seq === n && sv.enAttente === 0);
    };
    await pas(operationAAnnulerSession(sv.operations, "moi"), 2);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(0);
    await pas(operationARetablirSession(sv.operations, "moi"), 3);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(1);
    await pas(operationAAnnulerSession(sv.operations, "moi"), 4);
    expect(refus).toEqual([]);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(0);
  });

  it("annuler et rétablir ne visent que ses propres opérations", () => {
    const o = (seq: number, auteurId: string, annule: number | null = null): OperationSession => ({ seq, auteurId, auteur: auteurId, libelle: `op${seq}`, delta: {}, annule });
    const ops = [o(1, "moi"), o(2, "lea"), o(3, "moi"), o(4, "lea")];
    expect(operationAAnnulerSession(ops, "moi")?.seq).toBe(3);
    expect(operationARetablirSession(ops, "moi")).toBeNull();
    const apres = [...ops, o(5, "moi", 3)];
    expect(operationAAnnulerSession(apres, "moi")?.seq).toBe(1);
    expect(operationARetablirSession(apres, "moi")?.seq).toBe(5);
    // Rétablir (annuler l'annulation) : l'opération 3 est de nouveau la dernière à annuler.
    const retabli = [...apres, o(6, "moi", 5)];
    expect(operationAAnnulerSession(retabli, "moi")?.seq).toBe(3);
    expect(operationARetablirSession(retabli, "moi")).toBeNull();
    // Une opération nouvelle efface ce qu'on pouvait rétablir.
    expect(operationARetablirSession([...apres, o(6, "moi")], "moi")).toBeNull();
    expect(operationAAnnulerSession([o(1, "lea")], "moi")).toBeNull();
  });

  it("ce que l'hôte garde pour lui ne part ni à l'ouverture ni avec une opération", async () => {
    const fiche = (m: Modele, client: string, adresse: string) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), ficheProjet: { maitreOuvrage: client, adresse } }; }).modele;
    const corps: string[] = [];
    const ouverture = new ApiSessionsDessin(async (_a, init) => { corps.push(String(init?.body)); return new Response("{}", { status: 201 }); });
    const avant = fiche(modeleVide(), "Client", "ADRESSE-1");
    await ouverture.ouvrir("p1", { plancheId: "a", nom: "A", modele: avant, requestId: "r", zero: zeroAEnvoyer(null, null) });
    expect(corps[0]).toContain("Client");
    expect(corps[0]).not.toContain("ADRESSE");

    const base = json(modelePartage(avant, null)), s = serveur(base), { sv, refus } = suivi(base, s);
    sv.operer("Adresse", avant, fiche(avant, "Client", "ADRESSE-2")); // rien à transmettre : aucune opération
    sv.operer("Fiche", avant, fiche(avant, "Autre", "ADRESSE-2"));
    await attendre(() => sv.enAttente === 0 && s.ops.length > 0);
    expect(refus).toEqual([]);
    expect(s.ops.map((o) => o.libelle)).toEqual(["Fiche"]);
    expect(JSON.stringify(s.ops)).toContain("Autre");
    expect(JSON.stringify(s.ops)).not.toContain("ADRESSE");
  });

  it("hôte muet : l'ouverture dit « position non partagée », et une position posée ensuite ne part pas ; annoncée, elle part", async () => {
    const poser = (m: Modele, e: number) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), pointDeBase: { e, n: 2, systeme: "EPSG:26191", rotation: 0 } }; }).modele;
    const corps: { position: unknown }[] = [];
    const ouverture = new ApiSessionsDessin(async (_a, init) => { corps.push(JSON.parse(String(init?.body)) as { position: unknown }); return new Response("{}", { status: 201 }); });
    const vide = modifierAnnotations(modeleVide(), (a) => { a.reglages = REGLAGES_DEFAUT; }).modele, pose = poser(vide, 432109.5);
    for (const modele of [vide, pose]) await ouverture.ouvrir("p1", { plancheId: "a", nom: "A", modele, requestId: "r", zero: zeroAEnvoyer(null, null) });
    expect(corps.map((c) => c.position)).toEqual([null, "point"]);
    expect(JSON.stringify(corps[1])).toContain("432109.5");
    for (const [position, attendu] of [[null, []], ["point", ["Position"]]] as const) {
      const base = json(vide), s = serveur(base), { sv } = suivi(base, s, position);
      sv.operer("Position", vide, pose);
      sv.operer("Rectangle", pose, rectangle(pose, 0));
      await attendre(() => sv.enAttente === 0 && s.ops.some((o) => o.libelle === "Rectangle"));
      expect(s.ops.map((o) => o.libelle)).toEqual([...attendu, "Rectangle"]);
      expect(JSON.stringify(s.ops).includes("432109.5")).toBe(position !== null);
    }
  });

  it("un compte pas encore connu n'est pas pris pour l'hôte", () => {
    const session = { hoteId: "hote" } as Parameters<typeof estInvite>[0] extends infer S ? NonNullable<S> extends { session: infer F } ? F : never : never;
    expect(estInvite(null)).toBe(false);
    expect(estInvite({ moi: null, session })).toBe(true);
    expect(estInvite({ moi: "lea", session })).toBe(true);
    expect(estInvite({ moi: "hote", session })).toBe(false);
  });

  it("±0,00 envoyé : sans altitude, ni système ni statut (le serveur refuserait l'ouverture)", () => {
    expect(zeroAEnvoyer(null, { systemeVertical: "", statut: "estimee" })).toEqual({ altitude: null, systemeVertical: "", statut: null });
    expect(zeroAEnvoyer(0, { systemeVertical: "NGM", statut: "estimee" })).toEqual({ altitude: 0, systemeVertical: "NGM", statut: "estimee" });
    expect(zeroAEnvoyer(4, undefined)).toEqual({ altitude: 4, systemeVertical: "", statut: null });
  });

  it("couleurs : une par autre participant, la sienne exclue, stables dans l'ordre de la liste", () => {
    const c = couleursParticipants([{ userId: "hote" }, { userId: "moi" }, { userId: "lea" }], "moi");
    expect([...c.keys()]).toEqual(["hote", "lea"]);
    expect(c.get("hote")).not.toBe(c.get("lea"));
    expect([...c.values()].every((x) => x.startsWith("rgb("))).toBe(true);
  });
});
