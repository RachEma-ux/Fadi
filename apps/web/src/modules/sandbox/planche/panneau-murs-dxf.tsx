/**
 * Panneau « Murs depuis un DXF » (extension plomada, maquette M3 visée le 22.12.2026 ; décisions D-M3-1 à 4). Ouvert
 * depuis le menu Importer. Le fichier est lu ici, les calques sont cochés à la main (aucun n'est deviné), la recherche
 * tourne hors du fil principal et s'annule ; chaque proposition est acceptée ou écartée une à une, ou les restantes en un
 * pas (avec confirmation sur téléphone, et partout si des baies non qualifiées en font partie). Les champs de projet
 * (hauteur des murs, cotes des baies) s'ouvrent vides : un champ vide bloque la pose, avec son motif.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  exigencesPropositionDxf,
  lireNombreSaisi,
  MAX_ENTITES_DXF_MURS,
  MAX_ENTITES_LUES_DXF_MURS,
  MAX_OCTETS_DXF_MURS,
  poserPropositionDxf,
  propositionAvecEpaisseur,
  resumeCalquesDxf,
  UNITES_DXF_MURS,
  type Id,
  type LectureDxfMurs,
  type Modele,
  type PropositionDxf,
  type RefusLectureDxfMurs,
  type BaieDxf,
  type UniteDxfMurs,
  type Vec3,
} from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { calculerMursDxf, lireDxfHorsFil, type CalculDxf, type IssueDxf, type IssueLectureDxf, type TravailDxf } from "./murs-dxf-hors-fil";

const picto = (nom: string) => ({ source: "tabler", nom, teinte: "objets" }) as const;
const PICTO_FICHIER = picto("folder-open");
const PICTO_CHERCHER = picto("search");
const PICTO_ARRETER = picto("player-stop");
const PICTO_PRECEDENTE = picto("chevron-left");
const PICTO_SUIVANTE = picto("chevron-right");
const PICTO_ACCEPTER = picto("circle-check");
const PICTO_ECARTER = picto("x");
const PICTO_RESTANTES = picto("checks");

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export type EtatPropositionDxf = "accepte" | "ecarte" | "en-cours" | "a-venir";
export interface DessinPropositionsDxf {
  readonly acceptees: readonly (readonly Vec3[])[];
  readonly courante: readonly (readonly Vec3[])[];
  readonly baies: readonly (readonly Vec3[])[];
  readonly aVenir: readonly (readonly Vec3[])[];
}
export interface PropsPanneauMursDxf {
  readonly lecture: boolean;
  readonly modele: Modele;
  readonly separateur: "." | ",";
  /** Réglages de recherche repris des murs depuis un plan scanné (épaisseurs, longueur), tels que saisis. */
  readonly reglagesScan: { readonly epaisseurMin: string; readonly epaisseurMax: string; readonly longueur: string };
  readonly altitude: number;
  readonly niveau: Id | null;
  /** Applique un modèle en un pas d'historique. */
  readonly poser: (modele: Modele, libelle: string, message: string) => void;
  readonly montrer: (d: DessinPropositionsDxf | null) => void;
  readonly cadrer: (min: Vec3, max: Vec3) => void;
  readonly onFermer: () => void;
  /** Téléphone (largeur ≤ 720 px) : « Accepter les restantes » demande toujours confirmation. */
  readonly mobile: boolean;
}

/** Décisions dont l'acceptation est encore au modèle : un mur annulé (Annuler) remet sa proposition en attente. */
export function decisionsVivantes(decisions: Readonly<Record<string, "accepte" | "ecarte">>, murs: Readonly<Record<string, Id>>, m: Modele): Record<string, "accepte" | "ecarte"> {
  const poses = m.annotations?.murs ?? {};
  const r: Record<string, "accepte" | "ecarte"> = {};
  for (const [id, g] of Object.entries(decisions)) if (g === "ecarte" || (murs[id] !== undefined && poses[murs[id]!] !== undefined)) r[id] = g;
  return r;
}
/** Au-delà de ce nombre de calques, un champ filtre la liste par nom. */
export const SEUIL_RECHERCHE_CALQUES = 12;
/** Calques dont le nom contient le filtre (casse et accents ignorés). */
export function filtrerCalques<T extends { readonly nom: string }>(calques: readonly T[], filtre: string): readonly T[] {
  const plat = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const f = plat(filtre.trim());
  return f ? calques.filter((c) => plat(c.nom).includes(f)) : calques;
}
/** « Accepter les restantes » demande confirmation sur téléphone, et partout si une baie non qualifiée en fait partie. */
export function confirmationRestantes(restantes: readonly PropositionDxf[], mobile: boolean): boolean {
  return mobile || restantes.some((p) => p.baies.some((b) => b.genre === "non-qualifiee"));
}
/**
 * Proposition à montrer. Mur à plusieurs traits : l'épaisseur choisie et son axe, comme à la pose ; tant que rien n'est
 * choisi, toute la bande des traits possibles, pour ne laisser croire à aucun choix.
 */
