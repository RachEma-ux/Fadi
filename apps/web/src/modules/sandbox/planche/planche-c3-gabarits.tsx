import { useEffect, useMemo, useRef, useState } from "react";
import { DIMENSION_GABARIT_MAX, GABARITS_UNITE, csvGabarits, designerLocal, lireNombreSaisi, releverGabarits, saisirGabarit, tableauLocauxGarde,
  type GabaritSaisi, type GabaritUnite, type Modele, type ReleveGabarits, type ResultatGabarit, type Vec3 } from "@parcours/sandbox-planche-model";
import { NOMBRES, nombreEcran } from "../../../lib/i18n";
import { t } from "../messages";
import { SectionPliable } from "./section-pliable";

export interface GabaritMontre { readonly contour: readonly Vec3[]; readonly titre: string; readonly tient: boolean }
interface Props {
  modele: Modele;
  lecture: boolean;
  appliquer: (m: Modele) => void;
  /** Gabarits à dessiner par-dessus la vue ; `cadrer` : contours où l'amener. Une liste vide les retire. */
  montrer?: (gabarits: readonly GabaritMontre[], cadrer: readonly Vec3[] | null) => void;
  exporter?: (csv: string, nom: string) => void;
}
type Ligne = ReleveGabarits["lignes"][number];

