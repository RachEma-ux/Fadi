import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  affecterMetreClasse, classementMetre, confirmerReglesMetre, definirSeuilBaies, estSeuilBaies, lireNombreSaisi, ecrireClassementMetre,
  LONGUEUR_SANS_TRACE, RECOUVREMENT_ADMIS, preparerReglesMetre, supprimerCategorieMetre,
  type ApercuReglesMetre, type BilanMurs, type CategorieMetreClasse, type Contexte, type CouvertureMetreClasse, type CritereMetreClasse, type Id, type Modele, type MotifQuantiteClassee, type UniteMetreClasse,
} from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE, t, tn } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { csvMetreClasse } from "./metre-classe-csv";
import { useMetreClasse } from "./metre-classe-paquets";
import { SectionPliable } from "./section-pliable";
import "./panneau-metre-classe.css";
import { NOMBRES } from "../../../lib/i18n";

export interface MarquageMetreClasse {
  readonly chemin: readonly Id[];
  readonly couleur?: string;
  readonly actif?: boolean;
  readonly exact?: boolean;
}
interface Props {
  readonly modele: Modele;
  readonly selection: readonly Id[];
  readonly chemin: readonly Id[];
  readonly lecture: boolean;
  readonly onModele: (base: Modele, apres: Modele) => boolean;
  readonly onVue: (marquages: readonly MarquageMetreClasse[]) => void;
  readonly onMetres: () => void;
  readonly telecharger: (blob: Blob, nom: string) => void;
}
const PIC_CATEGORIES = { source: "tabler", nom: "tags", teinte: "objets" } as const;
const PIC_REGLES = { source: "tabler", nom: "filter", teinte: "objets" } as const;
const PIC_COULEURS = { source: "tabler", nom: "palette", teinte: "objets" } as const;
const PIC_EXPORT = { source: "tabler", nom: "file-export", teinte: "objets" } as const;
const intituleCategorie = (c: CategorieMetreClasse) => `${c.lot} / ${c.codeOuvrage} / ${c.libelle}`;
/** Le français met zéro au singulier (« 0 objet »), l'anglais au pluriel (« 0 objects »). */
const nombre = (n: number) => t(n === 1 || (n === 0 && LANGUE_INTERFACE === "fr") ? "planche.metre-classe.effectif-un" : "planche.metre-classe.effectif", { n: String(n) });
const formatVue = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 3 });
const grandeur = (q: string | null, u: UniteMetreClasse) => {
  if (q === null) return t("planche.metre-classe.absente");
  const v = Number(q);
  // Seul l'affichage s'arrondit : la valeur exacte alimente le fichier et le chiffrage.
  const valeur = Number.isFinite(v) ? (v > 0 && v < .001 ? "< " + formatVue.format(.001) : formatVue.format(v)) : q;
  return `${valeur} ${u}`;
};
const etatCouverture = (v: CouvertureMetreClasse) => t(v.objets - v.evalues === 1 ? "planche.metre-classe.couverture-un" : "planche.metre-classe.couverture", {
  evalues: String(v.evalues), objets: String(v.objets), exclus: String(v.objets - v.evalues),
});
const sansProvenance = (objets: readonly { readonly motif?: string }[]) => objets.filter(o => o.motif === "provenance-non-prouvee").length;
/** Objets sans surface évaluée, quel qu'en soit le motif. */
const sansSurface = (vs: readonly CouvertureMetreClasse[]) => vs.filter(v => v.unite === "m²").reduce((n, v) => n + v.objets - v.evalues, 0);
/** Le résumé d'une section pliée dit combien d'objets n'ont pas de surface. */
const resumeSurface = (n: number) => n ? [n === 1 ? t("planche.metre-classe.provenance.nombre-un") : t("planche.metre-classe.provenance.nombre", { n: String(n) })] : [];
const nombreMurs = (n: number) => n === 1 ? t("planche.metre-classe.mur.effectif-un") : t("planche.metre-classe.mur.effectif", { n: String(n) });
/** Une ligne de murs dit combien sont dans le chiffre ; les autres lignes gardent leur nombre d'objets. */
const effectif = (objets: readonly { readonly mur?: unknown }[], b: BilanMurs | undefined) => b && objets.every(o => o.mur !== undefined)
  ? t(b.evalues < 2 ? "planche.metre-classe.mur.evalues-un" : "planche.metre-classe.mur.evalues", { evalues: String(b.evalues), n: String(objets.length) }) : nombre(objets.length);
