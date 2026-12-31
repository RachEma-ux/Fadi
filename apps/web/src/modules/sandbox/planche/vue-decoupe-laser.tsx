import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import {
  COULEURS_DECOUPE_DEFAUT, dxfContours, echelleProposeeDecoupe, svgContours, tailleDecoupeMm, tracesContours, type AnalyseDecoupe, type Point2, type TraceDecoupe,
} from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { SectionPliable } from "./section-pliable";
import "./vue-impression-relief.css";
import { useDecoupeStrates, type StratesLaser } from "./vue-decoupe-strates";
import "./vue-decoupe-laser.css";

/**
 * G21-b (visa du 22.12.2026) : découpe laser des contours d'une couche du site, vue du panneau Contrôle. Sections pliées,
 * dans l'ordre Couche, Plateau et échelle, Bilan, Références techniques ; l'aperçu (traits communs et bords créés par
 * l'emprise dans un trait distinct, légende, attribution) suit le Bilan. Avant tout contrôle, le Bilan dit « Non évalué »
 * et les exports sont inactifs avec leur raison. Un refus porte l'icône d'avertissement et vient en premier ; une couche
 * qui tient avec des contacts porte l'icône d'information, « Tient sur le plateau » en premier.
 *
 * E65 : « À découper » choisit entre les contours d'une couche et le relief en strates (`vue-decoupe-strates.tsx`). Les
 * deux gardent leur saisie et leur bilan quand on passe de l'un à l'autre ; plateau et échelle sont communs.
 */
export interface CoucheContexteK1 { readonly versionId: string; readonly empreinteVersion: string; readonly titre: string; readonly attribution: string | null }
type Controle = {
  readonly resultat: { readonly ok: true } | { readonly ok: false; readonly motif: string; readonly ouverts?: number; readonly total?: number; readonly invalides?: number };
  readonly analyse: Extract<AnalyseDecoupe, { ok: true }> | null;
  readonly couche: { readonly titre: string | null; readonly licence: string | null; readonly attribution: string | null; readonly nonDecoupes: number; readonly invalides: number } | null;
};
/** Ce que l'hôte (Planche.tsx, `decoupePourLaser`) fournit ; la vue n'importe rien du raccord GeoData. */
export interface DecoupeLaser {
  readonly couches: () => Promise<readonly CoucheContexteK1[]>;
  readonly empreinteDessin: string;
  readonly controler: (demande: { versionId: string; empreinteVersion: string; echelle: number; plateauMm: readonly [number, number]; largeurMinMm: number }, signal: AbortSignal) => Promise<Controle>;
  readonly exporter: (nom: string, contenu: string | Uint8Array, type: string) => void;
  /** Relief du document, à découper en strates ; `null` : aucun relief posé. */
  readonly strates: StratesLaser | null;
}
export type Champs = { readonly x: string; readonly y: string; readonly echelle: string; readonly largeur: string };
const CHAMPS = ["x", "y", "echelle", "largeur"] as const;

