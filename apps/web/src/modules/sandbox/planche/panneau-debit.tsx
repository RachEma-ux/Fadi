/**
 * Panneau « Liste de débit » de la Planche (lot L14, D-217) : les pièces de profilé groupées par section (source
 * complète), longueur et angles ; tri par colonne ; portée tout / sélection ; un clic sur une ligne sélectionne
 * exactement ses occurrences. Masse seulement avec une masse linéique sourcée ou une masse volumique déclarée avec sa
 * source ; sinon « non évaluée ». Barre du panneau : Renuméroter, Étiquettes, Effacer les étiquettes, Exporter le CSV.
 *
 * (F08, lot 1 ; maquettes f08-lot1a et 1b, validation 92) Deux onglets : Profilés (inchangé) et Panneaux — cotes finies et
 * de débit en mm au dixième (« ≈ » si la cote n'est pas un dixième exact), matière, chants par côté, fil ; totaux par
 * matière (format brut et source saisis, sinon « non évalué ») et chants par matière. Les commandes agissent sur l'onglet
 * ouvert. Aucun prix, aucune chute ni surcote.
 */
import { useEffect, useState } from "react";
import { type ColonneDebit, type ColonnePanneau, type CotePanneau, type Id, type LigneDebit, type LignePanneau, type MotifMasse, type SourceSection, type TotalChant, type TotalMatiere, type TableauExport, type LigneReservationBois, COTES_PANNEAU, cellulesDebit, cellulesDebitPanneaux, mmAuDixieme } from "@parcours/sandbox-planche-model";
import { OngletAssemblages, type DonneesDebitAssemblages } from "./onglet-assemblages";
import { LOCALE } from "../../../lib/i18n";
import { type CleMessage, LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_DEBIT, type Disponibilite, type IdCommandeDebit } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import type { ReglagesDebit } from "./reglages-debit";
import { imprimerTableau, type OuvrirFenetre } from "./imprimer-tableau";

const PICTO_IMPRIMER = { source: "tabler", nom: "printer", teinte: "objets" } as const;
const PICTO_CSV_RESERVATIONS = { source: "tabler", nom: "file-type-csv", teinte: "objets" } as const;
/** Nombres de réservations par genre (0 si absent). */
export const comptesReservations = (r: readonly LigneReservationBois[] = []) => ({
  tringles: String(r.find((x) => x.genre === "tringle")?.nombre ?? 0),
  coulisses: String(r.find((x) => x.genre === "coulisses")?.nombre ?? 0),
});

/** Source lisible et traduite : les noms, éditions, pages et lignes sont des données ; seuls les mots sont traduits. */
function texteSource(s: SourceSection): string {
  if (s.genre === "saisie") return t("planche.info.piece.saisie");
  return [s.source, s.edition, s.page ? t("planche.debit.source.page", { page: s.page }) : null, s.ligne ? t("planche.debit.source.ligne", { ligne: s.ligne }) : null].filter(Boolean).join(", ");
}

/** Motif de la masse, traduit. */
function texteMotif(m: MotifMasse): string {
  switch (m.genre) {
    case "sans-source":
      return t("planche.debit.motif-masse.sans-source");
    case "recoupee":
      return t("planche.debit.motif-masse.recoupee");
    case "assemblee":
      return t("planche.debit.motif-masse.assemblee");
    case "echelle":
      return t("planche.debit.motif-masse.echelle");
    case "catalogue":
      return t("planche.debit.motif-masse.catalogue", { source: [m.source, m.edition, m.page ? t("planche.debit.source.page", { page: m.page }) : null].filter(Boolean).join(", ") });
    case "volumique":
      return t("planche.debit.motif-masse.volumique", { source: m.source });
  }
}

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const nombre = (v: number, d = 3) => v.toLocaleString(LOCALE, { maximumFractionDigits: d });

export { REGLAGES_DEBIT_DEFAUT, type ReglagesDebit } from "./reglages-debit";

