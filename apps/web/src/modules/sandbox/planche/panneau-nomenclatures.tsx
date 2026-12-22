import { useEffect, useMemo, useState } from "react";
import { cleFaceMetre, cleOccurrenceMetre, csvNomenclature, nomenclaturesMetre, tableauHtml, tableauMarkdown,
  type GrouperComposantsMetre, type Id, type Modele, type PorteeMetre, type TableauExport } from "@parcours/sandbox-planche-model";
import { NOMBRES } from "../../../lib/i18n";
import { LANGUE_INTERFACE, t } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";

export type OngletMetres = "metres" | "matieres" | "composants" | "parois" | "enveloppe";
export type InventaireVisible = { readonly faces: ReadonlySet<string>; readonly occurrences: ReadonlySet<string> };
// Écran : nombres en français (NOMBRES), écrits à l'anglaise par la traduction de l'affichage.
const fmt = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 3 });
// Fichiers (CSV, HTML, Markdown) : jamais relus par la traduction, ils suivent la langue de l'interface.
const fmtCsv = new Intl.NumberFormat(LANGUE_INTERFACE === "fr" ? "fr-CH" : "en-GB", { useGrouping: false, maximumFractionDigits: 3 }); // nombres-fichier
const PICTO_CSV = { source: "tabler", nom: "file-type-csv", teinte: "objets" } as const;
const PICTO_HTML = { source: "tabler", nom: "file-type-html", teinte: "objets" } as const;
const PICTO_MARKDOWN = { source: "tabler", nom: "file-description", teinte: "objets" } as const;
export type FormatNomenclature = "csv" | "html" | "markdown";
const TYPES: Readonly<Record<FormatNomenclature, string>> = {
  csv: "text/csv;charset=utf-8", html: "text/html;charset=utf-8", markdown: "text/markdown;charset=utf-8",
};
const EXTENSIONS: Readonly<Record<FormatNomenclature, string>> = { csv: "csv", html: "html", markdown: "md" };

/** F11 · fichier d'une nomenclature : mêmes lignes et mêmes nombres dans les trois formats (les occurrences d'un composant :
 * clés de chemin au CSV, noms en HTML et en Markdown). */
export function fichierNomenclature(format: FormatNomenclature, tableau: TableauExport, onglet: string): { contenu: string; nom: string; type: string } {
  const contenu = format === "csv" ? csvNomenclature(tableau.entetes, [...tableau.lignes, ...(tableau.total ? [tableau.total] : [])])
    : format === "html" ? tableauHtml(tableau) : tableauMarkdown(tableau);
  return { contenu, nom: `${onglet}.${EXTENSIONS[format]}`, type: TYPES[format] };
}
/** Occurrences d'une ligne dans un document lu (HTML, Markdown) : les noms affichés à l'écran, les identiques comptés. */
export function nomsOccurrences(occurrences: readonly { readonly nom: string }[]): string {
  const parNom = new Map<string, number>();
  for (const o of occurrences) parNom.set(o.nom, (parNom.get(o.nom) ?? 0) + 1);
  return [...parNom].map(([nom, n]) => n > 1 ? `${nom} × ${n}` : nom).join(", ");
}
const ordre = new Intl.Collator(LANGUE_INTERFACE === "fr" ? "fr" : "en", { numeric: true, sensitivity: "base" });
const groupement = (v: string): GrouperComposantsMetre => v.startsWith("attr:")
  ? { genre: "attribut", nom: v.slice(5) }
  : { genre: v === "description" || v === "article" ? v : "definition" };
