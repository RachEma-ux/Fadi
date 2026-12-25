/**
 * Recalcul des surfaces par un tiers (cas 4, C3.4e ; maquette `cas-4/maquettes-25-12/recalcul/`) : `/recalcul-surfaces`,
 * sans compte. La page ne montre que le fichier que la personne ouvre. Il est lu ici : aucune requête, aucune erreur
 * remontée, rien n'est gardé après la fermeture. Tous ses textes sont affichés comme du texte.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { FORMAT_RECALCUL, LIMITES_RECALCUL, constaterRecalcul, csvRecalcul, lireRecalcul, recalculer, type CategorieRecalcul, type ConstatRecalcul, type FichierRecalcul, type LigneRecalcul, type RefusRecalcul } from "@parcours/sandbox-planche-model";
import { ChoixLangue } from "../../../components/ChoixLangue";
import { NOMBRES, nombreEcran } from "../../../lib/i18n";
import { t, tn } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { dateHeure } from "../planche/date-heure";
import { SectionPliable } from "../planche/section-pliable";
import "./page-recalcul.css";

type Etat = { genre: "vide" } | { genre: "lecture" } | { genre: "refus"; motif: RefusRecalcul; nom: string } | { genre: "lu"; nom: string; fichier: FichierRecalcul };

// La page est sous translate="no" (elle cite des noms du fichier) : ses nombres s'écrivent dans la langue de l'écran.
const ecrit = (n: number, min: number, max: number) => nombreEcran(n.toLocaleString(NOMBRES, { minimumFractionDigits: min, maximumFractionDigits: max }));
const entier = (n: number) => ecrit(n, 0, 0);
const m2 = (n: number) => ecrit(n, 2, 2);
/** Un écart ne s'affiche jamais « 0,00 » s'il n'est pas nul. */
const ecartEcrit = (n: number) => ecrit(n, 2, n !== 0 && Math.abs(n) < 0.005 ? 6 : 2);
const surface = (n: number | null) => (n === null ? <b className="recalcul-absent">{t("recalcul.non-evaluee")}</b> : t("recalcul.surface", { surface: m2(n) }));
const nomLocal = (l: LigneRecalcul) => [l.numero, l.nom].filter(Boolean).join(" · ") || "—";

function Case({ titre, faute = false, children }: { titre: string; faute?: boolean; children: ReactNode }) {
  return <td data-titre={titre}><span className={faute ? "recalcul-faute" : undefined}>{children}</span></td>;
}
const ecart = (n: number | null) => (n === null ? "—" : t("recalcul.surface", { surface: ecartEcrit(n) }));

/** Le local en cause n'est nommé que si le recalcul diffère du fichier : un écart avec une surface citée porte sur un total. */
function resumeCategories(c: ConstatRecalcul): string {
  switch (c.genre) {
    case "locaux": return c.locaux.length === 1 ? t("recalcul.resume.ecart", { local: nomLocal(c.locaux[0]!), ecart: ecartEcrit(c.locaux[0]!.ecart!) })
      : tn("recalcul.resume.ecarts", c.locaux.length, { nombre: entier(c.locaux.length) });
    case "total": return t("recalcul.resume.ecart-total", { categorie: c.categorie, ecart: ecartEcrit(c.ecart) });
    case "total-absent": case "total-sans-recalcul": return t(`recalcul.resume.${c.genre}`, { categorie: c.categorie });
    case "non-evaluees": return tn("recalcul.resume.non-evaluee", c.nombre, { nombre: entier(c.nombre) });
    case "identique": return t("recalcul.resume.identiques");
  }
}

