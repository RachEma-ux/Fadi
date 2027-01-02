import { useEffect, useRef, useState } from "react";
import { COULEURS_DECOUPE_DEFAUT, dxfStrates, echelleProposeeDecoupe, svgStrates, tracesStrates, type ClasseTrace, type TraceDecoupe } from "@parcours/sandbox-planche-model";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { t, tn, type CleMessage } from "../messages";
import { SectionPliable } from "./section-pliable";
import { ActionsDecoupe, nb, nombreSaisi, SectionPlateau, useExport3dm, valide, type Champs, type DecoupeLaser, type VueDeDecoupe } from "./vue-decoupe-laser";

/**
 * E65 (visa du 25.12.2026) : relief du site découpé en strates d'une matière. Sections pliées, dans l'ordre Relief,
 * Matière et trait laser, Plateau et échelle, Bilan. Épaisseur et largeur du trait se mesurent et se saisissent : aucune
 * valeur proposée. Le Bilan montre une strate à la fois, avec la hauteur réelle d'une strate et l'altitude de celle montrée.
 */
type Analyse = {
  readonly strates: readonly { readonly numero: number; readonly traces: readonly TraceDecoupe[] }[];
  readonly tailleMm: readonly [number, number]; readonly empriseM: readonly [number, number];
  readonly epaisseurM: number; readonly altitudeBasM: number; readonly systemeVertical: string; readonly points: number;
  readonly piecesFines: { readonly nombre: number; readonly premiere: number } | null;
};
type Controle = {
  readonly resultat: { readonly ok: true } | { readonly ok: false; readonly motif: string; readonly manquants?: number; readonly total?: number; readonly nombre?: number; readonly max?: number };
  readonly analyse: Analyse | null;
};
/** Ce que l'hôte fournit pour le relief posé. */
export interface StratesLaser {
  readonly source: string | null;
  readonly points: number | null;
  readonly controler: (demande: { echelle: number; plateauMm: readonly [number, number]; epaisseurMm: number; traitMm: number; largeurMinMm: number }, signal: AbortSignal) => Promise<Controle>;
}

const REFUS: Partial<Record<string, CleMessage>> = {
  droits: "planche.impression.bilan.droits",
  site: "planche.impression.bilan.site",
  document: "planche.impression.bilan.document",
  terrain: "planche.impression.bilan.terrain",
};