const COLONNES: readonly { id: ColonneDebit; cle: CleMessage }[] = [
  { id: "reperes", cle: "planche.debit.col.reperes" },
  { id: "designation", cle: "planche.debit.col.designation" },
  { id: "nombre", cle: "planche.debit.col.nombre" },
  { id: "longueurUnitaire", cle: "planche.debit.col.longueur-unitaire" },
  { id: "longueurTotale", cle: "planche.debit.col.longueur-totale" },
  { id: "angles", cle: "planche.debit.col.angles" },
  { id: "source", cle: "planche.debit.col.source" },
  { id: "masse", cle: "planche.debit.col.masse" },
];

const COLONNES_PANNEAUX: readonly { id: ColonnePanneau; cle: CleMessage }[] = [
  { id: "reperes", cle: "planche.debit.panneaux.col.repere" },
  { id: "designation", cle: "planche.debit.col.designation" },
  { id: "nombre", cle: "planche.debit.panneaux.col.nombre" },
  { id: "finie", cle: "planche.debit.panneaux.col.finie" },
  { id: "debit", cle: "planche.debit.panneaux.col.debit" },
  { id: "materiau", cle: "planche.debit.panneaux.col.matiere" },
  { id: "chants", cle: "planche.debit.panneaux.col.chants" },
  { id: "fil", cle: "planche.debit.panneaux.col.fil" },
];

/** Données de l'onglet Panneaux (F08, lot 1), calculées par la Planche. */
export interface DonneesDebitPanneaux {
  readonly lignes: readonly LignePanneau[];
  readonly totaux: readonly TotalMatiere[];
  readonly chants: readonly TotalChant[];
  readonly nomMatiere: (id: Id) => string;
  /** Skrine, M2 : réservations de quincaillerie (tringles, coulisses), comptées à part, jamais comme panneaux. */
  readonly reservations?: readonly LigneReservationBois[];
  /** Télécharge le CSV des réservations, fichier séparé du gabarit de découpe. */
  readonly onCsvReservations?: () => void;
  /** Format brut (« longueur × largeur » en mm, vide = effacé) ou source de la matière, saisis dans les totaux. */
  readonly onMatiere: (id: Id, valeurs: { readonly format?: string; readonly source?: string }) => void;
}

/** Cotes en mm au dixième, « ≈ » devant si l'une n'est pas un dixième exact. */
function cotes(valeurs: readonly number[]): string {
  const d = valeurs.map((v) => mmAuDixieme(v, SEPARATEUR));
  return `${d.some((x) => x.approx) ? "≈ " : ""}${d.map((x) => x.texte).join(" × ")}`;
}
const SEPARATEUR: "." | "," = (1.5).toLocaleString(LOCALE).includes(",") ? "," : ".";
const texteChants = (l: LignePanneau) => COTES_PANNEAU.map((c: CotePanneau) => (l.chants[c] ? mmAuDixieme(l.chants[c]!.epaisseur, SEPARATEUR).texte : "—")).join(" · ");
const formatMm = (f: TotalMatiere["format"]) => (f ? `${Math.round(f.longueur * 10000) / 10} × ${Math.round(f.largeur * 10000) / 10}`.replace(/\./g, SEPARATEUR) : "");

/** Champ validé à la sortie ou par Entrée (valeur de départ resynchronisée quand le modèle change). */
function ChampValide({ valeur, fige, libelle, aide, onValider, ...data }: { valeur: string; fige: boolean; libelle: string; aide?: string; onValider: (v: string) => void; [k: `data-${string}`]: unknown }) {
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const valider = () => {
    if (texte !== valeur) onValider(texte);
  };
  return <input value={texte} disabled={fige} aria-label={libelle} placeholder={aide} size={11} onChange={(e) => setTexte(e.target.value)} onBlur={valider} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") valider(); }} {...data} />;
}