export const nombreSaisi = (s: string) => /^\d+(?:[.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(",", ".")) : NaN;
export const valide = (v: number) => Number.isFinite(v) && v >= 0.000001 && v <= 1_000_000;
/** Nombres d'interface écrits en fr-FR (espace insécable) ; le traducteur les convertit. */
export const nb = (v: number, decimales = 1) => v.toLocaleString("fr-FR", { maximumFractionDigits: decimales }).replace("-", "\u2212");

const nombreContacts = (c: { readonly traitsCommuns: number; readonly ponctuels: number; readonly chevauchements: number }) => c.traitsCommuns + c.ponctuels + c.chevauchements;

const REFUS: Partial<Record<string, CleMessage>> = {
  droits: "planche.impression.bilan.droits",
  site: "planche.impression.bilan.site",
  document: "planche.impression.bilan.document",
  "hors-contexte": "planche.decoupe.bilan.hors-contexte",
  volume: "planche.decoupe.bilan.volume",
  vide: "planche.decoupe.bilan.vide",
};

/** Ce qu'une façon de découper donne à la section : son résumé, son ton et son contenu. */
export interface VueDeDecoupe { readonly resume: string; readonly alerte: boolean; readonly information: boolean; readonly corps: ReactNode }

/** Export 3DM : la bibliothèque n'est chargée qu'ici ; un échec se dit et laisse les autres formats. */
export function useExport3dm(exporter: DecoupeLaser["exporter"]) {
  const [etat, setEtat] = useState<"" | "encours" | "echec">("");
  const lancer = async (nom: string, traces: readonly TraceDecoupe[], notes: string) => {
    setEtat("encours");
    try {
      const { ecrire3dm } = await import("./ecrire-3dm");
      exporter(nom, await ecrire3dm(traces, notes), "model/vnd.3dm");
      setEtat("");
    } catch { setEtat("echec"); }
  };
  return { enCours: etat === "encours", echec: etat === "echec", lancer };
}

/** `ouverture` change à chaque appel de la commande : la section « Découpe laser » s'ouvre et vient en haut du panneau. */
export function VueDecoupeLaser({ decoupe, ouverture }: { decoupe: DecoupeLaser; ouverture?: number }) {
  const [quoi, setQuoi] = useState<"couche" | "strates">("couche");
  const [champs, setChamps] = useState<Champs>({ x: "", y: "", echelle: "", largeur: "" });
  const couche = useDecoupeCouche(decoupe, champs, setChamps), strates = useDecoupeStrates(decoupe, champs, setChamps);
  const vue = quoi === "couche" ? couche : strates;
  return (
    <SectionPliable nom="decoupe-laser" titre={t("planche.decoupe.titre")} resultat={ouverture} defiler alerte={vue.alerte} information={vue.information}
      resume={<span className="planche-impression-ligne" data-decoupe-laser-resume="">{vue.resume}</span>}>
      <div className="planche-impression-relief planche-decoupe-laser" data-decoupe-laser={quoi}>
        <label className="planche-decoupe-quoi">{t("planche.decoupe.quoi")}{" "}
          <select data-decoupe-quoi value={quoi} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setQuoi(e.currentTarget.value === "strates" ? "strates" : "couche")}>
            <option value="couche">{t("planche.decoupe.quoi.couche")}</option>
            <option value="strates">{t("planche.decoupe.quoi.strates")}</option>
          </select></label>
        <Fragment key={quoi}>{vue.corps}</Fragment>
      </div>
    </SectionPliable>
  );
}

/** Plateau, échelle et largeur minimale : communs aux deux façons de découper. */
export function SectionPlateau({ champs, setChamps }: { champs: Champs; setChamps: (c: Champs) => void }) {
  const [x, y, echelle, largeur] = CHAMPS.map((k) => nombreSaisi(champs[k])) as [number, number, number, number];
  const ok = [x, y, echelle, largeur].every(valide);
  return <SectionPliable nom="decoupe-plateau" titre={t("planche.decoupe.parametres")} alerte={!ok}
    resume={<span className="planche-impression-ligne">{ok ? t("planche.decoupe.plateau.resume", { x: nb(x), y: nb(y), n: nb(echelle, 0), l: nb(largeur, 2) }) : t("planche.decoupe.plateau.a-saisir")}</span>}>
    {CHAMPS.map((k) => <label key={k}>{t(`planche.decoupe.${k}`)}{" "}
      <input data-decoupe-champ={k} inputMode="decimal" maxLength={18} value={champs[k]} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setChamps({ ...champs, [k]: e.target.value })} /></label>)}
  </SectionPliable>;
}

/** Contrôler, puis les trois exports et la raison quand ils sont inactifs. */
export function ActionsDecoupe({ controlable, onControler, exportable, refuse, enCours3dm, echec3dm, onExporter }: {
  controlable: boolean; onControler: () => void; exportable: boolean; refuse: boolean; enCours3dm: boolean; echec3dm: boolean; onExporter: (f: "svg" | "dxf" | "3dm") => void;
}) {
  return <>
    <div className="planche-impression-actions planche-decoupe-actions">
      <button type="button" data-decoupe-controler disabled={!controlable} onClick={onControler}>{t("planche.impression.controler")}</button>
      <span className="planche-decoupe-exports">
        {(["svg", "dxf", "3dm"] as const).map((f) => <button key={f} type="button" data-decoupe-exporter={f} disabled={!exportable || (f === "3dm" && enCours3dm)} onClick={() => onExporter(f)}>{t(`planche.decoupe.${f}`)}</button>)}
      </span>
    </div>
    {echec3dm && <p role="alert" data-decoupe-3dm-echec="">{t("planche.decoupe.3dm.echec")}</p>}
    {!exportable && <p className="inspecteur-aide" data-decoupe-raison="">{t(refuse ? "planche.decoupe.export.refus" : "planche.decoupe.export.avant")}</p>}
  </>;
}

