/**
 * Comparer deux reliefs, au point et dans la vue, avec leur couche : un MNT et un MNS donnent la hauteur au-dessus du sol
 * (GEO-245) ; deux jeux du même produit, dont deux versions mondiales, donnent leur écart (GWS-421, GWS-450). Section du
 * panneau Terrain, pliée par défaut ; rien n'est lu tant qu'elle ne l'a pas été une première fois. Deux références
 * verticales différentes ou non déclarées : rien de calculé, aucune conversion.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { CLASSES_ECART, CLASSES_HAUTEUR, COULEUR_SOUS_LE_SOL, PALETTE_ECART, PALETTE_HAUTEUR, refusComparaison, zoomMinimalHauteur, type ProduitTerrain } from "@parcours/geodata-model";
import { calculs, type Calcul } from "../calculs";
import { api, ErreurGeoData, type BilanHauteursRecu, type HauteurRecue, type JeuTerrainRecu, type SourceTerrainRecue } from "../client";
import type { AffichageTerrain } from "../carte/moteur";
import { formaterAltitude, formaterEcart, formaterHauteur, jeuPourVue, jeuxComparables, nombreFr, partFr, partiesResumeSource, texteReference } from "../terrain-ops";
import { langueNombres } from "../nombres-affiches";
import { SommairePliable } from "./SommairePliable";

type Emprise = readonly [number, number, number, number];
type Lecture<T> = { cle: string } & ({ etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "ok"; recu: T });
const message = (e: unknown) => (e instanceof ErreurGeoData || e instanceof Error ? e.message : String(e));

/** Lit `lire()` quand `cle` change (null : rien) ; une lecture dépassée est arrêtée et sa réponse ignorée, dès le rendu. */
function useLecture<T>(nom: string, cle: string | null, delai: number, lire: (signal: AbortSignal) => Promise<T>): Lecture<T> | null {
  const [recue, setRecue] = useState<Lecture<T> | null>(null);
  useEffect(() => {
    if (cle === null) return;
    let calcul: Calcul<T> | null = null;
    const minuterie = setTimeout(() => {
      calcul = calculs.lancer(`terrain.comparaison.${nom}`, lire);
      void calcul.issue.then((i) => {
        if (i.etat === "ok") setRecue({ cle, etat: "ok", recu: i.valeur });
        else if (i.etat === "erreur") setRecue({ cle, etat: "erreur", message: message(i.erreur) });
      });
    }, delai);
    return () => { clearTimeout(minuterie); calcul?.annuler(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, delai]);
  if (cle === null) return null;
  return recue?.cle === cle ? recue : { cle, etat: "chargement" };
}

/** État gardé par la page, comme celui du terrain : la couche survit à la fermeture du panneau. */
export function useComparaisonTerrain({ produit, jeux, jeu, vue, point }: { produit: ProduitTerrain; jeux: readonly JeuTerrainRecu[] | null; jeu: JeuTerrainRecu | null; vue: Emprise | null; point: readonly [number, number] | null }) {
  const [ouverte, setOuverte] = useState(false);
  const [couche, setCouche] = useState({ visible: false, opacite: 0.85 });
  /** Jeu choisi à la main ; sinon, l'autre produit au centre de la vue. */
  const [choix, choisir] = useState<string | null>(null);
  const active = ouverte || couche.visible;
  const autre: ProduitTerrain = produit === "MNT" ? "MNS" : "MNT";
  const autres = useLecture("jeux", active ? autre : null, 0, (signal) => api.terrainJeux(autre, null, signal).then((r) => r.jeux));
  const comparables = useMemo(() => (autres?.etat === "ok" && jeu ? jeuxComparables([...autres.recu, ...(jeux ?? [])], vue, jeu.versionId) : []), [autres, jeux, jeu, vue]);
  const second = useMemo(() => {
    const id = comparables.some((x) => x.versionId === choix) ? choix : jeuPourVue(comparables.filter((x) => x.produit === autre), vue, null);
    return comparables.find((x) => x.versionId === id) ?? null;
  }, [comparables, choix, autre, vue]);
  // Hauteur : toujours le MNT puis le MNS. Écart : le jeu affiché, puis celui qu'on lui compare.
  const mode = second && second.produit === produit ? "ecart" as const : "hauteur" as const;
  const inverse = mode === "hauteur" && produit === "MNS";
  const a = inverse ? second : jeu, b = inverse ? jeu : second;
  const refus = a && b ? refusComparaison(a.referenceVerticale, b.referenceVerticale) : null;
  const paire = active && a && b && !refus ? { a, b } : null;
  const ids = paire ? `${paire.a.versionId}/${paire.b.versionId}` : null;
  const bilan = useLecture<BilanHauteursRecu>("vue", ouverte && ids && vue ? `${ids}/${vue.join()}` : null, 400, (signal) => api.terrainHauteurs(paire!.a.versionId, paire!.b.versionId, vue!, signal));
  const auPoint = useLecture<HauteurRecue>("point", ids && point ? `${ids}/${point.join()}` : null, 0, (signal) => api.terrainHauteur(paire!.a.versionId, paire!.b.versionId, point![0], point![1], signal));
  const tuiles = !!paire && [paire.a, paire.b].every((x) => x.droits.tuiles === "autorise" && x.droits.calcul === "autorise");
  const zoomMinimal = paire ? Math.max(vue ? zoomMinimalHauteur((vue[1] + vue[3]) / 2, paire.a.pas.metres, paire.b.pas.metres) : 0, paire.a.fondMondial?.zoomMinimal ?? 0, paire.b.fondMondial?.zoomMinimal ?? 0) : 0;
  const affichee = couche.visible && tuiles;
  const affichage = useMemo<AffichageTerrain["hauteur"]>(() => (affichee && paire ? {
    mnt: paire.a.versionId, mns: paire.b.versionId, opacite: couche.opacite, zoomMinimal,
    attribution: [paire.a, paire.b].map((x) => (x.etiquette ? `${x.attribution} — ${x.etiquette}` : x.attribution)).join(" · "),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  } : null), [affichee, ids, couche.opacite, zoomMinimal]);
  /** Texte de la bulle quand la couche est affichée : la hauteur ou l'écart, jamais l'altitude sous un autre nom. */
  const bulle = !affichee || !paire || !auPoint ? null : auPoint.etat === "chargement" ? "…"
    : auPoint.etat === "ok" && auPoint.recu.comparable ? (auPoint.recu.mode === "ecart" ? formaterEcart(auPoint.recu.ecart, paire.a, paire.b, langueNombres()) : formaterHauteur(auPoint.recu.hauteur, paire.a, paire.b, langueNombres())) : mode === "ecart" ? "non évalué" : "non évaluée";
  const ouvrir = useCallback((o: boolean) => setOuverte(o), []);
  return { ouverte, ouvrir, couche, setCouche, comparables, second, choisir, mode, a, b, refus, paire, bilan, auPoint, tuiles, zoomMinimal, affichage, bulle, autres };
}
export type EtatComparaison = ReturnType<typeof useComparaisonTerrain>;

/** Une valeur de la base n'est pas traduite ; « Non connue » et « non déclarée » le sont. */
const Valeur = ({ v, absent }: { v: string | null; absent: string }) => (v === null ? <>{absent}</> : <span translate="no">{v}</span>);

function TableauJeux({ mode, a, b }: { mode: EtatComparaison["mode"]; a: SourceTerrainRecue; b: SourceTerrainRecue }) {
  const deux = [a, b];
  return (
    <table className="gd-terrain-comparaison" data-gd-comparaison-jeux>
      <thead><tr><td />{mode === "ecart" ? <><th scope="col">Jeu affiché</th><th scope="col">Jeu comparé</th></> : <><th scope="col">MNT</th><th scope="col">MNS</th></>}</tr></thead>
      <tbody>
        <tr><th scope="row">Jeu de données</th>{deux.map((s) => <td key={s.versionId} translate="no">{s.titre}</td>)}</tr>
        <tr><th scope="row">Pas</th>{deux.map((s) => <td key={s.versionId}>{partiesResumeSource(s).pas}</td>)}</tr>
        <tr><th scope="row">Date des données</th>{deux.map((s) => <td key={s.versionId}><Valeur v={s.date} absent="Non connue" /></td>)}</tr>
        <tr><th scope="row">Référence verticale</th>{deux.map((s) => <td key={s.versionId}><Valeur v={s.referenceVerticale.statut === "declaree" ? texteReference(s.referenceVerticale) : null} absent="non déclarée" /></td>)}</tr>
      </tbody>
    </table>
  );
}

function LegendeHauteur() {
  return (
    <div className="gd-terrain-legende" data-gd-terrain-legende="hauteur">
      <div className="gd-terrain-classes" aria-hidden="true">{PALETTE_HAUTEUR.map((c) => <span key={c} style={{ background: c }} />)}</div>
      <div className="gd-terrain-graduations gd-terrain-bornes">{CLASSES_HAUTEUR.map((b, i) => <span key={b}>{i === CLASSES_HAUTEUR.length - 1 ? `${b} m et plus` : `${b} m`}</span>)}</div>
      <p className="gd-terrain-secteur-plat"><span aria-hidden="true" className="gd-terrain-teinte" style={{ background: COULEUR_SOUS_LE_SOL }} /><span>MNS sous le MNT, même de peu : écart gardé, à vérifier</span></p>
      <p className="gd-terrain-secteur-plat"><span aria-hidden="true" className="gd-terrain-teinte gd-terrain-hachure" /><span>Absent d'un des deux jeux : non évalué</span></p>
    </div>
  );
}

function LegendeEcart() {
  const noms = [`${-CLASSES_ECART[0]} m et plus en dessous`, `de ${-CLASSES_ECART[1]} à ${-CLASSES_ECART[0]} m en dessous`, `moins de ${CLASSES_ECART[2]} m d'écart`, `de ${CLASSES_ECART[2]} à ${CLASSES_ECART[3]} m au-dessus`, `${CLASSES_ECART[3]} m et plus au-dessus`];
  return (
    <div className="gd-terrain-legende" data-gd-terrain-legende="ecart">
      <p className="gd-discret">Jeu comparé, par rapport au jeu affiché</p>
      {PALETTE_ECART.map((c, i) => <p key={c} className="gd-terrain-secteur-plat"><span aria-hidden="true" className="gd-terrain-teinte" style={{ background: c }} /><span>{noms[i]}</span></p>)}
      <p className="gd-terrain-secteur-plat"><span aria-hidden="true" className="gd-terrain-teinte gd-terrain-hachure" /><span>Absent d'un des deux jeux : non évalué</span></p>
    </div>
  );
}

function BilanVue({ bilan, a, b: compare }: { bilan: EtatComparaison["bilan"]; a: JeuTerrainRecu; b: JeuTerrainRecu }) {
  if (!bilan) return null;
  if (bilan.etat === "chargement") return <p className="gd-discret" role="status">Comparaison de la vue…</p>;
  if (bilan.etat === "erreur") return <p className="gd-alerte" role="status" data-gd-comparaison-erreur>{bilan.message}</p>;
  if (!bilan.recu.comparable) return null;
  if (!bilan.recu.bilan) return <p className="gd-discret" role="status" data-gd-comparaison-zoom>Zoomez davantage : la vue est trop grande pour être comparée au pas des jeux.</p>;
  if (bilan.recu.mode === "ecart") {
    const e = bilan.recu.bilan!;
    return (
      <table className="gd-terrain-comparaison" data-gd-comparaison-bilan="ecart">
        <caption>Dans la vue</caption>
        <tbody>
          <tr><th scope="row">Écart moyen</th><td>{formaterEcart(e.moyenne, a, compare)}</td></tr>
          <tr><th scope="row">Du plus bas au plus haut</th><td>{e.min === null ? "non évalué" : <><span>{formaterEcart(e.min, a, compare)}</span>{" / "}<span>{formaterEcart(e.max, a, compare)}</span></>}</td></tr>
          <tr><th scope="row">Zone comparée</th><td>{partFr(e.comparees, e.cellules)}</td></tr>
          <tr><th scope="row">Non évaluée</th><td>{partFr(e.cellules - e.comparees, e.cellules)}</td></tr>
        </tbody>
      </table>
    );
  }
  const h = bilan.recu.bilan!;
  return (
    <table className="gd-terrain-comparaison" data-gd-comparaison-bilan>
      <caption>Dans la vue</caption>
      <tbody>
        <tr><th scope="row">Plus grande hauteur</th><td data-gd-comparaison-max={h.max ?? ""}>{h.max === null && h.comparees > 0 ? "aucune au-dessus du sol" : formaterHauteur(h.max, a, compare)}</td></tr>
        <tr><th scope="row">Zone comparée</th><td>{partFr(h.comparees, h.cellules)}</td></tr>
        <tr><th scope="row">Non évaluée</th><td>{partFr(h.cellules - h.comparees, h.cellules)}</td></tr>
        <tr><th scope="row">MNS sous le MNT</th><td>{h.comparees ? partFr(h.sousLeSol, h.cellules) : "non évaluée"}</td></tr>
      </tbody>
    </table>
  );
}

export function ComparaisonTerrain({ c, zoom }: { c: EtatComparaison; zoom?: number | null }) {
  const { a, b, mode, paire, auPoint } = c;
  const nom = mode === "ecart" ? "Écart entre les deux jeux" : "Hauteur au-dessus du sol";
  const recu = auPoint?.etat === "ok" && auPoint.recu.comparable ? auPoint.recu : null;
  const pas = paire ? Math.max(paire.a.pas.metres, paire.b.pas.metres) : 0;
  return (
    <details className="gd-terrain-details" open={c.ouverte} onToggle={(e) => c.ouvrir(e.currentTarget.open)} data-gd-comparaison>
      <SommairePliable titre="Comparer deux reliefs" resume="Hauteur au-dessus du sol, ou écart entre deux jeux" />
      {c.autres?.etat === "chargement" && <p className="gd-discret" role="status">Chargement des jeux publiés…</p>}
      {c.autres?.etat === "erreur" && <p className="gd-alerte" role="alert">{c.autres.message}</p>}
      {c.comparables.length > 0 && (
        <label className="gd-champ"><span>Jeu à comparer</span>
          <select value={c.second?.versionId ?? ""} onChange={(e) => c.choisir(e.target.value)} data-gd-comparaison-choix>
            {!c.second && <option value="">Choisir un jeu</option>}
            {(["MNT", "MNS"] as const).map((p) => { const l = c.comparables.filter((x) => x.produit === p); return l.length > 0 && <optgroup key={p} label={p}>{l.map((x) => <option key={x.versionId} value={x.versionId} translate="no">{x.titre}</option>)}</optgroup>; })}
          </select>
        </label>
      )}
      {c.autres?.etat === "ok" && !(a && b) && <p className="gd-etat" role="status" data-gd-comparaison-absente>{c.comparables.length ? "Non évalué : aucun MNT et MNS ensemble au centre de la vue. Un autre jeu du même produit peut être comparé." : "Non évalué : aucun autre jeu publié au centre de la vue."}</p>}
      {a && b && <TableauJeux mode={mode} a={a} b={b} />}
      {c.refus && (
        <p className="gd-alerte" role="status" data-gd-comparaison-refus={c.refus}>
          {mode === "ecart" ? (c.refus === "references-differentes" ? "Écarts non évalués : les deux jeux n'ont pas la même référence verticale. Aucune conversion n'est faite sans correspondance déclarée."
            : "Écarts non évalués : la référence verticale d'un des deux jeux n'est pas déclarée.")
            : c.refus === "references-differentes" ? "Hauteurs non évaluées : les deux jeux n'ont pas la même référence verticale. Aucune conversion n'est faite sans correspondance déclarée."
            : "Hauteurs non évaluées : la référence verticale d'un des deux jeux n'est pas déclarée."}
        </p>
      )}
      {paire && (
        <>
          <div className="gd-terrain-couche" data-gd-terrain-couche="hauteur">
            <label className="gd-case"><input type="checkbox" checked={c.couche.visible && c.tuiles} disabled={!c.tuiles} onChange={() => c.setCouche({ ...c.couche, visible: !c.couche.visible })} data-gd-terrain-visible="hauteur" /><span>{nom}</span></label>
            <label className="gd-terrain-opacite"><span>Opacité</span>
              <input type="range" min={0} max={1} step={0.05} value={c.couche.opacite} disabled={!c.couche.visible} onChange={(e) => c.setCouche({ ...c.couche, opacite: Number(e.target.value) })} aria-label={mode === "ecart" ? "Opacité : Écart entre les deux jeux" : "Opacité : Hauteur au-dessus du sol"} data-gd-terrain-opacite="hauteur" />
            </label>
          </div>
          {!c.tuiles && <p className="gd-alerte">Affichage en tuiles non autorisé par les droits d'un des deux jeux.</p>}
          {c.affichage && zoom != null && zoom < c.zoomMinimal && <p className="gd-alerte" role="status" data-gd-comparaison-zoom-minimal>{mode === "ecart" ? `Zoomez davantage : l'écart s'affiche à partir du niveau de zoom ${c.zoomMinimal}.` : `Zoomez davantage : la hauteur s'affiche à partir du niveau de zoom ${c.zoomMinimal}.`}</p>}
          {c.affichage && (mode === "ecart" ? <LegendeEcart /> : <LegendeHauteur />)}
          {!auPoint ? <p className="gd-discret">Avec « Altitude au point », touchez la carte : les deux altitudes et leur écart s'affichent ici.</p>
            : auPoint.etat === "chargement" ? <p role="status">Lecture…</p>
            : auPoint.etat === "erreur" ? <p className="gd-alerte" role="alert">{auPoint.message}</p>
            : recu?.mode === "ecart" ? (
              <dl className="gd-terrain-trois" data-gd-comparaison-point={recu.ecart ?? ""}>
                <div><dt>Jeu affiché</dt><dd>{formaterAltitude(recu.depart, paire.a)}</dd></div>
                <div><dt>Jeu comparé</dt><dd>{formaterAltitude(recu.compare, paire.b)}</dd></div>
                <div><dt>Écart</dt><dd>{formaterEcart(recu.ecart, paire.a, paire.b)}</dd></div>
              </dl>
            ) : recu && (
              <dl className="gd-terrain-trois" data-gd-comparaison-point={recu.hauteur ?? ""}>
                <div><dt>MNT</dt><dd>{formaterAltitude(recu.mnt, paire.a)}</dd></div>
                <div><dt>MNS</dt><dd>{formaterAltitude(recu.mns, paire.b)}</dd></div>
                <div><dt>Hauteur</dt><dd>{formaterHauteur(recu.hauteur, paire.a, paire.b)}</dd></div>
              </dl>
            )}
          <BilanVue bilan={c.bilan} a={paire.a} b={paire.b} />
          <p className="gd-discret" data-gd-comparaison-pas>
            <span>{`Calcul au pas le plus grossier des deux, ${nombreFr(pas, pas < 1 ? 2 : 0)} m.`}</span>{" "}
            <span>{mode === "ecart" ? "Les deux jeux sont lus aux mêmes points d'une même grille. Un écart ne dit pas lequel des deux est juste." : "Une hauteur peut être un bâtiment, un arbre ou un engin : la comparaison ne le dit pas."}</span>
            {!(paire.a.date && paire.b.date) && <>{" "}<span>{mode === "ecart" ? "La date d'au moins un des deux jeux n'est pas connue." : paire.a.date ? "La date du MNS n'est pas connue." : paire.b.date ? "La date du MNT n'est pas connue." : "Les dates du MNT et du MNS ne sont pas connues."}</span></>}
          </p>
        </>
      )}
    </details>
  );
}