/** Fil écrit au débit imprimé : la valeur du CSV, dans la langue de l'écran. */
const texteFilImprime = (v: string) => (v === "libre" ? t("planche.debit.panneaux.fil.libre") : v === "longueur" ? t("planche.debit.imprimer.fil.longueur") : v === "largeur" ? t("planche.debit.imprimer.fil.largeur") : v);
const COLONNES_IMPRIMEES_PANNEAUX = ["repere", "designation", "matiere", "epaisseur", "longueur-debit", "largeur-debit", "quantite", "fil", "chant-L1", "chant-L2", "chant-l1", "chant-l2"] as const;
const COLONNES_IMPRIMEES_PROFILES = ["reperes", "designation", "nombre", "longueur-unitaire", "longueur-totale", "angles", "source", "masse"] as const;
const entetesImprimes = (cols: readonly string[]) => cols.map((c) => t(`planche.debit.imprimer.col.${c}` as CleMessage));
const langueImprimee = (): "fr" | "en" => (LANGUE_INTERFACE === "en" ? "en" : "fr");

/**
 * Skrine : débit imprimable, onglet ouvert. Mêmes cellules et mêmes nombres que le CSV (cellulesDebitPanneaux,
 * cellulesDebit), même rendu HTML que les nomenclatures (tableauHtml). En-têtes, mots (fil, source, non évaluée, total)
 * et virgule décimale dans la langue de l'écran ; le CSV garde son gabarit français. Panneaux : la quantité totale s'ajoute
 * en pied, les pièces mises à l'échelle (écartées du débit) sont comptées et nommées sous le tableau ; profilés : le pied
 * du CSV.
 */
export function tableauDebitImprimable(onglet: "profiles" | "panneaux", profiles: readonly LigneDebit[], panneaux: Pick<DonneesDebitPanneaux, "lignes" | "nomMatiere" | "reservations">): TableauExport | null {
  const fr = langueImprimee() === "fr";
  // Mêmes nombres que le CSV ; en français, la virgule décimale (le CSV garde le point).
  const nombreImprime = (v: string | number): string | number => (fr && typeof v === "number" ? String(v).replace(".", ",") : v);
  const texteImprime = (v: string): string => (fr ? v.replace(/(^|\s)(-?\d+)\.(\d+)$/, "$1$2,$3") : v);
  if (onglet === "panneaux") {
    const lignes = cellulesDebitPanneaux(panneaux.lignes, panneaux.nomMatiere).map((l) => l.map((c, i) => {
      const col = COLONNES_IMPRIMEES_PANNEAUX[i]!;
      if (col === "fil") return texteFilImprime(c);
      return col === "repere" || col === "designation" || col === "matiere" ? c : texteImprime(c);
    }));
    // Pièces mises à l'échelle : écartées comme au CSV (leurs cotes ne sont pas des cotes de découpe), mais comptées et
    // nommées sous le tableau, à côté du total : la feuille ne se lit jamais comme complète à tort.
    const ecartees = panneaux.lignes.filter((l) => l.miseAEchelle);
    if (lignes.length === 0 && ecartees.length === 0) return null;
    const quantite = COLONNES_IMPRIMEES_PANNEAUX.indexOf("quantite");
    const pieces = ecartees.reduce((s, l) => s + l.nombre, 0);
    const total = COLONNES_IMPRIMEES_PANNEAUX.map((_, i) => (i === 0 ? t("planche.debit.imprimer.total") : i === 1 && pieces ? t(pieces === 1 ? "planche.debit.imprimer.total.ecartees.un" : "planche.debit.imprimer.total.ecartees", { n: String(pieces) }) : i === quantite ? String(lignes.reduce((s, l) => s + Number(l[quantite]), 0)) : ""));
    const noms = ecartees.map((l) => [l.reperes.join(", "), l.designation].filter(Boolean).join(" ") + (l.nombre > 1 ? ` × ${l.nombre}` : "")).join(" ; ");
    const notes = pieces ? [t(pieces === 1 ? "planche.debit.imprimer.ecartees.un" : "planche.debit.imprimer.ecartees", { n: String(pieces), noms })] : [];
    // Réservations de quincaillerie (M2) : sous le tableau, jamais dans ses lignes.
    if (panneaux.reservations?.length) notes.push(t("planche.debit.imprimer.reservations", comptesReservations(panneaux.reservations)));
    return { titre: t("planche.debit.imprimer.titre"), langue: langueImprimee(), entetes: entetesImprimes(COLONNES_IMPRIMEES_PANNEAUX), lignes, total, notes };
  }
  if (profiles.length === 0) return null;
  const c = cellulesDebit(profiles);
  return {
    titre: t("planche.debit.imprimer.titre.profiles"),
    langue: langueImprimee(),
    entetes: entetesImprimes(COLONNES_IMPRIMEES_PROFILES),
    lignes: c.lignes.map(([r, d, n, u, lt, a, src, m]) => [r, d, n, nombreImprime(u), nombreImprime(lt), fr ? a.replace(/\./g, ",") : a, texteSource(src), m === null ? t("planche.debit.non-evaluee") : nombreImprime(m)]),
    total: [t("planche.debit.imprimer.total"), t(c.total.lignes === 1 ? "planche.debit.imprimer.lignes.un" : "planche.debit.imprimer.lignes", { n: String(c.total.lignes) }), c.total.pieces, "", nombreImprime(c.total.longueur), "", "", ""],
  };
}