export function propositionMontree(p: PropositionDxf, choix: number | undefined): PropositionDxf {
  const l = p.epaisseurs ?? [];
  if (l.length < 2) return p;
  if (choix !== undefined && l[choix]) return propositionAvecEpaisseur(p, l[choix]);
  const bas = Math.min(...l.map((x) => x.decalage - x.epaisseur / 2));
  const haut = Math.max(...l.map((x) => x.decalage + x.epaisseur / 2));
  return propositionAvecEpaisseur(p, { epaisseur: haut - bas, decalage: (haut + bas) / 2 });
}
/** Contour d'une proposition (et de ses baies) au sol, pour la vue. */
export function contourProposition(p: PropositionDxf, z: number, d0 = 0, d1 = p.longueur, largeur = p.epaisseur): Vec3[] {
  const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
  const ux = (p.b.x - p.a.x) / L;
  const uy = (p.b.y - p.a.y) / L;
  const nx = -uy * (largeur / 2);
  const ny = ux * (largeur / 2);
  const q = (d: number, s: number) => ({ x: p.a.x + ux * d + nx * s, y: p.a.y + uy * d + ny * s, z });
  return [q(d0, -1), q(d1, -1), q(d1, 1), q(d0, 1)];
}

/** Lit un fichier DXF ; la borne de taille est vérifiée avant toute lecture, la lecture se fait hors du fil principal. */
export async function lireFichierDxf(f: { readonly size: number; text(): Promise<string> }): Promise<{ readonly ok: false; readonly raison: "taille" } | TravailDxf<IssueLectureDxf>> {
  if (f.size > MAX_OCTETS_DXF_MURS) return { ok: false, raison: "taille" };
  return lireDxfHorsFil(await f.text());
}

type Saisie = "epaisseurMin" | "epaisseurMax" | "ecart" | "longueur" | "baieMax" | "hauteur" | "baieHauteur" | "baieAllege";
/** Saisies : épaisseurs, longueur et largeur de baie en m, écart en mm, hauteurs en m. */
const ECHELLES: Readonly<Record<Saisie, number>> = { epaisseurMin: 1, epaisseurMax: 1, ecart: 0.001, longueur: 1, baieMax: 1, hauteur: 1, baieHauteur: 1, baieAllege: 1 };
const CODES_BAIE_CONNUS = ["mur-absent", "mur-modifie", "largeur", "hauteur", "allege", "distance", "chevauchement", "trop-haute", "percement"];