function resumeLocaux(lignes: readonly LigneRecalcul[]): { texte: string; alerte: boolean } {
  const locaux = [...new Map(lignes.map((l) => [l.local, l])).values()];
  const absents = locaux.filter((l) => l.recalculee === null).length, identiques = locaux.filter((l) => l.ecart === 0).length;
  const texte = t("recalcul.resume.locaux", { identiques: entier(identiques), nombre: entier(locaux.length) });
  return { texte: absents ? `${texte}, ${tn("recalcul.resume.locaux.non-evalues", absents, { nombre: entier(absents) })}` : texte, alerte: identiques < locaux.length };
}

function Categories({ categories }: { categories: readonly CategorieRecalcul[] }) {
  return <>
    <table className="recalcul-tableau">
      <thead><tr>{(["categorie", "recalculee", "dans-fichier", "citee", "ecart-citee"] as const).map((c) => <th key={c} scope="col">{t(`recalcul.${c}`)}</th>)}</tr></thead>
      <tbody>{categories.flatMap((c) => (c.citees.length ? c.citees : [null]).map((x, i) => (
        <tr key={`${c.categorie}/${i}`} data-recalcul-categorie={c.categorie}>
          <th scope="row"><bdi>{c.categorie}</bdi><small><bdi>{c.sources.join(", ") || t("recalcul.sans-regle")}</bdi></small>
            {x && <small>{t(`recalcul.document.${x.document}`)} : <bdi>{x.source}</bdi></small>}</th>
          <Case titre={t("recalcul.recalculee")}>{surface(c.recalculee)}</Case>
          <Case titre={t("recalcul.dans-fichier")} faute={c.recalculee !== null && c.ecart !== 0}>{surface(c.dansFichier)}</Case>
          <Case titre={t("recalcul.citee")}>{x ? surface(x.surface) : "—"}</Case>
          <Case titre={t("recalcul.ecart-citee")}>{ecart(x?.ecart ?? null)}</Case>
        </tr>)))}</tbody>
    </table>
    <p className="recalcul-note">{t("recalcul.tolerance")}</p>
  </>;
}

function Locaux({ lignes }: { lignes: readonly LigneRecalcul[] }) {
  return <table className="recalcul-tableau">
    <thead><tr>{(["local", "recalculee", "dans-fichier", "ecart", "part", "retenue"] as const).map((c) => <th key={c} scope="col">{t(`recalcul.${c}`)}</th>)}</tr></thead>
    <tbody>{lignes.map((l, i) => (
      <tr key={i} data-recalcul-local={l.local}>
        <th scope="row"><bdi>{nomLocal(l)}</bdi><small><bdi>{l.categorie}</bdi>{l.motif && `, ${t(`recalcul.motif.${l.motif}`)}`}</small></th>
        <Case titre={t("recalcul.recalculee")}>{surface(l.recalculee)}</Case>
        <Case titre={t("recalcul.dans-fichier")} faute={!!l.ecart}>{surface(l.dansFichier)}</Case>
        <Case titre={t("recalcul.ecart")} faute={!!l.ecart}>{ecart(l.ecart)}</Case>
        <Case titre={t("recalcul.part")}>{t("recalcul.pourcentage", { part: ecrit(l.pourcentage, 0, 6) })}</Case>
        <Case titre={t("recalcul.retenue")}>{surface(l.retenue)}</Case>
      </tr>))}</tbody>
  </table>;
}