const nombreNonEvalues = (b: BilanMurs | undefined) => b?.nonEvalues.reduce((s, x) => s + x.n, 0) ?? 0;
const MotifProvenance = ({ n }: { n: number }) => <span className="planche-metre-classe-motif" data-metre-classe-provenance={n}>
  {t("planche.metre-classe.motif.provenance-non-prouvee")} ({nombre(n)}) {t("planche.metre-classe.provenance.geste")}</span>;
const MotifSurfaceAbsente = ({ motif, n }: { motif: MotifQuantiteClassee; n: number }) => motif === "provenance-non-prouvee" ? <MotifProvenance n={n}/>
  : <span className="planche-metre-classe-motif" data-metre-classe-motif={motif}>{t(`planche.metre-classe.motif.${motif}`)} ({nombre(n)})</span>;
/** La somme de toutes les faces reste lisible sous son nom ; seule la surface définie peut porter un prix. */
function DetailsSurface({ objets }: { objets: readonly { readonly toutesFaces?: number; readonly surImport?: true }[] }) {
  const faces = objets.reduce((s, o) => s + (o.toutesFaces ?? 0), 0);
  const importes = objets.filter(o => o.surImport).length;
  return <>
    {importes > 0 && <span className="planche-metre-classe-motif" data-metre-classe-import={importes}>{t("planche.metre-classe.sur-import", { n: nombre(importes) })}</span>}
    {faces > 0 && <span className="planche-metre-classe-motif" data-metre-classe-faces>{t("planche.metre-classe.toutes-faces", { valeur: formatVue.format(faces) })}</span>}
  </>;
}
/**
 * Surface des murs : la règle en une ligne près du chiffre et le nombre de murs absents du total, toujours visibles ; le
 * détail (motifs, baies, côtés, toutes les faces) est plié.
 */