export function useDecoupeStrates(decoupe: DecoupeLaser, champs: Champs, setChamps: (c: Champs) => void): VueDeDecoupe {
  const [matiere, setMatiere] = useState({ epaisseur: "", trait: "" });
  const [etat, setEtat] = useState<{ cle: string; c: Controle } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [montree, setMontree] = useState(0);
  const trois = useExport3dm(decoupe.exporter);
  const arret = useRef<AbortController | null>(null);
  useEffect(() => () => arret.current?.abort(), [decoupe]);

  const relief = decoupe.strates;
  const [x, y, echelle, largeur] = [champs.x, champs.y, champs.echelle, champs.largeur].map(nombreSaisi) as [number, number, number, number];
  const epaisseurMm = nombreSaisi(matiere.epaisseur), traitMm = nombreSaisi(matiere.trait);
  const matiereOk = valide(epaisseurMm) && valide(traitMm), plateauOk = [x, y, echelle, largeur].every(valide);
  const cle = JSON.stringify([champs, matiere, decoupe.empreinteDessin]);
  const courant = etat?.cle === cle ? etat.c : null;
  const r = courant?.resultat, a = courant?.analyse ?? null;
  const strate = a ? a.strates[Math.min(montree, a.strates.length - 1)]! : null;

  const controler = () => {
    if (!relief) return;
    arret.current?.abort();
    const ac = new AbortController();
    arret.current = ac;
    setEnCours(true);
    void relief.controler({ echelle, plateauMm: [x, y], epaisseurMm, traitMm, largeurMinMm: largeur }, ac.signal).then(
      (c) => { if (!ac.signal.aborted) { setMontree(0); setEtat({ cle, c }); } },
      () => { if (!ac.signal.aborted) setEtat({ cle, c: { resultat: { ok: false, motif: "controle" }, analyse: null } }); },
    ).finally(() => { if (arret.current === ac) setEnCours(false); });
  };

  const proposee = a && r && !r.ok && r.motif === "plateau" && x > traitMm && y > traitMm ? echelleProposeeDecoupe(a.empriseM, [x - traitMm, y - traitMm]) : null;
  const resume = enCours ? t("planche.impression.bilan.encours")
    : !relief ? t("planche.impression.bilan.terrain")
    : !matiereOk ? t("planche.decoupe.matiere-laser.a-saisir")
    : !r ? t("planche.decoupe.bilan.non-evalue")
    : r.ok ? t("planche.decoupe.strates.ok", { n: nb(a?.strates.length ?? 0, 0) })
    : r.motif === "plateau" ? (proposee === null ? t("planche.decoupe.strates.depasse-trait") : t("planche.decoupe.bilan.depasse", { n: nb(proposee, 0) }))
    : r.motif === "couverture" ? tn("planche.impression.relief.lacunes", r.manquants ?? 0, { manquants: nb(r.manquants ?? 0, 0), total: nb(r.total ?? 0, 0) })
    : r.motif === "nombre" ? t("planche.decoupe.strates.trop", { n: nb(r.nombre ?? 0, 0), max: nb(r.max ?? 0, 0) })
    : t(REFUS[r.motif] ?? "planche.impression.bilan.controle");
  const resumeBilan = enCours || r ? resume : t("planche.decoupe.bilan.non-evalue");
  const alerte = !relief || (!enCours && (!matiereOk || (!!r && !r.ok))), information = !!r?.ok && !!a?.piecesFines;
  const source = relief?.source ?? t("planche.decoupe.source-inconnue");
  const exporter = (format: "svg" | "dxf" | "3dm") => {
    if (!a || !r?.ok) return;
    const traces = tracesStrates(a.strates, [x, y], traitMm), nom = `relief-strates-mm.${format}`;
    if (format === "svg") decoupe.exporter(nom, svgStrates(traces, [x, y], echelle, source), "image/svg+xml");
    else if (format === "dxf") decoupe.exporter(nom, dxfStrates(traces, echelle, source), "application/dxf");
    else void trois.lancer(nom, traces, `Relief en strates, ${a.strates.length} plateaux côte à côte, 1:1, mm, échelle 1:${echelle}. Source : ${source}`);
  };

  return { resume, alerte, information, corps: <>
    <SectionPliable nom="decoupe-relief" titre={t("planche.impression.relief")} alerte={!relief}
      resume={<span className="planche-impression-ligne">{relief ? t("planche.impression.relief.conforme", { source: relief.source ?? t("planche.impression.relief.source-inconnue"), points: relief.points === null ? "-" : nb(relief.points, 0) }) : t("planche.impression.bilan.terrain")}</span>}>
      <p className="inspecteur-aide">{t(relief ? "planche.impression.relief.droits-aide" : "planche.decoupe.strates.sans-relief")}</p>
    </SectionPliable>
    <SectionPliable nom="decoupe-matiere" titre={t("planche.decoupe.matiere-laser")} alerte={!matiereOk}
      resume={<span className="planche-impression-ligne">{matiereOk ? t("planche.decoupe.matiere-laser.resume", { e: nb(epaisseurMm, 2), t: nb(traitMm, 3) }) : t("planche.decoupe.matiere-laser.a-saisir")}</span>}>
      {(["epaisseur", "trait"] as const).map((k) => <label key={k}>{t(`planche.decoupe.matiere-laser.${k}`)}{" "}
        <input data-decoupe-matiere={k} inputMode="decimal" maxLength={18} value={matiere[k]} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setMatiere({ ...matiere, [k]: e.target.value })} /></label>)}
      <p className="inspecteur-aide">{t("planche.decoupe.matiere-laser.aide")}</p>
    </SectionPliable>
    <SectionPlateau champs={champs} setChamps={setChamps} />
    <SectionPliable nom="decoupe-bilan" titre={t("planche.impression.bilan")} alerte={!!r && !r.ok} information={information} resultat={r ? cle + JSON.stringify(r) : undefined}
      resume={<span className="planche-impression-ligne" data-decoupe-bilan-resume="">{resumeBilan}</span>}>
      {!r && <p className="inspecteur-aide">{t("planche.decoupe.strates.non-evalue-aide")}</p>}
      {a && strate && <>
        <div className="planche-decoupe-pas">
          <button type="button" data-decoupe-strate="precedente" aria-label={t("planche.decoupe.strates.precedente")} title={t("planche.decoupe.strates.precedente")} disabled={strate.numero === 1} onClick={() => setMontree(strate.numero - 2)}><IconeSandbox nom="lecteurPrecedent" /></button>
          <strong aria-live="polite" data-decoupe-strate-montree={strate.numero}>{t("planche.decoupe.strates.montree", { k: nb(strate.numero, 0), n: nb(a.strates.length, 0) })}</strong>
          <button type="button" data-decoupe-strate="suivante" aria-label={t("planche.decoupe.strates.suivante")} title={t("planche.decoupe.strates.suivante")} disabled={strate.numero === a.strates.length} onClick={() => setMontree(strate.numero)}><IconeSandbox nom="lecteurSuivant" /></button>
        </div>
        <p data-decoupe-strate-altitude="">{t("planche.decoupe.strates.altitude", { bas: nb(a.altitudeBasM + (strate.numero - 1) * a.epaisseurM, 2), haut: nb(a.altitudeBasM + strate.numero * a.epaisseurM, 2), systeme: a.systemeVertical })}</p>
        <ApercuStrate traces={strate.traces} taille={a.tailleMm} trait={traitMm} source={source} />
        <output data-decoupe-taille>{t("planche.decoupe.strates.taille", { x: nb(a.tailleMm[0]), y: nb(a.tailleMm[1]), h: nb(a.strates.length * epaisseurMm, 2) })}</output>
        <p data-decoupe-strate-hauteur="">{t("planche.decoupe.strates.hauteur", { e: nb(epaisseurMm, 2), n: nb(echelle, 0), m: nb(a.epaisseurM, 3) })}</p>
        <p data-decoupe-trait="">{t("planche.decoupe.strates.trait", { t: nb(traitMm / 2, 4) })}</p>
        {a.piecesFines && <p data-decoupe-fines="">{t("planche.decoupe.strates.fines", { l: nb(largeur, 2), n: nb(a.piecesFines.nombre, 0), k: nb(a.piecesFines.premiere, 0) })}</p>}
        <p className="inspecteur-aide">{t("planche.decoupe.strates.fines-aide")}</p>
      </>}
      {proposee !== null && <p className="inspecteur-aide">{t("planche.decoupe.bilan.proposition-aide")}</p>}
      {r && !r.ok && r.motif === "nombre" && <p className="inspecteur-aide">{t("planche.decoupe.strates.trop-aide")}</p>}
      {r && !r.ok && r.motif === "couverture" && <p className="inspecteur-aide">{t("planche.decoupe.strates.lacunes-aide")}</p>}
      {r && !r.ok && r.motif === "droits" && <p role="alert">{t("planche.impression.bilan.droits-aide")}</p>}
    </SectionPliable>
    <ActionsDecoupe controlable={!!relief && matiereOk && plateauOk && !enCours} onControler={controler} exportable={!!(r?.ok && a)} refuse={!!r} enCours3dm={trois.enCours} echec3dm={trois.echec} onExporter={exporter} />
  </> };
}