function Resultat({ nom, fichier, ouvrir }: { nom: string; fichier: FichierRecalcul; ouvrir: () => void }) {
  const recalcul = useMemo(() => recalculer(fichier), [fichier]), { lignes, categories } = recalcul;
  const constat = constaterRecalcul(recalcul), rl = resumeLocaux(lignes);
  const horsCategorie = fichier.locaux.length - new Set(fichier.parts.map((p) => p.local)).size;
  function exporter() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csvRecalcul(fichier)], { type: "text/csv;charset=utf-8" }));
    a.download = t("recalcul.fichier");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  }
  return <>
    <div className="recalcul-carte recalcul-fichier">
      <div>
        <h1><Pictogramme picto={{ source: "tabler", nom: "calculator", teinte: "info" }} /><bdi>{nom}</bdi></h1>
        <p>{t("recalcul.emis", { date: dateHeure(fichier.emisLe) })}</p>
        <p>{t("recalcul.non-signe")}</p>
      </div>
      <div className="recalcul-actions">
        <button type="button" className="recalcul-principal" onClick={ouvrir}>{t("recalcul.ouvrir")}</button>
        <button type="button" onClick={exporter}>{t("recalcul.exporter")}</button>
      </div>
    </div>
    <SectionPliable nom="recalcul-categories" titre={t("recalcul.categories")} resume={<bdi>{resumeCategories(constat)}</bdi>} alerte={constat.genre !== "identique"}><Categories categories={categories} /></SectionPliable>
    <SectionPliable nom="recalcul-locaux" titre={t("recalcul.locaux")} resume={rl.texte} alerte={rl.alerte}><Locaux lignes={lignes} />
      {horsCategorie > 0 && <p className="recalcul-note">{tn("recalcul.hors-categorie", horsCategorie, { nombre: entier(horsCategorie) })}</p>}</SectionPliable>
  </>;
}

const messageRefus = (motif: RefusRecalcul, nom: string) =>
  t(`recalcul.refus.${motif}`, { nom, format: FORMAT_RECALCUL, max: entier(LIMITES_RECALCUL.octets / 1_000_000), local: entier(LIMITES_RECALCUL.sommetsParLocal), total: entier(LIMITES_RECALCUL.sommets) });

export function PageRecalcul() {
  const [etat, setEtat] = useState<Etat>({ genre: "vide" });
  const champ = useRef<HTMLInputElement>(null), tour = useRef(0);
  const choisir = () => champ.current?.click();
  async function lire(f: File | undefined) {
    if (!f) return;
    // Un second fichier ouvert pendant la lecture du premier l'emporte.
    const mien = ++tour.current;
    if (f.size > LIMITES_RECALCUL.octets) return setEtat({ genre: "refus", motif: "trop-lourd", nom: f.name });
    setEtat({ genre: "lecture" });
    const texte = await f.text().catch(() => null);
    if (mien !== tour.current) return;
    const lu = texte === null ? { ok: false as const, motif: "illisible" as const } : lireRecalcul(texte);
    setEtat(lu.ok ? { genre: "lu", nom: f.name, fichier: lu.fichier } : { genre: "refus", motif: lu.motif, nom: f.name });
  }
  return (
    // Tout texte vient de t() ou du fichier : le traducteur de la page n'y touche pas.
    <div className="recalcul" data-recalcul={etat.genre} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void lire(e.dataTransfer.files[0]); }}>
      <header>
        <div translate="no"><b>Fadi · {t("recalcul.titre")}</b><p>{t("recalcul.sous-titre")}</p></div>
        <ChoixLangue className="recalcul-langue" />
      </header>
      <main translate="no">
        <input ref={champ} type="file" accept=".json,application/json" hidden aria-label={t("recalcul.ouvrir")} onChange={(e) => { void lire(e.target.files?.[0]); e.target.value = ""; }} />
        {etat.genre === "refus" && <div className="recalcul-refus" role="alert"><b>{t("recalcul.refus")}</b><bdi>{messageRefus(etat.motif, etat.nom)}</bdi></div>}
        {etat.genre === "lecture" && <p role="status">{t("recalcul.lecture")}</p>}
        {etat.genre === "lu" ? <Resultat key={tour.current} nom={etat.nom} fichier={etat.fichier} ouvrir={choisir} /> : etat.genre !== "lecture" && <>
          <div className="recalcul-zone">
            <p>{t("recalcul.deposer")}<br />{t("recalcul.ou")}</p>
            <button type="button" className="recalcul-principal" onClick={choisir}>{t("recalcul.ouvrir")}</button>
          </div>
          <p className="recalcul-note">{t("recalcul.aide")}</p>
        </>}
      </main>
    </div>
  );
}