export function OngletsNomenclatures({ ouvert, onChoisir }: { ouvert: OngletMetres; onChoisir: (onglet: OngletMetres) => void }) {
  return <div className="barre-groupe" role="group" aria-label={t("planche.f11.lot.onglets")}>
    {(["metres","matieres","composants","parois","enveloppe"] as const).map((id) => <button key={id} type="button" aria-pressed={id === ouvert}
      data-planche-f11-onglet={id} onClick={() => onChoisir(id)}>{t(`planche.f11.lot.onglet.${id}`)}</button>)}
  </div>;
}
export function PanneauNomenclatures({ onglet, modele, portee, selection, chemin, visible, nombreChoisis, onPortee, onMontrer, onExporter }: {
  onglet: "matieres" | "composants"; modele: Modele; portee: "tout" | "selection"; selection: readonly Id[]; chemin: readonly Id[];
  visible: InventaireVisible | undefined; nombreChoisis: number; onPortee: (v: "tout" | "selection") => void;
  onMontrer: (f?: readonly string[], o?: readonly string[]) => void;
  onExporter: (contenu: string, nom: string, type: string) => void;
}) {
  const [seule, setSeule] = useState(false);
  const [groupe, setGroupe] = useState("definition");
  const [tri, setTri] = useState("nom");
  const [ligne, setLigne] = useState<string | null>(null);
  const cibles = useMemo<PorteeMetre>(() => portee === "tout" ? { portee } : { portee, ids: selection, chemin }, [portee, selection, chemin]);
  const n = useMemo(() => nomenclaturesMetre(modele, {
    portee: cibles, visibles: seule, grouper: groupement(groupe),
    ...(seule && visible ? { facesVisibles: visible.faces, occurrencesVisibles: visible.occurrences } : {}),
  }), [modele, cibles, seule, groupe, visible]);
  useEffect(() => { setLigne(null); onMontrer(); }, [modele, portee, selection, chemin, seule, groupe, onMontrer]);
  useEffect(() => () => onMontrer(), [onMontrer]);
  const nomMat = (a: (typeof n.matieres)[number]) => a.nom ?? (a.materiau ? t("planche.f11.lot.inconnu") : t("planche.f11.lot.sans-matiere"));
  const valeurComp = (a: (typeof n.composants)[number]) => a.valeur === null ? t("planche.f11.lot.sans-valeur") : String(a.valeur);
  const matieres = [...n.matieres].sort((a,b) => (tri === "surface" ? b.surface - a.surface : tri === "nombre" ? b.faces.length - a.faces.length : 0) || ordre.compare(nomMat(a),nomMat(b)));
  const composants = [...n.composants].sort((a,b) => (tri === "nombre" ? b.occurrences.length - a.occurrences.length : 0) || ordre.compare(valeurComp(a),valeurComp(b)));
  const entetes = onglet === "matieres"
    ? [t("planche.f11.lot.matiere"),t("planche.f11.lot.surface"),t("planche.f11.lot.faces"),t("planche.f11.lot.objets")]
    : [t("planche.f11.lot.groupe"),t("planche.f11.lot.nombre"),t("planche.f11.lot.definitions"),t("planche.f11.lot.occurrences")];
  const surfaceTotale = matieres.reduce((a,l)=>a+l.surface,0);
  const facesTotales = matieres.reduce((a,l)=>a+l.faces.length,0);
  const objetsTotaux = new Set(matieres.flatMap((l)=>l.objets.map(cleOccurrenceMetre))).size;
  const occurrencesTotales = composants.reduce((a,l)=>a+l.occurrences.length,0);
  const definitionsTotales = new Set(composants.flatMap((l)=>l.definitions)).size;
  const exporte = (format: FormatNomenclature) => {
    const data = onglet === "matieres"
      ? matieres.map((l) => [nomMat(l),fmtCsv.format(l.surface),l.faces.length,l.objets.length])
      : composants.map((l) => [valeurComp(l),l.occurrences.length,l.definitions.length,
        // Le CSV garde ses clés de chemin ; un document fait pour être lu porte les noms.
        format === "csv" ? l.occurrences.map((o) => cleOccurrenceMetre(o.chemin)).join(" | ") : nomsOccurrences(l.occurrences)]);
    const total = onglet === "matieres"
      ? [t("planche.metres.total"),fmtCsv.format(surfaceTotale),facesTotales,objetsTotaux]
      : [t("planche.metres.total"),occurrencesTotales,definitionsTotales,""];
    const f = fichierNomenclature(format, { titre: t(`planche.f11.lot.titre.${onglet}`), langue: LANGUE_INTERFACE, entetes, lignes: data, total }, onglet);
    onExporter(f.contenu, f.nom, f.type);
  };
  const ex = onglet === "matieres" ? matieres.length : composants.length;
  return <section data-planche-f11-nomenclature={onglet} className="planche-metres planche-nomenclatures">
    <div className="planche-debit-reglages">
      <label>{t("planche.metres.portee")}{" "}<select value={portee} data-planche-f11-portee onChange={(e)=>onPortee(e.target.value === "tout" ? "tout" : "selection")}>
        <option value="selection">{t("planche.metres.portee.selection",{nombre:String(nombreChoisis)})}</option>
        <option value="tout">{t("planche.metres.portee.tout")}</option>
      </select></label>
      <label><input type="checkbox" checked={seule} data-planche-f11-visibles onChange={(e)=>setSeule(e.target.checked)} /> {t("planche.f11.lot.visibles")}</label>
      {onglet === "composants" && <label>{t("planche.f11.lot.regrouper")}{" "}<select value={groupe} onChange={(e)=>setGroupe(e.target.value)} data-planche-f11-grouper>
        <option value="definition">{t("planche.f11.lot.par-definition")}</option>
        <option value="article">{t("planche.f11.lot.article")}</option>
        <option value="description">{t("planche.f11.lot.description")}</option>
        {n.attributs.map((a)=><option key={a} value={`attr:${a}`}>{a}</option>)}
      </select></label>}
      <label>{t("planche.f11.lot.trier")}{" "}<select value={tri} onChange={(e)=>setTri(e.target.value)}>
        <option value="nom">{t("planche.f11.lot.nom")}</option>
        {onglet === "matieres" && <option value="surface">{t("planche.f11.lot.surface")}</option>}
        <option value="nombre">{t(onglet === "matieres" ? "planche.f11.lot.faces" : "planche.f11.lot.nombre")}</option>
      </select></label>
    </div>
    {n.tronquee && <p role="status">{t("planche.f11.lot.partiel")}</p>}
    {ex === 0 ? <p className="inspecteur-aide">{t("planche.f11.lot.vide")}</p> : <div className="planche-table-nomenclature" tabIndex={0} role="region" aria-label={t("planche.f11.lot.onglets")}>
      <table className="planche-debit-table planche-locaux-table">
        <thead><tr>{entetes.map((entete)=><th scope="col" key={entete}>{entete}</th>)}</tr></thead>
        <tbody>
        {onglet === "matieres" ? matieres.map((l) => {
          const k = JSON.stringify(l.materiau);
          return <tr key={k} data-planche-f11-matiere={l.materiau ?? "sans"}>
            <th scope="row"><button type="button" aria-pressed={ligne === k} onClick={() => {
              if (ligne === k) { setLigne(null); onMontrer(); }
              else { setLigne(k); onMontrer(l.faces.map((f)=>cleFaceMetre(f.id,f.chemin))); }
            }}>{l.couleur && /^#[\da-f]{6}$/i.test(l.couleur) && <span aria-hidden="true" className="planche-nomenclature-pastille" style={{background:l.couleur}} />} {nomMat(l)}</button></th>
            <td>{fmt.format(l.surface)} m²</td><td>{l.faces.length}</td><td>{l.objets.length}</td>
          </tr>;
        }) : composants.map((l) => <tr key={l.cle} data-planche-f11-composant={l.cle}>
          <th scope="row"><button type="button" aria-pressed={ligne === l.cle} onClick={() => {
            if (ligne === l.cle) { setLigne(null); onMontrer(); }
            else { setLigne(l.cle); onMontrer([],l.occurrences.map((o)=>cleOccurrenceMetre(o.chemin))); }
          }}>{valeurComp(l)}</button></th><td>{l.occurrences.length}</td><td>{l.definitions.length}</td>
          <td><details><summary>{t("planche.f11.lot.occurrences")}</summary><ul>{l.occurrences.map((o)=><li key={cleOccurrenceMetre(o.chemin)}>
            <button type="button" title={o.chemin.join(" / ")} onClick={() => { setLigne(l.cle); onMontrer([], [cleOccurrenceMetre(o.chemin)]); }} translate="no">{o.nom}</button>
          </li>)}</ul></details></td>
        </tr>)}
        <tr><th scope="row">{t("planche.metres.total")}</th>{onglet === "matieres" ? <>
          <td>{fmt.format(surfaceTotale)} m²</td>
          <td>{facesTotales}</td>
          <td>{objetsTotaux}</td>
        </> : <><td>{occurrencesTotales}</td><td>{definitionsTotales}</td><td /></>}</tr>
        </tbody>
      </table>
    </div>}
    {/* Trois exports sur une seule ligne quand la place le permet (390 px compris), sinon à la ligne. */}
    <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.f11.lot.exports")} data-planche-f11-exports>
      <button type="button" data-planche-f11-csv onClick={() => exporte("csv")} disabled={!ex || n.tronquee}><Pictogramme picto={PICTO_CSV} /> {t("planche.metres.csv")}</button>
      <button type="button" data-planche-f11-html onClick={() => exporte("html")} disabled={!ex || n.tronquee}><Pictogramme picto={PICTO_HTML} /> {t("planche.f11.lot.html")}</button>
      <button type="button" data-planche-f11-markdown onClick={() => exporte("markdown")} disabled={!ex || n.tronquee}><Pictogramme picto={PICTO_MARKDOWN} /> {t("planche.f11.lot.markdown")}</button>
    </div>
  </section>;
}