const LEGENDE: readonly (readonly [ClasseTrace, CleMessage])[] = [["exterieure", "planche.decoupe.legende.exterieur"], ["interieure", "planche.decoupe.legende.trou"], ["gravure", "planche.decoupe.legende.gravure"]];

/** Une strate dans l'emprise du relief (tireté) : lignes coupées, déjà décalées, et place de la strate suivante. */
function ApercuStrate({ traces, taille: [l, h], trait, source }: { traces: readonly TraceDecoupe[]; taille: readonly [number, number]; trait: number; source: string }) {
  const m = Math.max(l, h) * 0.02 + trait, e = Math.max(l, h) / 250;
  return <figure className="planche-decoupe-apercu est-strate" data-decoupe-apercu="">
    <svg viewBox={`${-m} ${-m} ${l + 2 * m} ${h + 2 * m}`} role="img" aria-label={t("planche.decoupe.strates.apercu")}>
      <rect className="planche-decoupe-emprise" width={l} height={h} fill="none" strokeWidth={e / 2} strokeDasharray={`${e * 3} ${e * 3}`} />
      {traces.map((c, i) => <path key={i} d={`M${c.points.map((p) => `${p.x} ${h - p.y}`).join(" L")}${c.ferme ? " Z" : ""}`} fill="none" stroke={COULEURS_DECOUPE_DEFAUT[c.classe]} strokeWidth={e} data-classe={c.classe} />)}
    </svg>
    <figcaption>
      <ul className="planche-decoupe-legende">
        {LEGENDE.map(([c, k]) => <li key={c}><svg viewBox="0 0 24 8" aria-hidden="true"><path d="M1 4h22" stroke={COULEURS_DECOUPE_DEFAUT[c]} strokeWidth="2" /></svg>{t(k)}</li>)}
      </ul>
      <p className="inspecteur-aide" data-decoupe-attribution-apercu="">{t("planche.decoupe.attribution", { source })}</p>
    </figcaption>
  </figure>;
}