const metres = (n: number) => n.toLocaleString(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const motifDe = (r: ResultatGabarit) => (r.motif ? t(`planche.c3.gabarits.motif.${r.motif}`) : "");
/** « tient » ou « ne tient pas » est toujours écrit : la couleur ne le dit jamais seule. */
function texteDe(r: ResultatGabarit): string {
  const controle = t(`planche.c3.gabarits.controle.${r.controle}`);
  if (r.mesure === null) return t("planche.c3.gabarits.inconnu", { controle, motif: motifDe(r) });
  if (r.etat === "tient") return t("planche.c3.gabarits.tient", { controle, marge: metres(Math.max(0, r.mesure - r.dimension!)) });
  return t(r.controle === "cercle" ? "planche.c3.gabarits.trop-grand" : "planche.c3.gabarits.trop-etroit", { controle, mesure: metres(r.mesure) });
}
/** Étiquette de la vue, plus courte : la forme montre déjà de quel gabarit il s'agit. */
function etiquetteDe(r: ResultatGabarit): string {
  if (r.etat === "tient") return t("planche.c3.gabarits.vue.tient", { marge: metres(Math.max(0, r.mesure! - r.dimension!)) });
  return t(r.controle === "cercle" ? "planche.c3.gabarits.vue.trop-grand" : "planche.c3.gabarits.vue.trop-etroit", { mesure: metres(r.mesure!) });
}

function ChampsGabarit({ gabarit, saisi, lecture, enregistrer }: { gabarit: GabaritUnite; saisi: GabaritSaisi; lecture: boolean; enregistrer: (v: GabaritSaisi) => boolean }) {
  const [texte, saisir] = useState<string | null>(null);
  const [source, citer] = useState<string | null>(null);
  const [refus, refuser] = useState(false);
  const nom = t(`planche.c3.gabarits.nom.${gabarit}`);
  function valider() {
    if (texte === null && source === null) return;
    const dimension = texte === null ? saisi.dimension : texte.trim() === "" ? null : lireNombreSaisi(texte);
    const lisible = texte === null || texte.trim() === "" || dimension !== null;
    const v = { dimension, source: (source ?? saisi.source).trim() };
    const pris = lisible && ((v.dimension === saisi.dimension && v.source === saisi.source) || enregistrer(v));
    refuser(!pris);
    if (pris) { saisir(null); citer(null); }
  }
  const champ = { disabled: lecture, onBlur: valider, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") valider(); } };
  return <tbody data-c3-gabarit={gabarit}>
    <tr><th scope="row">{nom}</th>
      <td><input {...champ} inputMode="decimal" aria-label={t("planche.c3.gabarits.champ.dimension", { gabarit: nom })} placeholder={t("planche.c3.gabarits.a-saisir")}
        value={texte ?? (saisi.dimension === null ? "" : nombreEcran(metres(saisi.dimension)))} onChange={(e) => { saisir(e.target.value); refuser(false); }} /></td></tr>
    <tr><td colSpan={2}>
      <input {...champ} aria-label={t("planche.c3.gabarits.champ.source", { gabarit: nom })} placeholder={t("planche.c3.gabarits.source-a-saisir")}
        value={source ?? saisi.source} onChange={(e) => citer(e.target.value)} />
      {refus && <span role="alert">{t("planche.c3.gabarits.refus", { max: String(DIMENSION_GABARIT_MAX) })}</span>}
    </td></tr>
  </tbody>;
}

/** Résumé d'une ligne : ce qui est à revoir, puis ce qui n'est pas évalué ; « tout tient » seulement quand tout l'est. */
function resumeLocaux({ lignes, aRevoir, nonEvalues }: ReleveGabarits): string {
  const nombre = String(lignes.length);
  if (!lignes.length) return t("planche.c3.gabarits.vide");
  if (!aRevoir && !nonEvalues) return t(lignes.length > 1 ? "planche.c3.gabarits.tous" : "planche.c3.gabarits.tous-un", { nombre });
  return [t(lignes.length > 1 ? "planche.c3.gabarits.compte" : "planche.c3.gabarits.compte-un", { nombre }),
    ...(aRevoir ? [t("planche.c3.gabarits.a-revoir", { nombre: String(aRevoir) })] : []),
    ...(nonEvalues ? [t(nonEvalues > 1 ? "planche.c3.gabarits.non-evalues" : "planche.c3.gabarits.non-evalue", { nombre: String(nonEvalues) })] : [])].join(", ");
}

/** Gabarits de l'unité de vie : dimensions et sources saisies, locaux désignés, résultats lus dans le dessin. */
export function GabaritsUnite({ modele, lecture, appliquer, montrer, exporter }: Props) {
  const releve = useMemo(() => releverGabarits(modele), [modele]);
  const [aDesigner, viser] = useState("");
  const [choisi, choisir] = useState("");
  // Un local choisi se montre seul ; sinon, tous les gabarits évalués.
  const montres = useMemo(() => releve?.lignes.filter((l, _, toutes) => l.local === choisi || !toutes.some((x) => x.local === choisi)).flatMap((l) => l.resultats).filter((r) => r.forme.length > 0)
    .map((r) => ({ contour: r.forme, titre: etiquetteDe(r), tient: r.etat === "tient" })) ?? [], [releve, choisi]);
  const montrerRef = useRef(montrer);
  montrerRef.current = montrer;
  useEffect(() => { montrerRef.current?.(montres, null); }, [montres]);
  useEffect(() => () => montrerRef.current?.([], null), []);
  if (!releve) return <p role="alert">{t("planche.c3.gabarits.illisible")}</p>;
  const { gabarits, lignes } = releve;
  const libres = tableauLocauxGarde(modele).lignes.map((l) => l.local).filter((l) => !lignes.some((x) => x.local === l.id));
  const ligne = lignes.find((l) => l.local === choisi);
  const cible = ligne?.resultats.flatMap((r) => r.forme) ?? [];
  const poser = (m: Modele | null) => {
    if (lecture || !m) return false;
    appliquer(m);
    return true;
  };
  const saisis = GABARITS_UNITE.filter((g) => gabarits[g].dimension !== null && gabarits[g].source).length;
  const nomLocal = (l: Ligne) => (l.numero === null ? t("planche.c3.gabarits.local-absent") : <span translate="no">{l.numero} · {l.nom}</span>);
  return <div className="c3-gabarits">
    <SectionPliable nom="gabarits" titre={t("planche.c3.gabarits.titre")} resume={t(saisis > 1 ? "planche.c3.gabarits.resume.saisis" : "planche.c3.gabarits.resume.saisi", { nombre: String(saisis) })}>
      <table>
        <thead><tr><th scope="col">{t("planche.c3.gabarits.gabarit")}</th><th scope="col">{t("planche.c3.gabarits.dimension")}</th></tr></thead>
        {GABARITS_UNITE.map((g) => <ChampsGabarit key={g} gabarit={g} saisi={gabarits[g]} lecture={lecture} enregistrer={(v) => poser(saisirGabarit(modele, g, v))} />)}
      </table>
    </SectionPliable>
    <SectionPliable nom="gabarits-locaux" titre={t("planche.c3.gabarits.locaux")} alerte={releve.aRevoir + releve.nonEvalues > 0}
      resume={<span className="est-texte" data-c3-gabarits-resume>{resumeLocaux(releve)}</span>}>
      <p>{t("planche.c3.gabarits.aide")}</p>
      <p data-c3-gabarits-reserve>{t("planche.c3.gabarits.reserve")}</p>
      {lignes.length > 0 && <table className="c3-hauteurs" data-c3-gabarits-locaux>
        <thead><tr>{(["local", "usage", "resultat"] as const).map((c) => <th key={c} scope="col">{t(`planche.c3.gabarits.${c}`)}</th>)}</tr></thead>
        <tbody>{lignes.map((l) => <tr key={l.local} data-c3-gabarit-local={l.numero ?? ""} aria-current={l.local === choisi || undefined}>
          <td><button type="button" aria-pressed={l.local === choisi} onClick={() => choisir(l.local === choisi ? "" : l.local)}>{nomLocal(l)}</button></td>
          <td>{l.usage ? <span translate="no">{l.usage}</span> : "—"}{l.lit !== null && <>, {t("planche.c3.gabarits.usage-lit")}</>}</td>
          <td>{l.resultats.map((r) => <p key={r.controle} data-c3-gabarit-etat={r.etat}>{texteDe(r)}{r.nom && <> · <span translate="no">{r.nom}</span></>}</p>)}</td>
        </tr>)}</tbody>
      </table>}
      {ligne && <>
        {ligne.numero !== null && <label>{t("planche.c3.gabarits.lit")}<select data-c3-gabarit-lit disabled={lecture} value={ligne.lit ?? ""} onChange={(e) => poser(designerLocal(modele, ligne.local, { lit: e.target.value || null }))}>
          <option value="">{t("planche.c3.gabarits.sans-lit")}</option>
          {ligne.lit !== null && !ligne.objets.some((o) => o.id === ligne.lit) && <option value={ligne.lit}>{t("planche.c3.gabarits.motif.lit-absent")}</option>}
          {ligne.objets.map((o) => <option key={o.id} value={o.id} translate={o.nom ? "no" : undefined}>{o.nom ?? t("planche.c3.gabarits.sans-nom")}</option>)}
        </select></label>}
        <p>{t("planche.c3.gabarits.lit-aide")}</p>
        <button type="button" data-c3-gabarit-retirer disabled={lecture} onClick={() => { if (poser(designerLocal(modele, ligne.local, null))) choisir(""); }}>{t("planche.c3.gabarits.retirer")}</button>
      </>}
      <label>{t("planche.c3.gabarits.designer-choix")}<select data-c3-gabarit-choix disabled={lecture} value={aDesigner} onChange={(e) => viser(e.target.value)}>
        <option value="">{t("planche.c3.gabarits.choisir")}</option>
        {libres.map((l) => <option key={l.id} value={l.id} translate="no">{l.numero} · {l.nom}</option>)}
      </select></label>
      <div className="c3-gabarits-actions">
        <button type="button" className="est-principal" data-c3-gabarit-designer disabled={lecture || !aDesigner}
          onClick={() => { if (poser(designerLocal(modele, aDesigner, { lit: null }))) { choisir(aDesigner); viser(""); } }}>{t("planche.c3.gabarits.designer")}</button>
        {montrer && <button type="button" data-c3-gabarit-aller disabled={!cible.length} onClick={() => montrer(montres, cible)}>{t("planche.c3.gabarits.aller")}</button>}
        {exporter && <button type="button" data-c3-gabarits-csv disabled={!lignes.length} onClick={() => exporter(csvGabarits(releve, {
          entetes: (["numero", "nom", "usage", "controle", "demande", "source", "mesure", "etat", "motif", "objet"] as const).map((c) => t(`planche.c3.gabarits.csv.${c}`)),
          controles: { cercle: t("planche.c3.gabarits.controle.cercle"), gauche: t("planche.c3.gabarits.controle.gauche"), droite: t("planche.c3.gabarits.controle.droite"), pied: t("planche.c3.gabarits.controle.pied") },
          etats: { tient: t("planche.c3.gabarits.etat.tient"), "ne-tient-pas": t("planche.c3.gabarits.etat.ne-tient-pas"), "non-evalue": t("planche.c3.gabarits.etat.non-evalue") },
          motif: motifDe, absent: t("planche.c3.gabarits.local-absent"), reserve: t("planche.c3.gabarits.reserve"),
        }), t("planche.c3.gabarits.fichier"))}>{t("planche.c3.gabarits.exporter")}</button>}
      </div>
    </SectionPliable>
  </div>;
}