export function PanneauDebit({
  lignes,
  panneaux,
  assemblages,
  reglages,
  onReglages,
  onLigne,
  executer,
  disponibilite,
  lecture,
  note,
  ouvrirImpression,
}: {
  lignes: readonly LigneDebit[];
  panneaux: DonneesDebitPanneaux;
  /** (F08.10) Onglet Assemblages. */
  assemblages: DonneesDebitAssemblages;
  reglages: ReglagesDebit;
  onReglages: (r: ReglagesDebit) => void;
  onLigne: (l: { readonly chemins: readonly (readonly Id[])[] }) => void;
  executer: (id: IdCommandeDebit) => void;
  disponibilite: (id: IdCommandeDebit) => Disponibilite;
  lecture: boolean;
  note: string | null;
  /** Ouverture de la fenêtre d'impression (essais) ; par défaut, celle du navigateur. */
  ouvrirImpression?: OuvrirFenetre;
}) {
  const [impressionBloquee, setImpressionBloquee] = useState(false);
  // Assemblages (F08.10) : pas de tableau imprimable pour cet onglet, le bouton reste désactivé.
  const imprimable = reglages.onglet === "assemblages" ? null : tableauDebitImprimable(reglages.onglet, lignes, panneaux);
  const champ = (cle: keyof ReglagesDebit, libelle: string, attrs: Record<string, string> = {}) => (
    <label className="planche-debit-champ">
      <span>{libelle}</span>
      <input value={String(reglages[cle] ?? "")} disabled={lecture && cle !== "masseVolumique" && cle !== "sourceMasse"} onKeyDown={arreter} onChange={(e) => onReglages({ ...reglages, [cle]: e.target.value })} {...attrs} />
    </label>
  );
  const totalL = lignes.reduce((s, l) => s + l.longueurTotale, 0);
  const totalN = lignes.reduce((s, l) => s + l.nombre, 0);
  const totalP = panneaux.lignes.reduce((s, l) => s + l.nombre, 0);
  const onglet = reglages.onglet;
  return (
    <div className="planche-debit" data-planche-debit data-planche-debit-onglet-ouvert={onglet}>
      <div className="planche-reseaux-onglets planche-debit-onglets" role="tablist" aria-label={t("planche.debit.onglets")}>
        {(["profiles", "panneaux", "assemblages"] as const).map((o) => (
          <button key={o} type="button" role="tab" aria-selected={onglet === o} className={onglet === o ? "actif" : ""} onClick={() => onReglages({ ...reglages, onglet: o })} data-planche-debit-onglet={o}>
            {t(`planche.debit.onglet.${o}`, { nombre: String(o === "profiles" ? totalN : o === "panneaux" ? totalP : assemblages.lignes.reduce((s, l) => s + l.nombre, 0)) })}
          </button>
        ))}
      </div>
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.debit.barre")}>
        {COMMANDES_DEBIT.filter((c) => c.id !== "liste-debit").map((c) => {
          const d = disponibilite(c.id);
          return (
            <button key={c.id} type="button" disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(c.id)} data-planche-commande={c.id}>
              <Pictogramme picto={c.picto} /> {t(c.court)}
            </button>
          );
        })}
        <button type="button" disabled={!imprimable} title={t("planche.debit.imprimer")} aria-label={t("planche.debit.imprimer")} onClick={() => imprimable && setImpressionBloquee(!imprimerTableau(imprimable, ouvrirImpression))} data-planche-debit-imprimer>
          <Pictogramme picto={PICTO_IMPRIMER} /> {t("planche.debit.court.imprimer")}
        </button>
      </div>
      {impressionBloquee && <p className="inspecteur-aide" role="alert" data-planche-debit-impression-bloquee>{t("planche.debit.imprimer.bloquee")}</p>}
      <div className="planche-debit-reglages">
        <label className="planche-debit-champ">
          <span>{t("planche.debit.portee")}</span>
          <select value={reglages.portee} onKeyDown={arreter} onChange={(e) => onReglages({ ...reglages, portee: e.target.value === "selection" ? "selection" : "tout" })} data-planche-debit-portee>
            <option value="tout">{t("planche.debit.portee.tout")}</option>
            <option value="selection">{t("planche.debit.portee.selection")}</option>
          </select>
        </label>
        {champ("prefixe", t("planche.debit.prefixe"), { "data-planche-debit-prefixe": "", maxLength: "12" })}
        {champ("depart", t("planche.debit.depart"), { "data-planche-debit-depart": "", inputMode: "numeric" })}
        {onglet === "profiles" && champ("masseVolumique", t("planche.debit.masse-volumique"), { "data-planche-debit-rho": "", inputMode: "decimal" })}
        {onglet === "profiles" && champ("sourceMasse", t("planche.debit.source-masse"), { "data-planche-debit-rho-source": "", placeholder: t("planche.debit.source-masse.aide") })}
      </div>
      {onglet === "assemblages" ? (
        <OngletAssemblages donnees={assemblages} lecture={lecture} />
      ) : onglet === "panneaux" ? (
        <OngletPanneaux donnees={panneaux} reglages={reglages} onReglages={onReglages} onLigne={onLigne} lecture={lecture} />
      ) : lignes.length === 0 ? (
        <p className="inspecteur-aide" data-planche-debit-vide>{t("planche.debit.vide")}</p>
      ) : (
        <table className="planche-debit-table">
          <thead>
            <tr>
              {COLONNES.map((c) => {
                const actif = reglages.tri?.colonne === c.id;
                return (
                  <th key={c.id} aria-sort={actif ? (reglages.tri!.sens === 1 ? "ascending" : "descending") : "none"}>
                    <button type="button" onClick={() => onReglages({ ...reglages, tri: { colonne: c.id, sens: actif && reglages.tri!.sens === 1 ? -1 : 1 } })} data-planche-debit-tri={c.id}>
                      {t(c.cle)}
                      {actif ? (reglages.tri!.sens === 1 ? " ▲" : " ▼") : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={l.cle} tabIndex={0} onClick={() => onLigne(l)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onLigne(l))} title={t("planche.debit.ligne.aide")} data-planche-debit-ligne={i}>
                <td>{l.reperes.join(", ")}</td>
                <td>{l.designation}</td>
                <td>{l.nombre}</td>
                <td>{nombre(l.longueurUnitaire)} m</td>
                <td>{nombre(l.longueurTotale)} m</td>
                <td>{`${nombre(l.angles[0], 1)}° / ${nombre(l.angles[1], 1)}°`}</td>
                <td translate="no">{texteSource(l.source)}</td>
                <td title={texteMotif(l.motifMasse)} data-planche-debit-masse>{l.masse === null ? t("planche.debit.non-evaluee") : `${nombre(l.masse, 2)} kg`}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>{t("planche.debit.total", { lignes: String(lignes.length) })}</td>
              <td>{totalN}</td>
              <td />
              <td data-planche-debit-total>{nombre(totalL)} m</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      )}
      {note && <p className="inspecteur-aide" role="status" data-planche-debit-note>{note}</p>}
    </div>
  );
}

/** Onglet Panneaux (F08, lot 1 ; maquette f08-lot1a). */
function OngletPanneaux({ donnees, reglages, onReglages, onLigne, lecture }: { donnees: DonneesDebitPanneaux; reglages: ReglagesDebit; onReglages: (r: ReglagesDebit) => void; onLigne: (l: LignePanneau) => void; lecture: boolean }) {
  const { lignes, totaux, chants, nomMatiere, onMatiere } = donnees;
  if (lignes.length === 0) return <p className="inspecteur-aide" data-planche-debit-vide>{t("planche.debit.panneaux.vide")}</p>;
  const tri = reglages.triPanneaux;
  const matiere = (id: Id | null) => (id ? nomMatiere(id) : t("planche.debit.panneaux.sans-matiere"));
  return (
    <>
      <table className="planche-debit-table" data-planche-debit-panneaux>
        <thead>
          <tr>
            {COLONNES_PANNEAUX.map((c) => {
              const actif = tri?.colonne === c.id;
              return (
                <th key={c.id} aria-sort={actif ? (tri!.sens === 1 ? "ascending" : "descending") : "none"}>
                  <button type="button" onClick={() => onReglages({ ...reglages, triPanneaux: { colonne: c.id, sens: actif && tri!.sens === 1 ? -1 : 1 } })} data-planche-debit-tri={c.id}>
                    {t(c.cle)}
                    {actif ? (tri!.sens === 1 ? " ▲" : " ▼") : ""}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={l.cle} tabIndex={0} onClick={() => onLigne(l)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onLigne(l))} title={t("planche.debit.ligne.aide")} data-planche-debit-ligne={i}>
              <td>{l.reperes.join(", ")}</td>
              <td>{l.designation}</td>
              <td data-planche-debit-nombre>{l.nombre}</td>
              <td data-planche-debit-finie title={l.miseAEchelle ? t("planche.debit.panneaux.echelle.aide") : undefined}>
                {l.miseAEchelle ? <span data-planche-debit-echelle>{t("planche.debit.panneaux.echelle")}</span> : cotes([l.longueur, l.largeur, l.epaisseur])}
                {l.epaisseurDiffere && <small title={t("planche.debit.panneaux.ecart.aide")} data-planche-debit-ecart> {t("planche.debit.panneaux.ecart")}</small>}
              </td>
              <td data-planche-debit-coupe>{l.miseAEchelle ? t("planche.debit.panneaux.non-evalue") : <b>{cotes([l.debit.longueur, l.debit.largeur])}</b>}</td>
              <td translate="no">{matiere(l.materiau)}</td>
              <td data-planche-debit-chants>{texteChants(l)}</td>
              <td data-planche-debit-fil={l.filVerrouille ? l.fil : "libre"}>
                {l.filVerrouille ? (
                  <>
                    {l.fil === "longueur" ? "L" : "l"}{" "}
                    <span role="img" aria-label={t("planche.panneau.fil.verrouille")} title={t("planche.panneau.fil.verrouille")}>
                      <IconeSandbox nom="verrou" />
                    </span>
                  </>
                ) : (
                  t("planche.debit.panneaux.fil.libre")
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>{t("planche.debit.total", { lignes: String(lignes.length) })}</td>
            <td data-planche-debit-total-pieces>{lignes.reduce((s, l) => s + l.nombre, 0)}</td>
            <td colSpan={5} />
          </tr>
        </tfoot>
      </table>
      <p className="inspecteur-aide">{t("planche.debit.panneaux.aide")}</p>
      {!!donnees.reservations?.length && (
        <div className="planche-debit-reservations" data-planche-debit-reservations>
          <p>{t("planche.debit.reservations", comptesReservations(donnees.reservations))}</p>
          {donnees.onCsvReservations && (
            <button type="button" onClick={donnees.onCsvReservations} data-planche-debit-reservations-csv>
              <Pictogramme picto={PICTO_CSV_RESERVATIONS} /> {t("planche.debit.reservations.csv")}
            </button>
          )}
        </div>
      )}
      <table className="planche-debit-table" data-planche-debit-totaux>
        <thead>
          <tr>
            <th>{t("planche.debit.panneaux.totaux")}</th>
            <th>{t("planche.panneau.epaisseur")}</th>
            <th>{t("planche.debit.panneaux.format")}</th>
            <th>{t("planche.debit.col.source")}</th>
            <th>{t("planche.debit.panneaux.pieces")}</th>
            <th>{t("planche.debit.panneaux.surface")}</th>
          </tr>
        </thead>
        <tbody>
          {totaux.map((x) => (
            <tr key={x.materiau ?? ""} data-planche-debit-total-matiere={x.materiau ?? ""}>
              <td translate="no">{matiere(x.materiau)}</td>
              <td>{x.epaisseur === null ? t("planche.debit.panneaux.non-evalue") : `${mmAuDixieme(x.epaisseur, SEPARATEUR).texte} mm`}</td>
              <td>
                {x.materiau ? (
                  <>
                    <ChampValide valeur={formatMm(x.format)} fige={lecture} libelle={`${t("planche.debit.panneaux.format")} · ${matiere(x.materiau)}`} aide={t("planche.debit.panneaux.non-evalue")} onValider={(v) => onMatiere(x.materiau!, { format: v })} data-planche-debit-format={x.materiau} /> mm
                  </>
                ) : (
                  t("planche.debit.panneaux.non-evalue")
                )}
              </td>
              <td>{x.materiau ? <ChampValide valeur={x.source ?? ""} fige={lecture} libelle={`${t("planche.debit.col.source")} · ${matiere(x.materiau)}`} onValider={(v) => onMatiere(x.materiau!, { source: v })} data-planche-debit-source={x.materiau} /> : null}</td>
              <td>{x.pieces}</td>
              <td data-planche-debit-surface>{x.surface === null ? t("planche.debit.panneaux.non-evaluee") : <b>{x.surface.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²</b>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {chants.length > 0 && (
        <table className="planche-debit-table" data-planche-debit-chants-matiere>
          <thead>
            <tr>
              <th>{t("planche.debit.panneaux.chants")}</th>
              <th>{t("planche.panneau.epaisseur")}</th>
              <th>{t("planche.debit.panneaux.longueur")}</th>
            </tr>
          </thead>
          <tbody>
            {chants.map((c) => (
              <tr key={`${c.matiere ?? ""}|${c.epaisseur}`}>
                <td translate="no">{c.matiere ?? t("planche.debit.panneaux.sans-matiere")}</td>
                <td>{mmAuDixieme(c.epaisseur, SEPARATEUR).texte} mm</td>
                <td data-planche-debit-chant-longueur><b>{c.longueur.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="inspecteur-aide">{t("planche.debit.panneaux.pied")}</p>
    </>
  );
}