function SurfaceMurs({ nom, bilan: b, seuil, children }: { nom: string; bilan: BilanMurs; seuil: number | null; children?: ReactNode }) {
  const absents = nombreNonEvalues(b);
  const lignes = [["deduites", b.deduites], ["non-deduites", b.nonDeduites], ["exterieurs", b.exterieurs], ["interieurs", b.interieurs], ["non-precises", b.nonPrecises],
    ...(b.recouverts.n ? [[b.recouverts.hors ? "en-commun" : "compte-double", b.recouverts]] as const : [])] as const;
  return <div className="planche-metre-classe-murs" data-metre-classe-murs={b.evalues}>
    <p data-metre-classe-definition><b>{seuil === null ? t("planche.metre-classe.mur.definition") : t("planche.metre-classe.mur.definition-seuil", { seuil: formatVue.format(seuil) })}</b></p>
    {absents > 0 && <p data-metre-classe-murs-absents={absents}><b>{absents === 1 ? t("planche.metre-classe.mur.non-evalues-un") : t("planche.metre-classe.mur.non-evalues", { n: String(absents) })}</b></p>}
    {b.recouverts.n > 0 && <p data-metre-classe-murs-recouverts={b.recouverts.n}>{tn(b.recouverts.hors ? "planche.metre-classe.mur.recouverts-hors" : "planche.metre-classe.mur.recouverts", b.recouverts.n, { surface: formatVue.format(b.recouverts.surface) })}</p>}
    {b.coins.n > 0 && <p data-metre-classe-murs-coins={b.coins.n}>{tn("planche.metre-classe.mur.coins", b.coins.n, { surface: formatVue.format(b.coins.surface) })}</p>}
    {b.sansTrace > 0 && <p data-metre-classe-murs-sans-trace={b.sansTrace}>{tn("planche.metre-classe.mur.sans-trace", b.sansTrace)}</p>}
    <p className="inspecteur-aide" data-metre-classe-regle-recouvrement>{t("planche.metre-classe.mur.regle-recouvrement", { limite: formatVue.format(RECOUVREMENT_ADMIS * 100) })}</p>
    {(b.sansTrace > 0 || b.nonEvalues.some(x => x.motif === "trace-absente")) && <p className="inspecteur-aide" data-metre-classe-regle-trace>{t("planche.metre-classe.mur.regle-trace", { limite: String(LONGUEUR_SANS_TRACE) })}</p>}
    <SectionPliable nom={`murs-${nom}`} titre={t("planche.metre-classe.mur.detail")} resume={nombreMurs(b.evalues + absents)}>
      {b.nonEvalues.map(x => <span key={x.motif} className="planche-metre-classe-motif" data-metre-classe-mur-motif={x.motif}>{t(`planche.metre-classe.mur.motif.${x.motif}`)} ({nombreMurs(x.n)})</span>)}
      {b.evalues > 0 && <table><thead><tr><td/><th scope="col">{t("planche.metre-classe.mur.nombre")}</th><th scope="col">{t("planche.metre-classe.mur.surface")}</th></tr></thead><tbody>{lignes.map(([cle, p]) => <tr key={cle} data-metre-classe-mur-ligne={cle}>
        <th scope="row">{t(`planche.metre-classe.mur.${cle}`)}</th><td>{p.n}</td><td>{formatVue.format(p.surface)} m²</td></tr>)}</tbody></table>}
      {b.sansMesure > 0 && <span className="planche-metre-classe-motif">{t("planche.metre-classe.mur.sans-mesure", { n: String(b.sansMesure) })}</span>}
      {children}
    </SectionPliable>
  </div>;
}
/** Seuil des baies : la saisie du métreur, jamais une valeur proposée. */
function ChampSeuil({ seuil, lecture, onSeuil }: { seuil: number | null; lecture: boolean; onSeuil: (v: number | null) => void }) {
  const [saisie, setSaisie] = useState<string>();
  const [refus, setRefus] = useState(false);
  const valider = () => {
    if (saisie === undefined) return;
    const v = saisie.trim() ? lireNombreSaisi(saisie) : null;
    if (saisie.trim() && !estSeuilBaies(v)) { setRefus(true); return; }
    setRefus(false); setSaisie(undefined);
    if (v !== seuil) onSeuil(v);
  };
  return <div className="planche-metre-classe-seuil">
    <label>{t("planche.metre-classe.seuil")}
      <span><input type="text" inputMode="decimal" autoComplete="off" disabled={lecture} aria-invalid={refus} data-metre-classe-seuil
        value={saisie ?? (seuil === null ? "" : new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 6, useGrouping: false }).format(seuil))}
        onChange={e => setSaisie(e.target.value)} onBlur={valider} onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter") valider(); }}/> m²</span>
    </label>
    {refus && <p role="alert">{t("planche.metre-classe.seuil.refus")}</p>}
    <p className="inspecteur-aide">{t("planche.metre-classe.seuil.aide")}</p>
  </div>;
}
const lireChamp = (data: FormData, cle: string) => String(data.get(cle) ?? "").trim();
const NON_CLASSES = Symbol("non classés");
const UNITES: readonly UniteMetreClasse[] = ["u", "m", "m²", "m³"];
const CRITERES: readonly CritereMetreClasse[] = ["nom-egal", "nom-contient", "balise", "matiere", "genre"];
const GENRES = ["mur", "dalle", "toiture", "escalier", "garde-corps", "rampe", "menuiserie"] as const;

