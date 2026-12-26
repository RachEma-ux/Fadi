/**
 * Comparer le MNT et le MNS (GEO-245) : hauteur au-dessus du sol, au point et dans la vue, avec sa couche. Section du
 * panneau Terrain, pliée par défaut ; rien n'est lu tant qu'elle ne l'a pas été une première fois. Deux références
 * verticales différentes ou non déclarées : aucune hauteur, aucune conversion.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { CLASSES_HAUTEUR, COULEUR_SOUS_LE_SOL, PALETTE_HAUTEUR, refusComparaison, zoomMinimalHauteur, type ProduitTerrain } from "@parcours/geodata-model";
import { api, ErreurGeoData, type BilanHauteursRecu, type HauteurRecue, type JeuTerrainRecu, type SourceTerrainRecue } from "../client";
import type { AffichageTerrain } from "../carte/moteur";
import { formaterAltitude, formaterHauteur, jeuPourVue, nombreFr, partFr, partiesResumeSource, texteReference } from "../terrain-ops";
import { langueNombres } from "../nombres-affiches";
import { SommairePliable } from "./SommairePliable";

type Emprise = readonly [number, number, number, number];
type Lecture<T> = { cle: string } & ({ etat: "chargement" } | { etat: "erreur"; message: string } | { etat: "ok"; recu: T });
const message = (e: unknown) => (e instanceof ErreurGeoData || e instanceof Error ? e.message : String(e));

/** Lit `lire()` quand `cle` change (null : rien) ; une lecture dépassée est arrêtée et sa réponse ignorée, dès le rendu. */
function useLecture<T>(cle: string | null, delai: number, lire: (signal: AbortSignal) => Promise<T>): Lecture<T> | null {
  const [recue, setRecue] = useState<Lecture<T> | null>(null);
  useEffect(() => {
    if (cle === null) return;
    let actuelle = true;
    const arret = new AbortController();
    const minuterie = setTimeout(() => {
      lire(arret.signal).then((recu) => { if (actuelle) setRecue({ cle, etat: "ok", recu }); }, (e: unknown) => { if (actuelle) setRecue({ cle, etat: "erreur", message: message(e) }); });
    }, delai);
    return () => { actuelle = false; clearTimeout(minuterie); arret.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, delai]);
  if (cle === null) return null;
  return recue?.cle === cle ? recue : { cle, etat: "chargement" };
}

/** État gardé par la page, comme celui du terrain : la couche survit à la fermeture du panneau. */
export function useComparaisonTerrain({ produit, jeu, vue, point }: { produit: ProduitTerrain; jeu: JeuTerrainRecu | null; vue: Emprise | null; point: readonly [number, number] | null }) {
  const [ouverte, setOuverte] = useState(false);
  const [couche, setCouche] = useState({ visible: false, opacite: 0.85 });
  const active = ouverte || couche.visible;
  const autre: ProduitTerrain = produit === "MNT" ? "MNS" : "MNT";
  const autres = useLecture(active ? autre : null, 0, () => api.terrainJeux(autre, null).then((r) => r.jeux));
  const second = useMemo(() => {
    if (autres?.etat !== "ok") return null;
    const id = jeuPourVue(autres.recu, vue, null);
    return autres.recu.find((x) => x.versionId === id) ?? null;
  }, [autres, vue]);
  const mnt = produit === "MNT" ? jeu : second, mns = produit === "MNS" ? jeu : second;
  const refus = mnt && mns ? refusComparaison(mnt.referenceVerticale, mns.referenceVerticale) : null;
  const paire = active && mnt && mns && !refus ? { mnt, mns } : null;
  const ids = paire ? `${paire.mnt.versionId}/${paire.mns.versionId}` : null;
  const bilan = useLecture<BilanHauteursRecu>(ouverte && ids && vue ? `${ids}/${vue.join()}` : null, 400, (signal) => api.terrainHauteurs(paire!.mnt.versionId, paire!.mns.versionId, vue!, signal));
  const auPoint = useLecture<HauteurRecue>(ids && point ? `${ids}/${point.join()}` : null, 0, () => api.terrainHauteur(paire!.mnt.versionId, paire!.mns.versionId, point![0], point![1]));
  const tuiles = !!paire && [paire.mnt, paire.mns].every((x) => x.droits.tuiles === "autorise" && x.droits.calcul === "autorise");
  const zoomMinimal = paire ? Math.max(vue ? zoomMinimalHauteur((vue[1] + vue[3]) / 2, paire.mnt.pas.metres, paire.mns.pas.metres) : 0, paire.mnt.fondMondial?.zoomMinimal ?? 0, paire.mns.fondMondial?.zoomMinimal ?? 0) : 0;
  const affichee = couche.visible && tuiles;
  const affichage = useMemo<AffichageTerrain["hauteur"]>(() => (affichee && paire ? {
    mnt: paire.mnt.versionId, mns: paire.mns.versionId, opacite: couche.opacite, zoomMinimal,
    attribution: [paire.mnt, paire.mns].map((x) => (x.etiquette ? `${x.attribution} — ${x.etiquette}` : x.attribution)).join(" · "),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  } : null), [affichee, ids, couche.opacite, zoomMinimal]);
  /** Texte de la bulle quand la couche est affichée : la hauteur, jamais l'altitude sous un nom de hauteur. */
  const bulle = !affichee || !paire || !auPoint ? null : auPoint.etat === "chargement" ? "…"
    : auPoint.etat === "ok" && auPoint.recu.comparable ? formaterHauteur(auPoint.recu.hauteur, paire.mnt, paire.mns, langueNombres()) : "non évaluée";
  const ouvrir = useCallback((o: boolean) => setOuverte(o), []);
  return { ouverte, ouvrir, couche, setCouche, mnt, mns, refus, paire, bilan, auPoint, tuiles, zoomMinimal, affichage, bulle, autres };
}
export type EtatComparaison = ReturnType<typeof useComparaisonTerrain>;

/** Une valeur de la base n'est pas traduite ; « Non connue » et « non déclarée » le sont. */
const Valeur = ({ v, absent }: { v: string | null; absent: string }) => (v === null ? <>{absent}</> : <span translate="no">{v}</span>);

function TableauJeux({ mnt, mns }: { mnt: SourceTerrainRecue; mns: SourceTerrainRecue }) {
  const deux = [mnt, mns];
  return (
    <table className="gd-terrain-comparaison" data-gd-comparaison-jeux>
      <thead><tr><td /><th scope="col">MNT</th><th scope="col">MNS</th></tr></thead>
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

function BilanVue({ bilan, mnt, mns }: { bilan: EtatComparaison["bilan"]; mnt: JeuTerrainRecu; mns: JeuTerrainRecu }) {
  if (!bilan) return null;
  if (bilan.etat === "chargement") return <p className="gd-discret" role="status">Comparaison de la vue…</p>;
  if (bilan.etat === "erreur") return <p className="gd-alerte" role="status" data-gd-comparaison-erreur>{bilan.message}</p>;
  if (!bilan.recu.comparable) return null;
  const b = bilan.recu.bilan;
  if (!b) return <p className="gd-discret" role="status" data-gd-comparaison-zoom>Zoomez davantage : la vue est trop grande pour être comparée au pas des jeux.</p>;
  return (
    <table className="gd-terrain-comparaison" data-gd-comparaison-bilan>
      <caption>Dans la vue</caption>
      <tbody>
        <tr><th scope="row">Plus grande hauteur</th><td data-gd-comparaison-max={b.max ?? ""}>{b.max === null && b.comparees > 0 ? "aucune au-dessus du sol" : formaterHauteur(b.max, mnt, mns)}</td></tr>
        <tr><th scope="row">Zone comparée</th><td>{partFr(b.comparees, b.cellules)}</td></tr>
        <tr><th scope="row">Non évaluée</th><td>{partFr(b.cellules - b.comparees, b.cellules)}</td></tr>
        <tr><th scope="row">MNS sous le MNT</th><td>{b.comparees ? partFr(b.sousLeSol, b.cellules) : "non évaluée"}</td></tr>
      </tbody>
    </table>
  );
}

export function ComparaisonTerrain({ c, zoom }: { c: EtatComparaison; zoom?: number | null }) {
  const { mnt, mns, paire, auPoint } = c;
  return (
    <details className="gd-terrain-details" open={c.ouverte} onToggle={(e) => c.ouvrir(e.currentTarget.open)} data-gd-comparaison>
      <SommairePliable titre="Comparer le MNT et le MNS" resume="Hauteur au-dessus du sol, là où les deux jeux existent" />
      {c.autres?.etat === "chargement" && <p className="gd-discret" role="status">Chargement des jeux publiés…</p>}
      {c.autres?.etat === "erreur" && <p className="gd-alerte" role="alert">{c.autres.message}</p>}
      {c.autres?.etat === "ok" && !(mnt && mns) && <p className="gd-etat" role="status" data-gd-comparaison-absente>Non évalué : il faut un MNT et un MNS publiés au centre de la vue.</p>}
      {mnt && mns && <TableauJeux mnt={mnt} mns={mns} />}
      {c.refus && (
        <p className="gd-alerte" role="status" data-gd-comparaison-refus={c.refus}>
          {c.refus === "references-differentes" ? "Hauteurs non évaluées : les deux jeux n'ont pas la même référence verticale. Aucune conversion n'est faite sans correspondance déclarée."
            : "Hauteurs non évaluées : la référence verticale d'un des deux jeux n'est pas déclarée."}
        </p>
      )}
      {paire && (
        <>
          <div className="gd-terrain-couche" data-gd-terrain-couche="hauteur">
            <label className="gd-case"><input type="checkbox" checked={c.couche.visible && c.tuiles} disabled={!c.tuiles} onChange={() => c.setCouche({ ...c.couche, visible: !c.couche.visible })} data-gd-terrain-visible="hauteur" />Hauteur au-dessus du sol</label>
            <label className="gd-terrain-opacite"><span>Opacité</span>
              <input type="range" min={0} max={1} step={0.05} value={c.couche.opacite} disabled={!c.couche.visible} onChange={(e) => c.setCouche({ ...c.couche, opacite: Number(e.target.value) })} aria-label="Opacité : Hauteur au-dessus du sol" data-gd-terrain-opacite="hauteur" />
            </label>
          </div>
          {!c.tuiles && <p className="gd-alerte">Affichage en tuiles non autorisé par les droits d'un des deux jeux.</p>}
          {c.affichage && zoom != null && zoom < c.zoomMinimal && <p className="gd-alerte" role="status" data-gd-comparaison-zoom-minimal>{`Zoomez davantage : la hauteur s'affiche à partir du niveau de zoom ${c.zoomMinimal}.`}</p>}
          {c.affichage && <LegendeHauteur />}
          {!auPoint ? <p className="gd-discret">Avec « Altitude au point », cliquez sur la carte : les deux altitudes et leur écart s'affichent ici.</p>
            : auPoint.etat === "chargement" ? <p role="status">Lecture…</p>
            : auPoint.etat === "erreur" ? <p className="gd-alerte" role="alert">{auPoint.message}</p>
            : auPoint.recu.comparable && (
              <dl className="gd-terrain-trois" data-gd-comparaison-point={auPoint.recu.hauteur ?? ""}>
                <div><dt>MNT</dt><dd>{formaterAltitude(auPoint.recu.mnt, paire.mnt)}</dd></div>
                <div><dt>MNS</dt><dd>{formaterAltitude(auPoint.recu.mns, paire.mns)}</dd></div>
                <div><dt>Hauteur</dt><dd>{formaterHauteur(auPoint.recu.hauteur, paire.mnt, paire.mns)}</dd></div>
              </dl>
            )}
          <BilanVue bilan={c.bilan} mnt={paire.mnt} mns={paire.mns} />
          <p className="gd-discret" data-gd-comparaison-pas>
            <span>{`Calcul au pas le plus grossier des deux, ${nombreFr(Math.max(paire.mnt.pas.metres, paire.mns.pas.metres), Math.max(paire.mnt.pas.metres, paire.mns.pas.metres) < 1 ? 2 : 0)} m.`}</span>{" "}
            <span>Une hauteur peut être un bâtiment, un arbre ou un engin : la comparaison ne le dit pas.</span>
            {!(paire.mnt.date && paire.mns.date) && <>{" "}<span>{paire.mnt.date ? "La date du MNS n'est pas connue." : paire.mns.date ? "La date du MNT n'est pas connue." : "Les dates du MNT et du MNS ne sont pas connues."}</span></>}
          </p>
        </>
      )}
    </details>
  );
}