function useDecoupeCouche(decoupe: DecoupeLaser, champs: Champs, setChamps: (c: Champs) => void): VueDeDecoupe {
  const [couches, setCouches] = useState<readonly CoucheContexteK1[] | null>(null);
  const [choix, setChoix] = useState("");
  const [etat, setEtat] = useState<{ cle: string; c: Controle } | null>(null);
  const trois = useExport3dm(decoupe.exporter);
  const [enCours, setEnCours] = useState(false);
  const arret = useRef<AbortController | null>(null);
  useEffect(() => {
    let vivant = true;
    decoupe.couches().then((l) => { if (vivant) { setCouches(l); setChoix((c) => c || (l[0] ? `${l[0].versionId} ${l[0].empreinteVersion}` : "")); } },
      () => { if (vivant) setCouches([]); });
    return () => { vivant = false; arret.current?.abort(); };
  }, [decoupe]);

  const [x, y, echelle, largeur] = CHAMPS.map((k) => nombreSaisi(champs[k])) as [number, number, number, number];
  const plateauOk = [x, y, echelle, largeur].every(valide);
  const couche = couches?.find((c) => `${c.versionId} ${c.empreinteVersion}` === choix) ?? null;
  const cle = JSON.stringify([choix, champs, decoupe.empreinteDessin]);
  const courant = etat?.cle === cle ? etat.c : null;
  const r = courant?.resultat, a = courant?.analyse ?? null, lue = courant?.couche ?? null;

  const controler = () => {
    if (!couche) return;
    arret.current?.abort();
    const ac = new AbortController();
    arret.current = ac;
    setEnCours(true);
    void decoupe.controler({ versionId: couche.versionId, empreinteVersion: couche.empreinteVersion, echelle, plateauMm: [x, y], largeurMinMm: largeur }, ac.signal).then(
      (c) => { if (!ac.signal.aborted) setEtat({ cle, c }); },
      () => { if (!ac.signal.aborted) setEtat({ cle, c: { resultat: { ok: false, motif: "document" }, analyse: null, couche: null } }); },
    ).finally(() => { if (arret.current === ac) setEnCours(false); });
  };

  const taille = a ? tailleDecoupeMm(a.empriseM, echelle) : null;
  const proposee = a && r && !r.ok && r.motif === "plateau" ? echelleProposeeDecoupe(a.empriseM, [x, y]) : null;
  const mm = (m: number) => nb(m * 1000 / echelle, 2);
  const infos = a && r?.ok ? [
    a.contacts === null ? t("planche.decoupe.bilan.contacts-non-evalues")
      : nombreContacts(a.contacts) > 0 ? t("planche.decoupe.bilan.contacts", { n: nb(nombreContacts(a.contacts), 0) }) : null,
    a.bordsCoupes > 0 ? t("planche.decoupe.bilan.bords", { n: nb(a.bordsCoupes, 0) }) : null,
    a.bandeM === null ? t("planche.decoupe.bilan.bandes-non-evaluees") : null,
  ].filter((v): v is string => v !== null) : [];
  const resumeBilan = enCours ? t("planche.impression.bilan.encours") : !r ? t("planche.decoupe.bilan.non-evalue")
    : r.ok ? [t("planche.decoupe.bilan.ok-court"), ...infos].join(" · ")
    : r.motif === "plateau" ? t("planche.decoupe.bilan.depasse", { n: nb(proposee ?? 0, 0) })
    : r.motif === "bande" && a?.bandeM != null ? t("planche.decoupe.bilan.bande", { mm: mm(a.bandeM) })
    : r.motif === "ouverts" ? t("planche.decoupe.bilan.ouverts", { n: nb(r.ouverts ?? 0, 0), total: nb(r.total ?? 0, 0) })
    : r.motif === "invalides" ? t("planche.decoupe.bilan.invalides", { n: nb(r.invalides ?? 0, 0) })
    : t(REFUS[r.motif] ?? "planche.impression.bilan.controle");
  const exportable = !!(r?.ok && a);
  const attribution = lue?.attribution ?? couche?.attribution ?? null;
  const exporter = (format: "svg" | "dxf" | "3dm") => {
    if (!a || !r?.ok) return;
    const source = attribution ?? t("planche.decoupe.source-inconnue");
    if (format === "svg") decoupe.exporter("contours-decoupe-mm.svg", svgContours(a.contours, echelle, source), "image/svg+xml");
    else if (format === "3dm") void trois.lancer("contours-decoupe-mm.3dm", tracesContours(a.contours, echelle), `Contours de découpe, 1:1, mm, échelle 1:${echelle}. Source : ${source}`);
    else decoupe.exporter("contours-decoupe-mm.dxf", dxfContours(a.contours, echelle, source), "application/dxf");
  };

  return { resume: resumeBilan, alerte: !!r && !r.ok, information: !!r?.ok && infos.length > 0, corps: (
    <>
      <SectionPliable nom="decoupe-couche" titre={t("planche.decoupe.couche")} alerte={couches !== null && couches.length === 0}
        resume={<span className="planche-impression-ligne">{couches === null ? t("planche.decoupe.couche.lecture")
          : !couche ? t("planche.decoupe.couche.aucune")
          : lue && a ? t("planche.decoupe.couche.resume", { titre: couche.titre, n: nb(a.exterieurs + a.interieurs, 0), k: nb(lue.nonDecoupes, 0) })
          : couche.titre}</span>}>
        {couches && couches.length > 0 && <label>{t("planche.decoupe.couche.champ")}{" "}
          <select data-decoupe-couche value={choix} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setChoix(e.currentTarget.value)}>
            {couches.map((c) => <option key={`${c.versionId} ${c.empreinteVersion}`} value={`${c.versionId} ${c.empreinteVersion}`} translate="no">{c.titre}</option>)}
          </select></label>}
        {lue && a && <p>{t("planche.decoupe.couche.detail", { e: nb(a.exterieurs, 0), i: nb(a.interieurs, 0), k: nb(lue.nonDecoupes, 0) })}</p>}
        {attribution && <p className="inspecteur-aide" data-decoupe-attribution="">{t("planche.decoupe.attribution", { source: attribution })}</p>}
      </SectionPliable>
      <SectionPlateau champs={champs} setChamps={setChamps} />
      <SectionPliable nom="decoupe-bilan" titre={t("planche.impression.bilan")} alerte={!!r && !r.ok} information={!!r?.ok && infos.length > 0}
        resultat={r ? cle + JSON.stringify(r) : undefined}
        resume={<span className="planche-impression-ligne" data-decoupe-bilan-resume="">{resumeBilan}</span>}>
        {a && <ApercuDecoupe a={a} attribution={attribution} />}
        {!r && <p className="inspecteur-aide">{t("planche.decoupe.bilan.non-evalue-aide")}</p>}
        {taille && <output data-decoupe-taille>{t("planche.decoupe.bilan.taille", { x: nb(taille[0]), y: nb(taille[1]) })}</output>}
        {a && <p data-decoupe-mesures="">{t("planche.decoupe.bilan.mesures", { cote: mm(a.plusPetitCoteM),
          bande: a.bandeM === null ? t("planche.decoupe.non-evaluee") : Number.isFinite(a.bandeM) ? `${mm(a.bandeM)} mm` : t("planche.decoupe.sans-objet") })}</p>}
        {a?.contacts && nombreContacts(a.contacts) > 0 && <p data-decoupe-contacts="">{t("planche.decoupe.bilan.contacts-detail", { c: nb(a.contacts.traitsCommuns, 0), p: nb(a.contacts.ponctuels, 0), v: nb(a.contacts.chevauchements, 0) })}</p>}
        {a && a.bordsCoupes > 0 && <p data-decoupe-bords="">{t("planche.decoupe.bilan.bords-detail", { n: nb(a.bordsCoupes, 0) })}</p>}
        {r && !r.ok && r.motif === "plateau" && <p className="inspecteur-aide">{t("planche.decoupe.bilan.proposition-aide")}</p>}
        {r && !r.ok && (r.motif === "ouverts" || r.motif === "invalides") && <p role="status">{t("planche.decoupe.bilan.ouverts-aide")}</p>}
        {r && !r.ok && r.motif === "bande" && <p className="inspecteur-aide">{t("planche.decoupe.bilan.bande-aide")}</p>}
        {r && !r.ok && r.motif === "droits" && <p role="alert">{t("planche.decoupe.bilan.droits-aide")}</p>}
      </SectionPliable>
      {couche && <SectionPliable nom="decoupe-references" titre={t("planche.impression.references")} resume={<span className="planche-impression-ligne">{t("planche.decoupe.references.resume")}</span>}>
        <code translate="no" className="planche-impression-reference">{couche.versionId} / {couche.empreinteVersion}</code>
      </SectionPliable>}
      <ActionsDecoupe controlable={plateauOk && !!couche && !enCours} onControler={controler} exportable={exportable} refuse={!!r} enCours3dm={trois.enCours} echec3dm={trois.echec} onExporter={exporter} />
    </>
  ) };
}