function Editeur({ titre, fermer, children }: { titre: string; fermer: () => void; children: ReactNode }) {
  const dialogue = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const actif = document.activeElement;
    const d = dialogue.current;
    d?.showModal();
    return () => { d?.close(); if (actif instanceof HTMLElement && actif.isConnected) actif.focus(); };
  }, []);
  return <dialog ref={dialogue} onCancel={(e) => { e.preventDefault(); fermer(); }} aria-label={titre} className="planche-metre-classe-editeur">
    <header><h3>{titre}</h3><button type="button" onClick={fermer}>{t("planche.metre-classe.fermer")}</button></header>
    {children}
  </dialog>;
}

export function PanneauMetreClasse({ modele, selection, chemin, lecture, onModele, onVue, onMetres, telecharger }: Props) {
  const [portee, setPortee] = useState<"tout" | "selection">("tout");
  const [couleurs, setCouleurs] = useState(false);
  const [active, setActive] = useState<Id | typeof NON_CLASSES | null>(null);
  const [editeur, setEditeur] = useState<"categories" | "regles" | null>(null);
  const [categorieEditee, setCategorieEditee] = useState<Id | null>(null);
  const [regleEditee, setRegleEditee] = useState<Id | null>(null);
  const [retirer, setRetirer] = useState<Id | null>(null);
  const [critere, setCritere] = useState<CritereMetreClasse>("nom-contient");
  const [destination, setDestination] = useState<Id>("");
  const [apercu, setApercu] = useState<ApercuReglesMetre | null>(null);
  const [note, setNote] = useState<string>();
  const d = classementMetre(modele);
  const seuil = d.seuilBaies ?? null;
  const cMod = d.categories.find(c => c.id === categorieEditee);
  const rMod = d.regles.find(r => r.id === regleEditee);
  const p = useMemo(() => portee === "tout" ? { portee } as const : { portee, ids: selection, chemin } as const, [portee, selection, chemin]);
  const resultat = useMetreClasse(modele, p);
  const limites = apercu && apercu.ok && (apercu.source !== modele || apercu.portee !== p);
  const marquages = useMemo((): MarquageMetreClasse[] => {
    if (!resultat?.ok || (!active && !couleurs)) return [];
    const marques: MarquageMetreClasse[] = resultat.lots.flatMap(l => l.lignes.flatMap(({ categorie, objets }) => {
      const actif = categorie.id === active;
      const couleur = couleurs ? categorie.couleur : undefined;
      return !actif && !couleur ? [] : objets.filter(o => o.motif !== "chevauchement")
        .map(o => ({ chemin: o.chemin, ...(couleur ? { couleur } : {}), actif }));
    }));
    if (active === NON_CLASSES) for (const chemin of resultat.nonClasses.chemins) marques.push({ chemin, actif: true, exact: true });
    return marques;
  }, [resultat, active, couleurs]);
  useEffect(() => { onVue(marquages); }, [marquages, onVue]);
  useEffect(() => () => onVue([]), [onVue]);

  const nomObjet = (ids: readonly Id[]): string => {
    const noms: string[] = [];
    let c: Contexte = modele.racine;
    for (const id of ids) {
      const o = c.occurrences[id];
      const def = o && modele.definitions[o.definition];
      if (!def) return t("planche.metre-classe.absente");
      noms.push(o.nom?.trim() || def.nom);
      c = def.contenu;
    }
    return noms.join(" / ");
  };

  const nomCategorie = (id: Id) => {
    const c = d.categories.find(x => x.id === id);
    return c ? intituleCategorie(c) : "";
  };
  const valeurRegle = (r: typeof d.regles[number]) => {
    const genre = r.critere === "genre" ? GENRES.find(g => g === r.valeur) : undefined;
    if (genre) return t(`planche.metre-classe.genre.${genre}`);
    const nom = r.critere === "balise" ? modele.annotations?.balises[r.valeur]?.nom
      : r.critere === "matiere" ? modele.annotations?.materiaux[r.valeur]?.nom : undefined;
    return <span translate="no">{nom ?? r.valeur}</span>;
  };
  const changer = (m: Modele | null) => {
    if (lecture || !m || !onModele(modele, m)) { setNote(t("planche.metre-classe.refus")); return false; }
    setNote(undefined); setApercu(null);
    return true;
  };
  const fermer = () => { setEditeur(null); setRetirer(null); setApercu(null); setNote(undefined); };
  function enregistrerCategorie(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const couleur = lireChamp(f, "couleur");
    const c = { id: cMod?.id ?? crypto.randomUUID(), lot: lireChamp(f, "lot"), codeOuvrage: lireChamp(f, "code"),
      libelle: lireChamp(f, "libelle"), unite: lireChamp(f, "unite") as UniteMetreClasse, ...(couleur ? { couleur } : {}) };
    if (changer(ecrireClassementMetre(modele, { ...d, categories: cMod
      ? d.categories.map(o => o.id === c.id ? c : o) : [...d.categories, c] }))) fermer();
  }
  function enregistrerRegle(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const r = { id: rMod?.id ?? crypto.randomUUID(), categorieId: lireChamp(f, "categorie"), critere,
      valeur: lireChamp(f, "valeur"), active: f.has("active") };
    if (changer(ecrireClassementMetre(modele, { ...d, regles: rMod
      ? d.regles.map(o => o.id === r.id ? r : o) : [...d.regles, r] }))) setRegleEditee(null);
  }
  const editerRegle = (id: Id | null) => { setRegleEditee(id); setCritere(d.regles.find(r => r.id === id)?.critere ?? "nom-contient"); setNote(undefined); setApercu(null); };
  const selectionner = (id: Id | typeof NON_CLASSES) => setActive(active === id ? null : id);
  const exportable = resultat?.ok === true && (resultat.lots.length > 0 || resultat.nonClasses.chemins.length > 0);
  return <section className="planche-controle planche-metre-classe" data-planche-metre-classe>
    <p className="inspecteur-aide">{t("planche.metre-classe.aide")}</p>
    <div className="planche-metre-classe-actions" role="group" aria-label={t("planche.metre-classe.titre")}>
      <button type="button" onClick={onMetres}>{t("planche.metres.titre")}</button>
      <button type="button" onClick={() => { setCategorieEditee(null); setEditeur("categories"); }}><Pictogramme picto={PIC_CATEGORIES}/> {t("planche.metre-classe.categories")}</button>
      <button type="button" onClick={() => { editerRegle(null); setEditeur("regles"); }}><Pictogramme picto={PIC_REGLES}/> {t("planche.metre-classe.regles")}</button>
      <button type="button" aria-pressed={couleurs} onClick={() => setCouleurs(!couleurs)}><Pictogramme picto={PIC_COULEURS}/> {t("planche.metre-classe.couleurs")}</button>
    </div>
    <label className="planche-debit-champ">{t("planche.metres.portee")}
      <select value={portee} onChange={e => { setPortee(e.target.value === "selection" ? "selection" : "tout"); setApercu(null); setActive(null); }}>
        <option value="tout">{t("planche.metres.portee.tout")}</option>
        <option value="selection">{t("planche.metres.portee.selection", { nombre: String(selection.length) })}</option>
      </select>
    </label>
    <ChampSeuil seuil={seuil} lecture={lecture} onSeuil={v => changer(definirSeuilBaies(modele, v))}/>
    {!lecture && <div className="planche-metre-classe-actions">
      <label>{t("planche.metre-classe.categorie")}
        <select value={destination} onChange={e => setDestination(e.target.value)}>
          <option value="">{t("planche.metre-classe.choisir")}</option>
          {d.categories.map(c => <option key={c.id} value={c.id} translate="no">{intituleCategorie(c)}</option>)}
        </select>
      </label>
      <button type="button" disabled={!resultat || !destination || !selection.length} onClick={() => changer(affecterMetreClasse(modele, selection.map(id => [...chemin, id]), destination))}>{t("planche.metre-classe.affecter")}</button>
      <button type="button" disabled={!resultat || !selection.length} onClick={() => changer(affecterMetreClasse(modele, selection.map(id => [...chemin, id]), null))}>{t("planche.metre-classe.desaffecter")}</button>
    </div>}
    {!resultat ? <><p role="status" data-metre-classe-calcul>{t("planche.metre-classe.calcul")}</p>
      <button type="button" disabled><Pictogramme picto={PIC_EXPORT}/> {t("planche.metre-classe.csv")}</button></>
      : !resultat.ok ? <p role="status">{t("planche.metre-classe.limite")}</p> : <>
      {!exportable && <p role="status">{t("planche.metre-classe.vide")}</p>}
      {resultat.lots.map(l => <section key={l.lot} className="planche-metre-classe-lot"><SectionPliable nom={`lot-${l.lot}`} titre={<span translate="no">{l.lot}</span>}
        resume={[...l.sousTotaux.map(v => grandeur(v.quantite, v.unite)), ...resumeSurface(sansSurface(l.sousTotaux))].join(" · ") || t("planche.metre-classe.sans-objet")}>
        <header><ul>{l.sousTotaux.map(v => <li key={v.unite}><span>{grandeur(v.quantite, v.unite)}</span> <small>· {etatCouverture(v)}</small></li>)}</ul></header>
        {l.lignes.map(({ categorie, objets, couverture, murs }) => <div key={categorie.id}>
          <button type="button" className="planche-metre-classe-ligne" data-metre-classe-ligne={categorie.codeOuvrage} aria-pressed={active === categorie.id}
            disabled={!objets.length} onClick={() => selectionner(categorie.id)}>
            <span><b>{couleurs && categorie.couleur && <i aria-hidden="true" className="planche-metre-classe-puce" style={{ backgroundColor: categorie.couleur }} />}<span translate="no">{categorie.libelle}</span></b><small translate="no">{categorie.codeOuvrage}</small></span>
            <span>{objets.length ? grandeur(couverture.quantite, categorie.unite) : t("planche.metre-classe.sans-objet")}<small>{effectif(objets, murs)}</small></span>
          </button>
          {murs && <SurfaceMurs nom={categorie.id} bilan={murs} seuil={seuil}><DetailsSurface objets={objets}/></SurfaceMurs>}
          {objets.some(x => x.mur === undefined && x.motif || !murs && x.toutesFaces) && <p className="inspecteur-aide">{[...new Set(objets.flatMap(x => x.mur === undefined && x.motif ? [x.motif] : []))]
            .map(m => m === "provenance-non-prouvee" ? <MotifProvenance key={m} n={sansProvenance(objets)}/>
              : <span key={m} className="planche-metre-classe-motif">{t(`planche.metre-classe.motif.${m}`)}</span>)}
            {!murs && <DetailsSurface objets={objets}/>}</p>}
        </div>)}
      </SectionPliable></section>)}
      <section className="planche-metre-classe-lot">
        <SectionPliable nom="non-classes" titre={t("planche.metre-classe.non-classes")} resume={[nombre(resultat.nonClasses.chemins.length), ...resumeSurface(nombreNonEvalues(resultat.nonClasses.murs) + (resultat.nonClasses.sansSurface ?? []).reduce((s, x) => s + x.n, 0))].join(" · ")}>
        <button type="button" className="planche-metre-classe-ligne" aria-pressed={active === NON_CLASSES}
          disabled={!resultat.nonClasses.chemins.length} onClick={() => selectionner(NON_CLASSES)}>{nombre(resultat.nonClasses.chemins.length)}</button>
        <ul>{resultat.nonClasses.parUnite.filter(x => x.unite !== "u").map(v => <li key={v.unite}><span>{grandeur(v.quantite, v.unite)}</span> <small>· {etatCouverture(v)}</small></li>)}</ul>
        {resultat.nonClasses.murs && <SurfaceMurs nom="non-classes" bilan={resultat.nonClasses.murs} seuil={seuil}/>}
        {resultat.nonClasses.sansSurface && <p className="inspecteur-aide">{resultat.nonClasses.sansSurface.map(x => <MotifSurfaceAbsente key={x.motif} {...x}/>)}</p>}
        </SectionPliable>
      </section>
      {resultat.geometrieNue && <p className="inspecteur-aide">{t("planche.metre-classe.nue")}</p>}
      {resultat.orphelins.length > 0 && <div>
        <p className="inspecteur-aide">{t("planche.metre-classe.orphelins", { n: String(resultat.orphelins.length) })}</p>
        {!lecture && <button type="button" onClick={() => {
          const absents = new Set(resultat.orphelins.map(c => JSON.stringify(c)));
          changer(ecrireClassementMetre(modele, { ...d, affectations: d.affectations.filter(a => !absents.has(JSON.stringify(a.chemin))) }));
        }}>{t("planche.metre-classe.detacher-orphelins")}</button>}
      </div>}
      <button type="button" disabled={!exportable} onClick={() => telecharger(new Blob([csvMetreClasse(resultat, seuil)], { type: "text/csv;charset=utf-8" }), "metre-classe.csv")}>
        <Pictogramme picto={PIC_EXPORT}/> {t("planche.metre-classe.csv")}
      </button>
    </>}
    {!editeur && note && <p role="status">{note}</p>}
    {editeur === "categories" && <Editeur titre={t("planche.metre-classe.categories")} fermer={fermer}>
      <ul>{d.categories.map(c => <li key={c.id}><b translate="no">{intituleCategorie(c)}</b> <small>{c.unite}</small>
        {!lecture && <><button type="button" onClick={() => { setCategorieEditee(c.id); setRetirer(null); setNote(undefined); }}>{t("planche.metre-classe.modifier")}</button>
          <button type="button" onClick={() => { setRetirer(c.id); setNote(undefined); }}>{t("planche.metre-classe.supprimer")}</button></>}
      </li>)}</ul>
      {retirer && !lecture && <div role="status">{t("planche.metre-classe.dependances")}
        <button type="button" onClick={() => { if (changer(supprimerCategorieMetre(modele, retirer, true))) { setRetirer(null); setCategorieEditee(null); } }}>{t("planche.metre-classe.confirmer")}</button>
        <button type="button" onClick={() => setRetirer(null)}>{t("planche.metre-classe.annuler")}</button>
      </div>}
      {!lecture && <form key={cMod?.id ?? "nouvelle"} onSubmit={enregistrerCategorie}>
        <label>{t("planche.metre-classe.lot")}<input name="lot" required maxLength={80} defaultValue={cMod?.lot} /></label>
        <label>{t("planche.metre-classe.code")}<input name="code" required maxLength={80} defaultValue={cMod?.codeOuvrage} /></label>
        <label>{t("planche.metre-classe.libelle")}<input name="libelle" required maxLength={160} defaultValue={cMod?.libelle} /></label>
        <label>{t("planche.metre-classe.unite")}<select name="unite" defaultValue={cMod?.unite}>{UNITES.map(u => <option key={u}>{u}</option>)}</select></label>
        <label>{t("planche.metre-classe.couleur")}<input name="couleur" pattern="#[0-9A-Fa-f]{6}" placeholder="#336699" defaultValue={cMod?.couleur}/></label>
        <button type="submit">{t("planche.metre-classe.enregistrer")}</button>
      </form>}
      {note && <p role="status">{note}</p>}
    </Editeur>}
    {editeur === "regles" && <Editeur titre={t("planche.metre-classe.regles")} fermer={fermer}>
      <ul>{d.regles.map(r => <li key={r.id}><b>{t(`planche.metre-classe.critere.${r.critere}`)}</b> {valeurRegle(r)}
        {!lecture && <><button type="button" onClick={() => editerRegle(r.id)}>{t("planche.metre-classe.modifier")}</button>
          <button type="button" onClick={() => changer(ecrireClassementMetre(modele, { ...d, regles: d.regles.filter(a => a.id !== r.id) }))}>{t("planche.metre-classe.supprimer")}</button></>}
      </li>)}</ul>
      {!lecture && d.categories.length > 0 && <form key={rMod?.id ?? "nouvelle"} onSubmit={enregistrerRegle}>
        <label>{t("planche.metre-classe.critere")}
          <select value={critere} onChange={e => { setCritere(e.target.value as CritereMetreClasse); setApercu(null); }}>
            {CRITERES.map(c => <option key={c} value={c}>{t(`planche.metre-classe.critere.${c}`)}</option>)}
          </select>
        </label>
        <label>{t("planche.metre-classe.valeur")}
          {critere === "balise" || critere === "matiere" ? <select name="valeur" key={critere} required defaultValue={rMod?.valeur ?? ""}>
            <option value="">{t("planche.metre-classe.choisir")}</option>
            {Object.values(critere === "balise" ? modele.annotations?.balises ?? {} : modele.annotations?.materiaux ?? {}).map(x => <option key={x.id} value={x.id} translate="no">{x.nom}</option>)}
          </select> : critere === "genre" ? <select name="valeur" key={critere} required defaultValue={rMod?.valeur ?? ""}>
            <option value="">{t("planche.metre-classe.choisir")}</option>
            {GENRES.map(g => <option key={g} value={g}>{t(`planche.metre-classe.genre.${g}`)}</option>)}
          </select> : <input name="valeur" key={critere} required maxLength={160} defaultValue={rMod?.valeur}/>}
        </label>
        <label>{t("planche.metre-classe.categorie")}<select name="categorie" defaultValue={rMod?.categorieId}>{d.categories.map(c => <option key={c.id} value={c.id} translate="no">{intituleCategorie(c)}</option>)}</select></label>
        <label><input name="active" type="checkbox" defaultChecked={rMod?.active ?? true}/>{t("planche.metre-classe.active")}</label>
        <button type="submit">{t("planche.metre-classe.enregistrer")}</button>
      </form>}
      <button type="button" disabled={!resultat || !d.regles.some(r => r.active)} onClick={() => setApercu(preparerReglesMetre(modele, p))}>{t("planche.metre-classe.previsualiser")}</button>
      {apercu && (!apercu.ok ? <p role="status">{t("planche.metre-classe.limite")}</p> : <div data-metre-classe-apercu>
        <p role="status">{limites ? t("planche.metre-classe.perime") : t("planche.metre-classe.apercu", { n: String(apercu.propositions.length), c: String(apercu.conflits.length) })}</p>
        {!limites && apercu.propositions.length > 0 && <ul className="planche-metre-classe-apercu-liste">
          {apercu.propositions.map(a => <li key={JSON.stringify(a.chemin)}><span translate="no">{nomObjet(a.chemin)} : {nomCategorie(a.categorieId)}</span></li>)}
        </ul>}
        {!limites && apercu.conflits.length > 0 && <ul className="planche-metre-classe-apercu-liste">
          {apercu.conflits.map(c => <li key={JSON.stringify(c.chemin)}><span translate="no">{nomObjet(c.chemin)} : {c.categories.map(nomCategorie).join(" ; ")}</span></li>)}
        </ul>}
        {!lecture && <button type="button" disabled={!!limites || !apercu.propositions.length} onClick={() => {
          if (changer(confirmerReglesMetre(modele, apercu))) fermer();
        }}>{t("planche.metre-classe.confirmer")}</button>}
      </div>)}
      {note && <p role="status">{note}</p>}
    </Editeur>}
  </section>;
}