export function PanneauMursDxf(p: PropsPanneauMursDxf) {
  const champFichier = useRef<HTMLInputElement>(null);
  const [fichier, setFichier] = useState<string | null>(null);
  const [lu, setLu] = useState<LectureDxfMurs | null>(null);
  const [refus, setRefus] = useState<RefusLectureDxfMurs | "trop-long" | "erreur" | null>(null);
  const [lecture, setLecture] = useState<TravailDxf<IssueLectureDxf> | null>(null);
  const [coches, setCoches] = useState<readonly string[]>([]);
  const [filtre, setFiltre] = useState("");
  const [unite, setUnite] = useState<UniteDxfMurs | "">("");
  const [saisies, setSaisies] = useState<Record<Saisie, string>>({
    epaisseurMin: p.reglagesScan.epaisseurMin,
    epaisseurMax: p.reglagesScan.epaisseurMax,
    longueur: p.reglagesScan.longueur,
    ecart: "",
    baieMax: "",
    hauteur: "",
    baieHauteur: "",
    baieAllege: "",
  });
  const [calcul, setCalcul] = useState<CalculDxf | null>(null);
  const [issue, setIssue] = useState<IssueDxf | null>(null);
  const [propositions, setPropositions] = useState<readonly PropositionDxf[] | null>(null);
  const [arcsPortes, setArcsPortes] = useState(0);
  const [decisions, setDecisions] = useState<Readonly<Record<string, "accepte" | "ecarte">>>({});
  const [murs, setMurs] = useState<Readonly<Record<string, Id>>>({});
  const [epaisseurs, setEpaisseurs] = useState<Readonly<Record<string, number>>>({});
  const [curseur, setCurseur] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const n = (x: number, d = 2) => x.toFixed(d).replace(".", p.separateur);
  const valeur = (k: Saisie) => {
    const v = lireNombreSaisi(saisies[k]);
    return v === null ? NaN : v * ECHELLES[k];
  };
  const resume = lu ? resumeCalquesDxf(lu, coches) : null;
  const metres = lu?.unite ? UNITES_DXF_MURS[lu.unite] : unite ? UNITES_DXF_MURS[unite] : NaN;
  const vivantes = decisionsVivantes(decisions, murs, p.modele);
  const attend = (x: PropositionDxf) => !vivantes[x.id];
  const restantes = (propositions ?? []).filter(attend);
  const courante = (() => {
    if (!propositions) return null;
    const c = propositions.find((x) => x.id === curseur);
    return c && attend(c) ? c : (propositions.find(attend) ?? null);
  })();
  const etat = (x: PropositionDxf): EtatPropositionDxf => vivantes[x.id] === "accepte" ? "accepte" : vivantes[x.id] === "ecarte" ? "ecarte" : x === courante ? "en-cours" : "a-venir";

  // Motif qui bloque la recherche (le premier manquant), sinon null.
  const motifRecherche: CleMessage | null = !lu ? "planche.murs-dxf.motif.fichier"
    : coches.length === 0 ? "planche.murs-dxf.motif.calques"
    : (resume?.entites ?? 0) > MAX_ENTITES_DXF_MURS ? "planche.murs-dxf.erreur.trop"
    : !Number.isFinite(metres) ? "planche.murs-dxf.motif.unite"
    : !(["epaisseurMin", "epaisseurMax", "ecart", "longueur", "baieMax"] as const).every((k) => Number.isFinite(valeur(k))) ? "planche.murs-dxf.motif.reglages"
    : null;
  // Motif qui bloque la pose d'une proposition : seulement ce qu'elle exige (allège s'il y a une fenêtre).
  const motifPose = (x: PropositionDxf | null): CleMessage | null => {
    if (!x) return null;
    const e = exigencesPropositionDxf(x);
    return !(valeur("hauteur") > 0) ? "planche.murs-dxf.motif.hauteur"
      : e.epaisseur && epaisseurs[x.id] === undefined ? "planche.murs-dxf.motif.epaisseur"
      : e.hauteurBaie && !(valeur("baieHauteur") > 0) ? "planche.murs-dxf.motif.baies"
      : e.allege && !(valeur("baieAllege") >= 0) ? "planche.murs-dxf.motif.allege"
      : null;
  };

  const lireFichier = async (f: File | undefined) => {
    if (!f) return;
    setFichier(f.name);
    annulerCalcul();
    lecture?.annuler();
    setPropositions(null);
    setIssue(null);
    setLu(null);
    setRefus(null);
    setCoches([]);
    setFiltre("");
    setUnite("");
    const r = await lireFichierDxf(f);
    if ("ok" in r) return setRefus(r.raison);
    setLecture(r);
    const x = await r.issue;
    setLecture((en) => (en === r ? null : en));
    if (!x) return;
    if (x.genre !== "fini") return setRefus(x.genre);
    if (!x.resultat.ok) return setRefus(x.resultat.raison);
    setLu(x.resultat.lecture);
  };
  function annulerCalcul() {
    calcul?.annuler();
    setCalcul(null);
  }
  const chercher = () => {
    if (!lu || motifRecherche) return;
    annulerCalcul();
    const c = calculerMursDxf(lu, coches, metres, { epaisseurMin: valeur("epaisseurMin"), epaisseurMax: valeur("epaisseurMax"), ecartMax: valeur("ecart"), longueurMin: valeur("longueur"), largeurBaieMax: valeur("baieMax") });
    setCalcul(c);
    setIssue(null);
    setPropositions(null);
    setDecisions({});
    setMurs({});
    setEpaisseurs({});
    setCurseur(null);
    setConfirmer(false);
    void c.issue.then((x) => {
      setCalcul((en) => (en === c ? null : en));
      if (!x) return;
      setIssue(x);
      if (x.genre === "fini" && x.resultat.ok) {
        setPropositions(x.resultat.propositions);
        setArcsPortes(x.resultat.arcsPortes);
      }
    });
  };
  useEffect(() => () => calcul?.annuler(), [calcul]);
  useEffect(() => () => lecture?.annuler(), [lecture]);

  const parametres = (x: PropositionDxf) => {
    const choix = epaisseurs[x.id];
    const allege = valeur("baieAllege");
    return {
      hauteur: valeur("hauteur"),
      baie: Number.isFinite(valeur("baieHauteur")) ? { hauteur: valeur("baieHauteur"), allege: Number.isFinite(allege) ? allege : null } : null,
      ...(choix !== undefined && x.epaisseurs?.[choix] ? { epaisseur: x.epaisseurs[choix]! } : {}),
      altitude: p.altitude,
      niveau: p.niveau,
    };
  };
  const numero = (x: PropositionDxf) => x.id.slice(1);
  const suite = (dec: Readonly<Record<string, string>>, apres: PropositionDxf): PropositionDxf | null => {
    const l = propositions ?? [];
    const i = l.indexOf(apres);
    return [...l.slice(i + 1), ...l.slice(0, i + 1)].find((x) => !dec[x.id]) ?? null;
  };
  const texteSuite = (x: PropositionDxf | null) => (x ? t("planche.murs-dxf.suivante-n", { n: numero(x) }) : t("planche.murs-dxf.fini"));
  const motifErreur = (r: { erreur: string; detail?: string }) => t(`planche.murs-dxf.erreur.pose.${r.erreur}` as CleMessage, { motif: motifBaie(r.detail ?? "") });
  const motifBaie = (code: string) => (CODES_BAIE_CONNUS.includes(code) ? t(`planche.murs-dxf.baie-refusee.${code}` as CleMessage) : code);
  /** Ce que la pose a laissé de côté : baies refusées (avec leur motif), portes au sens non évalué. */
  const reserves = (r: { refusees: readonly { genre: BaieDxf["genre"]; erreur: string }[]; sansSens: number }) => [
    ...r.refusees.map((b) => t("planche.murs-dxf.baie-refusee", { genre: t(`planche.murs-dxf.genre.${b.genre}` as CleMessage), motif: motifBaie(b.erreur) })),
    ...(r.sansSens ? [t("planche.murs-dxf.sans-sens", { n: String(r.sansSens) })] : []),
  ];
  const accepter = () => {
    const x = courante;
    if (!x || p.lecture || motifPose(x)) return;
    const r = poserPropositionDxf(p.modele, x, parametres(x));
    if (!r.ok) return setNote(motifErreur(r));
    const dec = { ...vivantes, [x.id]: "accepte" as const };
    const ensuite = suite(dec, x);
    p.poser(r.modele, t("planche.murs-dxf.operation"), [t("planche.murs-dxf.accepte", { n: numero(x) }), ...reserves(r), texteSuite(ensuite)].join(" · ") + ".");
    setDecisions(dec);
    setMurs({ ...murs, [x.id]: r.mur });
    setCurseur(ensuite?.id ?? null);
    setNote(null);
  };
  const ecarter = () => {
    const x = courante;
    if (!x) return;
    const dec = { ...vivantes, [x.id]: "ecarte" as const };
    const ensuite = suite(dec, x);
    setDecisions(dec);
    setCurseur(ensuite?.id ?? null);
    setNote(`${t("planche.murs-dxf.ecarte", { n: numero(x) })} · ${texteSuite(ensuite)}.`);
  };
  const deplacer = (sens: 1 | -1) => {
    if (!courante || !propositions) return;
    const l = restantes;
    const i = l.indexOf(courante);
    setCurseur(l[(i + sens + l.length) % l.length]?.id ?? null);
  };
  const motifRestantes = restantes.map((x) => motifPose(x)).find((m) => m !== null) ?? null;
  const accepterRestantes = (confirme: boolean) => {
    if (p.lecture || restantes.length === 0 || motifRestantes) return;
    if (!confirme && confirmationRestantes(restantes, p.mobile)) return setConfirmer(true);
    setConfirmer(false);
    // Un seul pas : tous les murs restants ; un mur refusé arrête tout (motif dit), une baie refusée est seulement signalée.
    let m = p.modele;
    const poses: Record<string, Id> = {};
    let baies = 0;
    const laisses: string[] = [];
    for (const x of restantes) {
      const r = poserPropositionDxf(m, x, parametres(x));
      if (!r.ok) return setNote(`${t("planche.murs-dxf.mur", { n: numero(x) })} : ${motifErreur(r)}`);
      m = r.modele;
      poses[x.id] = r.mur;
      baies += r.baies.length;
      for (const q of reserves(r)) laisses.push(`${t("planche.murs-dxf.mur", { n: numero(x) })} : ${q}`);
    }
    p.poser(m, t("planche.murs-dxf.operation-restantes"), [t("planche.murs-dxf.restantes-posees", { murs: String(restantes.length), baies: String(baies) }), ...laisses].join(" · "));
    setDecisions({ ...vivantes, ...Object.fromEntries(restantes.map((x) => [x.id, "accepte" as const])) });
    setMurs({ ...murs, ...poses });
    setCurseur(null);
    setNote(null);
  };

  // Propositions dessinées dans la vue ; la vue se cadre sur la proposition en cours.
  const dessin = useMemo((): DessinPropositionsDxf | null => {
    if (!propositions) return null;
    const z = p.altitude + 0.005;
    const d = { acceptees: [] as Vec3[][], courante: [] as Vec3[][], baies: [] as Vec3[][], aVenir: [] as Vec3[][] };
    for (const lue of propositions) {
      const e = etat(lue);
      const x = propositionMontree(lue, epaisseurs[lue.id]);
      const c = contourProposition(x, z);
      if (e === "accepte") d.acceptees.push(c);
      else if (e === "en-cours") {
        d.courante.push(c);
        for (const b of x.baies) d.baies.push(contourProposition(x, z, b.distance, b.distance + b.largeur, x.epaisseur * 1.4));
      } else if (e === "a-venir") d.aVenir.push(c);
    }
    return d;
  }, [propositions, vivantes, courante, epaisseurs, p.altitude]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    p.montrer(dessin);
  }, [dessin]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => p.montrer(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!courante) return;
    const c = contourProposition(propositionMontree(courante, epaisseurs[courante.id]), p.altitude);
    const xs = c.map((q) => q.x);
    const ys = c.map((q) => q.y);
    // Téléphone : la place libre est petite, le mur la remplit.
    const marge = p.mobile ? Math.max(courante.longueur * 0.05, 0.3) : Math.max(courante.longueur * 0.25, 1);
    p.cadrer({ x: Math.min(...xs) - marge, y: Math.min(...ys) - marge, z: p.altitude }, { x: Math.max(...xs) + marge, y: Math.max(...ys) + marge, z: p.altitude });
  }, [courante?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Les touches ne sont arrêtées que dans les champs : Ctrl+Z, Échap et les raccourcis de la Planche restent actifs.
  const champ = (k: Saisie, unite2: string) => (
    <label className="planche-debit-champ">
      <span>{t(`planche.murs-dxf.saisie.${k}` as CleMessage)}</span>
      <span className="planche-reduire-saisie">
        <input value={saisies[k]} inputMode="decimal" disabled={p.lecture} onKeyDown={arreter} onChange={(e) => setSaisies((s) => ({ ...s, [k]: e.target.value }))} data-planche-murs-dxf-saisie={k} /> {unite2}
      </span>
    </label>
  );
  const resumeVal = (k: Saisie, d: number, unite2: string, facteur = 1) => (Number.isFinite(valeur(k)) ? `${n(valeur(k) * facteur, d)} ${unite2}` : t("planche.murs-dxf.a-saisir"));
  const ignorees = resume?.ignorees;
  const ec = lu?.ecartees;
  const exige = courante ? exigencesPropositionDxf(courante) : null;
  const montree = courante ? propositionMontree(courante, epaisseurs[courante.id]) : null;
  const etatPanneau = lecture ? "lecture" : calcul ? "calcul" : refus ? "refuse" : !lu ? "fichier" : courante ? "pret" : propositions ? "fini" : "reglages";
  const visibles = lu ? filtrerCalques(lu.calques, filtre) : [];
  const texteBaie = (b: BaieDxf) =>
    b.genre === "porte"
      ? b.sens
        ? t("planche.murs-dxf.baie.porte-sens", { l: n(b.largeur), cote: t(`planche.murs-dxf.cote.${b.sens.cote}` as CleMessage), main: t(`planche.murs-dxf.cote.${b.sens.main}` as CleMessage) })
        : t("planche.murs-dxf.baie.porte-sans-sens", { l: n(b.largeur) })
      : t(`planche.murs-dxf.baie.${b.genre}` as CleMessage, { l: n(b.largeur) });

  return (
    <div className="planche-controle planche-scinder planche-murs-dxf" data-planche-murs-dxf={etatPanneau}>
      <div className="planche-debit-barre">
        <button type="button" disabled={p.lecture || !!lecture} onClick={() => champFichier.current?.click()} data-planche-murs-dxf-fichier>
          <Pictogramme picto={PICTO_FICHIER} /> {t("planche.murs-dxf.choisir")}
        </button>
        <input ref={champFichier} type="file" accept=".dxf,application/dxf,image/vnd.dxf" hidden aria-label={t("planche.murs-dxf.choisir")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void lireFichier(f); }} />
        {fichier && <span className="inspecteur-aide" translate="no" data-planche-murs-dxf-nom>{fichier}{lu?.unite ? ` · ${lu.unite}` : ""}</span>}
      </div>
      {lecture && (
        <div className="planche-debit-barre">
          <span role="status" data-planche-murs-dxf-lecture>{t("planche.murs-dxf.lecture")}</span>
          <button type="button" onClick={() => { lecture.annuler(); setLecture(null); setFichier(null); }} data-planche-murs-dxf-arreter-lecture>
            <Pictogramme picto={PICTO_ARRETER} /> {t("planche.murs-dxf.arreter")}
          </button>
        </div>
      )}
      {refus && <p role="alert" data-planche-murs-dxf-refus={refus}>{t(`planche.murs-dxf.refus.${refus}` as CleMessage, { n: String(MAX_OCTETS_DXF_MURS / 1024 / 1024), max: String(MAX_ENTITES_LUES_DXF_MURS) })}</p>}
      {lu && (
        <>
          <details data-planche-murs-dxf-section="calques">
            <summary>{t(coches.length < 2 ? "planche.murs-dxf.calques.resume.un" : "planche.murs-dxf.calques.resume", { n: String(coches.length), total: String(lu.calques.length) })}</summary>
            {lu.calques.length > SEUIL_RECHERCHE_CALQUES && (
              <label className="planche-debit-champ">
                <span>{t("planche.murs-dxf.calques.filtre")}</span>
                <input type="search" value={filtre} onKeyDown={arreter} onChange={(e) => setFiltre(e.target.value)} data-planche-murs-dxf-filtre />
              </label>
            )}
            <ul className="planche-murs-dxf-calques">
              {visibles.map((c) => (
                <li key={c.nom}>
                  <label className="planche-murs-dxf-calque">
                    <input type="checkbox" checked={coches.includes(c.nom)} disabled={p.lecture} onKeyDown={arreter} onChange={(e) => setCoches((l) => (e.target.checked ? [...l, c.nom] : l.filter((x) => x !== c.nom)))} data-planche-murs-dxf-calque={c.nom} />
                    <span className="planche-murs-dxf-calque-nom" translate="no">{c.nom}</span>
                    <span className="planche-murs-dxf-calque-nombre">{c.segments + c.arcs + c.textes + c.blocs + c.autres}</span>
                  </label>
                </li>
              ))}
            </ul>
          </details>
          {ignorees && coches.length > 0 && (
            <p className="inspecteur-aide" data-planche-murs-dxf-ignorees>
              {t("planche.murs-dxf.ignorees", { arcs: String(Math.max(0, ignorees.arcs - (propositions ? arcsPortes : 0))), textes: String(ignorees.textes), blocs: String(ignorees.blocs), autres: String(ignorees.autres) })}
              {propositions && arcsPortes > 0 ? ` ${t("planche.murs-dxf.arcs-portes", { n: String(arcsPortes) })}` : ""}
            </p>
          )}
          {ec && ec.papier + ec.invisibles + ec.incompletes + ec.horsPlan > 0 && (
            <p className="inspecteur-aide" data-planche-murs-dxf-ecartees>
              {t("planche.murs-dxf.ecartees", { papier: String(ec.papier), invisibles: String(ec.invisibles), incompletes: String(ec.incompletes), horsPlan: String(ec.horsPlan) })}
            </p>
          )}
          <details data-planche-murs-dxf-section="recherche">
            <summary>
              {t("planche.murs-dxf.recherche.resume", {
                min: resumeVal("epaisseurMin", 0, "cm", 100), max: resumeVal("epaisseurMax", 0, "cm", 100), ecart: resumeVal("ecart", 0, "mm", 1000), baie: resumeVal("baieMax", 2, "m"),
              })}
            </summary>
            {!lu.unite && (
              <label className="planche-debit-champ">
                <span>{t("planche.murs-dxf.unite")}</span>
                <select value={unite} disabled={p.lecture} onKeyDown={arreter} onChange={(e) => setUnite(e.target.value as UniteDxfMurs | "")} data-planche-murs-dxf-unite>
                  <option value="">{t("planche.murs-dxf.unite.choisir")}</option>
                  {(["m", "cm", "mm"] as const).map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </label>
            )}
            <div className="planche-debit-reglages">
              {champ("epaisseurMin", "m")}
              {champ("epaisseurMax", "m")}
              {champ("ecart", "mm")}
              {champ("longueur", "m")}
              {champ("baieMax", "m")}
            </div>
          </details>
          <details data-planche-murs-dxf-section="pose">
            <summary>{t("planche.murs-dxf.pose.resume", { h: resumeVal("hauteur", 2, "m") })}</summary>
            <div className="planche-debit-reglages">
              {champ("hauteur", "m")}
              {champ("baieHauteur", "m")}
              {champ("baieAllege", "m")}
            </div>
          </details>
          <div className="planche-debit-barre">
            {calcul ? (
              <button type="button" onClick={annulerCalcul} data-planche-murs-dxf-arreter>
                <Pictogramme picto={PICTO_ARRETER} /> {t("planche.murs-dxf.arreter")}
              </button>
            ) : (
              <button type="button" className="est-principal" disabled={p.lecture || !!motifRecherche} title={motifRecherche ? t(motifRecherche) : undefined} onClick={chercher} data-planche-murs-dxf-chercher>
                <Pictogramme picto={PICTO_CHERCHER} /> {t("planche.murs-dxf.chercher")}
              </button>
            )}
          </div>
          {motifRecherche && !calcul && <p className="inspecteur-aide" data-planche-murs-dxf-motif>{t(motifRecherche, { n: String(MAX_ENTITES_DXF_MURS) })}</p>}
          {calcul && <p role="status" data-planche-murs-dxf-calcul>{t("planche.murs-dxf.calcul")}</p>}
          {issue && issue.genre !== "fini" && <p role="alert" data-planche-murs-dxf-erreur={issue.genre}>{t(`planche.murs-dxf.erreur.${issue.genre}` as CleMessage)}</p>}
          {issue?.genre === "fini" && !issue.resultat.ok && <p role="alert" data-planche-murs-dxf-erreur={issue.resultat.erreur}>{t(`planche.murs-dxf.erreur.${issue.resultat.erreur}` as CleMessage, { n: String(MAX_ENTITES_DXF_MURS) })}</p>}
        </>
      )}
      {propositions && (
        <div data-planche-murs-dxf-propositions={propositions.length}>
          <p role="status" data-planche-murs-dxf-compte>
            {t("planche.murs-dxf.compte", { proposes: String(propositions.length), acceptes: String(Object.values(vivantes).filter((g) => g === "accepte").length), ecartes: String(Object.values(vivantes).filter((g) => g === "ecarte").length) })}
          </p>
          {courante && montree && (
            <p data-planche-murs-dxf-courante={courante.id} data-planche-murs-dxf-axe={`${montree.a.x} ${montree.a.y} ${montree.b.x} ${montree.b.y} ${p.altitude}`}>
              {t("planche.murs-dxf.courante", { n: numero(courante), total: String(propositions.length), e: exige?.epaisseur && epaisseurs[courante.id] === undefined ? t("planche.murs-dxf.epaisseur-a-choisir") : `${n(montree.epaisseur * 100, 1)} cm`, l: n(courante.longueur), ecart: String(Math.round(courante.ecart * 1000)) })}
              {courante.baies.map((b, i) => (
                <span key={i} data-planche-murs-dxf-baie={b.genre} data-planche-murs-dxf-sens={b.genre === "porte" ? (b.sens ? `${b.sens.cote}-${b.sens.main}` : "non-evalue") : undefined}>
                  {" + "}
                  {texteBaie(b)}
                </span>
              ))}
            </p>
          )}
          {courante && exige?.epaisseur && (
            <label className="planche-debit-champ">
              <span>{t("planche.murs-dxf.epaisseur-choix")}</span>
              <select value={epaisseurs[courante.id] ?? ""} disabled={p.lecture} onKeyDown={arreter} onChange={(e) => setEpaisseurs((s) => { const r = { ...s }; if (e.target.value === "") delete r[courante.id]; else r[courante.id] = Number(e.target.value); return r; })} data-planche-murs-dxf-epaisseur>
                <option value="">{t("planche.murs-dxf.a-choisir")}</option>
                {courante.epaisseurs!.map((x, i) => <option key={i} value={i}>{`${n(x.epaisseur * 100, 1)} cm`}</option>)}
              </select>
            </label>
          )}
          {courante && motifPose(courante) && <p className="inspecteur-aide" data-planche-murs-dxf-motif-pose={motifPose(courante)!}>{t(motifPose(courante)!)}</p>}
          <div className="planche-debit-barre planche-murs-dxf-decision">
            <button type="button" disabled={restantes.length < 2} aria-label={t("planche.murs-dxf.precedente")} title={t("planche.murs-dxf.precedente")} onClick={() => deplacer(-1)} data-planche-murs-dxf-precedente>
              <Pictogramme picto={PICTO_PRECEDENTE} />
            </button>
            <button type="button" disabled={!courante} onClick={ecarter} data-planche-murs-dxf-ecarter>
              <Pictogramme picto={PICTO_ECARTER} /> {t("planche.murs-dxf.ecarter")}
            </button>
            <button type="button" className="est-principal" disabled={!courante || p.lecture || !!motifPose(courante)} onClick={accepter} data-planche-murs-dxf-accepter>
              <Pictogramme picto={PICTO_ACCEPTER} /> {t("planche.murs-dxf.accepter")}
            </button>
            <button type="button" disabled={restantes.length < 2} aria-label={t("planche.murs-dxf.suivante")} title={t("planche.murs-dxf.suivante")} onClick={() => deplacer(1)} data-planche-murs-dxf-suivante>
              <Pictogramme picto={PICTO_SUIVANTE} />
            </button>
          </div>
          {restantes.length > 1 && (
            <div className="planche-debit-barre">
              <button type="button" disabled={p.lecture || !!motifRestantes} title={motifRestantes ? t(motifRestantes) : undefined} onClick={() => accepterRestantes(false)} data-planche-murs-dxf-restantes>
                <Pictogramme picto={PICTO_RESTANTES} /> {t("planche.murs-dxf.restantes", { n: String(restantes.length) })}
              </button>
            </div>
          )}
          {restantes.length > 1 && motifRestantes && <p className="inspecteur-aide" data-planche-murs-dxf-motif-restantes>{t("planche.murs-dxf.motif.restantes", { motif: t(motifRestantes) })}</p>}
          {confirmer && (
            <div role="alertdialog" aria-labelledby="planche-murs-dxf-confirmer" data-planche-murs-dxf-confirmer>
              <p id="planche-murs-dxf-confirmer">
                {t("planche.murs-dxf.confirmer", { n: String(restantes.length), baies: String(restantes.reduce((s, x) => s + x.baies.length, 0)), nq: String(restantes.reduce((s, x) => s + x.baies.filter((b) => b.genre === "non-qualifiee").length, 0)) })}
              </p>
              <div className="planche-debit-barre">
                <button type="button" className="est-principal" onClick={() => accepterRestantes(true)} data-planche-murs-dxf-confirmer-oui>
                  <Pictogramme picto={PICTO_RESTANTES} /> {t("planche.murs-dxf.confirmer.oui")}
                </button>
                <button type="button" onClick={() => setConfirmer(false)} data-planche-murs-dxf-confirmer-non>
                  <Pictogramme picto={PICTO_ECARTER} /> {t("planche.murs-dxf.confirmer.non")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {note && <p role="status" data-planche-murs-dxf-note>{note}</p>}
    </div>
  );
}