/** Aperçu des contours en mètres de la pièce : extérieurs et trous aux couleurs F22, traits communs et bords d'emprise distincts. */
function ApercuDecoupe({ a, attribution }: { a: NonNullable<Controle["analyse"]>; attribution: string | null }) {
  const [l, h] = a.empriseM;
  const m = Math.max(l, h) * 0.02;
  const pt = (p: Point2) => `${p.x} ${h - p.y}`;
  const seg = ([p, q]: readonly [Point2, Point2]) => `M${pt(p)} L${pt(q)}`;
  const trait = Math.max(l, h) / 250;
  return <figure className="planche-decoupe-apercu" data-decoupe-apercu="">
    <svg viewBox={`${-m} ${-m} ${l + 2 * m} ${h + 2 * m}`} role="img" aria-label={t("planche.decoupe.apercu")}>
      {a.contours.map((c, i) => <path key={i} d={`M${c.points.map(pt).join(" L")} Z`} fill="none"
        stroke={COULEURS_DECOUPE_DEFAUT[c.classe]} strokeWidth={trait} data-classe={c.classe} />)}
      {a.segmentsBords.length > 0 && <path className="planche-decoupe-bord" d={a.segmentsBords.map(seg).join(" ")} fill="none" strokeWidth={trait * 2.5} strokeDasharray={`${trait * 4} ${trait * 3}`} />}
      {a.segmentsCommuns.length > 0 && <path className="planche-decoupe-commun" d={a.segmentsCommuns.map(seg).join(" ")} fill="none" strokeWidth={trait * 3} />}
    </svg>
    <figcaption>
      <ul className="planche-decoupe-legende">
        <li><svg viewBox="0 0 24 8" aria-hidden="true"><path d="M1 4h22" stroke={COULEURS_DECOUPE_DEFAUT.exterieure} strokeWidth="2" /></svg>{t("planche.decoupe.legende.exterieur")}</li>
        <li><svg viewBox="0 0 24 8" aria-hidden="true"><path d="M1 4h22" stroke={COULEURS_DECOUPE_DEFAUT.interieure} strokeWidth="2" /></svg>{t("planche.decoupe.legende.trou")}</li>
        <li><svg viewBox="0 0 24 8" aria-hidden="true"><path className="planche-decoupe-commun" d="M1 4h22" strokeWidth="4" /></svg>{t("planche.decoupe.legende.commun")}</li>
        <li><svg viewBox="0 0 24 8" aria-hidden="true"><path className="planche-decoupe-bord" d="M1 4h22" strokeWidth="3" strokeDasharray="4 3" /></svg>{t("planche.decoupe.legende.bord")}</li>
      </ul>
      {attribution && <p className="inspecteur-aide" data-decoupe-attribution-apercu="">{t("planche.decoupe.attribution", { source: attribution })}</p>}
    </figcaption>
  </figure>;
}
