import { LigneCoutVariantes, utiliserComparaisonChiffrage, type SourceComparaisonChiffrage } from "./chiffrage-comparaison";
/**
 * Variantes nommées de la Planche (cas 4, lot C1, étape 5 : D3-F3-027 ; maquettes `c1-etape-5a-variantes.png` et
 * `c1-etape-5b-comparer.png`) : sélecteur posé dans la vue (réglage, sans raccourci propre), panneau « Variantes »
 * (Ctrl+Maj+Espace, Maj+B, Maj+V) et comparatif base / variantes. Composants purs : la Planche applique les opérations,
 * un pas d'annulation chacune.
 */
import type { ReactNode } from "react";
import { type ColonneComparatif, type Id, type Pictogramme as PictogrammeSandbox, type Variante } from "@parcours/sandbox-planche-model";
import { type KeyboardEvent, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { afficherRaccourci } from "./outils-planche";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_NIVEAUX, type Disponibilite, type IdCommandeNiveau } from "./commandes-objets";

const arreter = (e: KeyboardEvent) => e.stopPropagation();
const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
const nombre = (v: number, d = 1): string => v.toFixed(d).replace(".", separateur());

/** Sélecteur de variante posé dans la vue : un clic change de variante (un pas d'annulation). */
export function SelecteurVariante({ variantes, active, picto, lecture, onChoisir, onComparer }: { variantes: readonly Variante[]; active: Id | null; picto: PictogrammeSandbox; lecture: boolean; onChoisir: (id: Id | null) => void; onComparer: () => void }) {
  return (
    <div className="planche-variante" role="group" aria-label={t("planche.variantes.selecteur")} onPointerDown={(e) => e.stopPropagation()} onKeyDown={arreter} data-planche-variante={active ?? "base"}>
      <Pictogramme picto={picto} />
      <b>{t("planche.variantes.selecteur")}</b>
      <span className="planche-variante-choix">
        {[null, ...variantes.map((v) => v.id)].map((id) => {
          const v = variantes.find((x) => x.id === id);
          return (
            <button key={id ?? "base"} type="button" aria-pressed={id === active} disabled={lecture} className={id === active ? "est-choisi" : undefined} onClick={() => onChoisir(id)} data-planche-variante-choix={id ?? "base"}>
              {v ? <span translate="no">{v.nom}</span> : t("planche.variantes.base")}
            </button>
          );
        })}
      </span>
      <button type="button" className="planche-variante-comparer-tactile" onClick={onComparer}
        title={t("planche.variantes.comparer.titre")} aria-label={t("planche.variantes.comparer.titre")} data-planche-variante-comparer-tactile="">
        <Pictogramme picto={COMMANDES_NIVEAUX.find(c => c.id === "comparer-variantes")!.picto} />
      </button>
    </div>
  );
}

/** Panneaux qui comptent ou exportent la Planche : ils nomment la variante lue (la base et la variante active). */
const PANNEAUX_COMPTES: ReadonlySet<string> = new Set(["debit", "chiffrage", "metre-classe", "metres", "locaux", "reseaux-electriques", "ifc-structure", "echange-export", "lot-echange", "menuiseries", "plan-de-vol", "scene-presentation", "publication", "reserves"]);

/** « Variante : A » en tête d'un panneau qui compte ou exporte ; rien si la Planche n'a pas de variante. */
export function VarianteComptee({ panneau, variantes }: { panneau: string; variantes: readonly Variante[] }) {
  if (variantes.length === 0 || !PANNEAUX_COMPTES.has(panneau)) return null;
  const active = variantes.find((v) => v.active);
  return (
    <p className="planche-variante-comptee" data-planche-variante-comptee={active?.id ?? "base"}>
      <Pictogramme picto={COMMANDES_NIVEAUX.find((c) => c.id === "variantes")!.picto} />
      <span>{t("planche.variantes.selecteur")}{LANGUE_INTERFACE === "en" ? ": " : " : "}<b translate={active ? "no" : undefined}>{active ? active.nom : t("planche.variantes.base")}</b></span>
    </p>
  );
}

/** Bouton d'une commande des variantes : son icône, son nom, son raccourci en bulle, sa disponibilité (avec motif). */
function BoutonCommande({ id, texte, executer, disponibilite, donnees }: { id: IdCommandeNiveau; texte: string; executer: (id: IdCommandeNiveau) => void; disponibilite: (id: IdCommandeNiveau) => Disponibilite; donnees: Record<string, string> }) {
  const c = COMMANDES_NIVEAUX.find((x) => x.id === id)!;
  const d = disponibilite(id);
  const bulle = `${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` : ${t(d.motif as "planche.variantes.motif.base")}` : ""}`;
  return (
    <button type="button" disabled={!d.disponible} title={bulle} aria-label={t(c.libelle)} onClick={() => executer(id)} data-planche-commande={id} {...donnees}>
      <Pictogramme picto={c.picto} />
      {texte}
    </button>
  );
}

/** Rang d'une variante en attente de « Retenir » : son aperçu, avant accord. */
export interface ApercuRetenir {
  readonly id: Id;
  readonly nom: string;
  readonly ajoutees: number;
  readonly effaces: number;
  /** Bâtiments du site masqués par la variante : ils reviennent, jamais effacés (GEO-007). */
  readonly batiments: number;
}

export function PanneauVariantes({
  variantes,
  active,
  propres,
  lecture,
  apercu,
  erreur,
  executer,
  disponibilite,
  onChoisir,
  onRenommer,
  onConfirmerRetenir,
  onAnnulerRetenir,
  batiDuSite,
}: {
  variantes: readonly Variante[];
  active: Id | null;
  /** Nombre d'entités propres présentes, par variante. */
  propres: Readonly<Record<Id, number>>;
  lecture: boolean;
  apercu: ApercuRetenir | null;
  erreur: string | null;
  executer: (id: IdCommandeNiveau) => void;
  disponibilite: (id: IdCommandeNiveau) => Disponibilite;
  onChoisir: (id: Id | null) => void;
  onRenommer: (id: Id, nom: string) => void;
  onConfirmerRetenir: () => void;
  onAnnulerRetenir: () => void;
  /** Section « Bâti du site » (GEO-007). */
  batiDuSite?: ReactNode;
}) {
  const [edition, setEdition] = useState<{ id: Id; nom: string } | null>(null);
  const courante = variantes.find((v) => v.id === active) ?? null;
  const valider = () => {
    if (!edition) return;
    const v = variantes.find((x) => x.id === edition.id);
    if (v && edition.nom !== v.nom) onRenommer(edition.id, edition.nom);
    setEdition(null);
  };
  return (
    <div className="planche-controle planche-variantes" data-planche-variantes={variantes.length}>
      <table className="planche-debit-table planche-variantes-table">
        <thead>
          <tr>
            <th aria-label={t("planche.variantes.selecteur")} />
            <th>{t("planche.variantes.colonne.nom")}</th>
            <th>{t("planche.variantes.colonne.propres")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr className={active === null ? "est-choisi" : undefined} data-planche-variante-ligne="base">
            <td>
              <input type="radio" name="planche-variante" checked={active === null} disabled={lecture} onChange={() => onChoisir(null)} aria-label={t("planche.variantes.base")} data-planche-variante-radio="base" />
            </td>
            <td>{t("planche.variantes.base")}</td>
            <td>{t("planche.variantes.commune")}</td>
            <td />
          </tr>
          {variantes.map((v) => (
            <tr key={v.id} className={v.id === active ? "est-choisi" : undefined} data-planche-variante-ligne={v.id}>
              <td>
                <input type="radio" name="planche-variante" checked={v.id === active} disabled={lecture} onChange={() => onChoisir(v.id)} aria-label={v.nom} translate="no" data-planche-variante-radio={v.id} />
              </td>
              <td translate="no">
                {edition?.id === v.id ? (
                  <input value={edition.nom} autoFocus aria-label={t("planche.variantes.colonne.nom")} onChange={(e) => setEdition({ id: v.id, nom: e.target.value })} onBlur={valider} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") valider(); if (e.key === "Escape") setEdition(null); }} data-planche-variante-nom={v.id} />
                ) : (
                  v.nom
                )}
              </td>
              <td data-planche-variante-propres={propres[v.id] ?? 0}>{propres[v.id] ?? 0}</td>
              <td className="planche-variantes-actions">
                <button type="button" disabled={lecture} onClick={() => setEdition({ id: v.id, nom: v.nom })} data-planche-variante-renommer={v.id}>{t("planche.variantes.renommer")}</button>
                {v.id === active && <BoutonCommande id="supprimer-variante" texte={t("planche.variantes.supprimer")} executer={executer} disponibilite={disponibilite} donnees={{ "data-planche-variante-supprimer": v.id }} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="planche-variantes-boutons">
        <BoutonCommande id="nouvelle-variante" texte={t("planche.variantes.nouvelle")} executer={executer} disponibilite={disponibilite} donnees={{ "data-planche-variantes-nouvelle": "" }} />
        <BoutonCommande id="comparer-variantes" texte={t("planche.variantes.comparer")} executer={executer} disponibilite={disponibilite} donnees={{ "data-planche-variantes-comparer": "" }} />
        {courante && <BoutonCommande id="retenir-variante" texte={t("planche.variantes.retenir", { nom: courante.nom })} executer={executer} disponibilite={disponibilite} donnees={{ "data-planche-variantes-retenir": "" }} />}
        <BoutonCommande id="recopier-variante" texte={t("planche.variantes.court.recopier")} executer={executer} disponibilite={disponibilite} donnees={{ "data-planche-variantes-recopier": "" }} />
      </div>
      {apercu && (
        <div className="planche-variantes-apercu" role="alert" data-planche-variantes-apercu={apercu.id}>
          <p>{t("planche.variantes.apercu", { nom: apercu.nom, ajoutees: String(apercu.ajoutees), effaces: String(apercu.effaces) })}</p>
          {apercu.batiments > 0 && <p data-planche-variantes-bati-revenu={apercu.batiments}>{t(apercu.batiments === 1 ? "planche.bati-site.retenir-1" : "planche.bati-site.retenir-n", { n: String(apercu.batiments) })}</p>}
          <button type="button" onClick={onConfirmerRetenir} data-planche-variantes-confirmer>{t("planche.variantes.confirmer")}</button>
          <button type="button" onClick={onAnnulerRetenir} data-planche-variantes-annuler>{t("planche.variantes.annuler")}</button>
        </div>
      )}
      {erreur && <p className="planche-erreur" role="alert" data-planche-variantes-erreur>{erreur}</p>}
      {batiDuSite}
      {courante && <p className="planche-variante-active" data-planche-variante-active={courante.id}>{t("planche.variantes.active", { nom: courante.nom })}</p>}
      {variantes.length === 0 && <p className="inspecteur-aide" data-planche-variantes-vide>{t("planche.variantes.aucune")}</p>}
      <p className="inspecteur-aide">{t("planche.variantes.note")}</p>
      <p className="inspecteur-aide">{t("planche.variantes.note.dessin")}</p>
    </div>
  );
}

type Ligne = { readonly cle: "locaux" | "surface" | "shab" | "murs" | "baies"; readonly valeur: (c: ColonneComparatif) => number | null; readonly texte: (v: number) => string };
const LIGNES: readonly Ligne[] = [
  { cle: "locaux", valeur: (c) => c.locaux, texte: (v) => String(v) },
  { cle: "surface", valeur: (c) => c.surfaceLocaux, texte: (v) => `${nombre(v)} m²` },
  // La surface habitable vient de l'extension (cas 3) : elle n'est pas recalculée ici.
  { cle: "shab", valeur: () => null, texte: (v) => `${nombre(v)} m²` },
  { cle: "murs", valeur: (c) => c.murs, texte: (v) => `${nombre(v)} m` },
  { cle: "baies", valeur: (c) => c.baies, texte: (v) => String(v) },
];
const nomColonne = (c: ColonneComparatif) => (c.variante === null ? t("planche.variantes.base") : c.nom);

/** Texte CSV du comparatif (séparateur « ; », valeurs brutes, « non évaluée » écrit). */
export function csvComparatif(colonnes: readonly ColonneComparatif[]): string {
  const cellule = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const tete = [t("planche.variantes.comparer.indicateur"), ...colonnes.map(nomColonne)].map(cellule).join(";");
  const corps = LIGNES.map((l) => [t(`planche.variantes.comparer.${l.cle}`), ...colonnes.map((c) => {
    const v = l.valeur(c);
    return v === null ? t("planche.variantes.comparer.non-evaluee") : String(Math.round(v * 1000) / 1000);
  })].map(cellule).join(";"));
  return [tete, ...corps].join("\n") + "\n";
}

/** Comparatif base / variantes (maquette c1-etape-5b) : écart avec la base en couleur, aucun classement. */
export function ComparerVariantes({ colonnes, picto, onExporter, onFermer, visuel, sourceChiffrage }: { colonnes: readonly ColonneComparatif[]; picto: PictogrammeSandbox; onExporter: () => void; onFermer: () => void; visuel?: ReactNode; sourceChiffrage?: SourceComparaisonChiffrage | null }) {
  const { controle, comparaison } = utiliserComparaisonChiffrage(sourceChiffrage ?? null);
  const base = colonnes[0];
  return (
    <section className="planche-variantes-comparer" role="dialog" aria-label={t("planche.variantes.comparer.titre")} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { arreter(e); if (e.key === "Escape") onFermer(); }} data-planche-variantes-comparatif={colonnes.length}>
      <header className="canevas-panneau-tete">
        <h3>
          <Pictogramme picto={picto} />
          {t("planche.variantes.comparer.titre")}
        </h3>
        <button type="button" className="canevas-fermer" onClick={onFermer} aria-label={t("panneau.fermer", { titre: t("planche.variantes.comparer.titre") })}><IconeSandbox nom="fermer" /></button>
      </header>
      {visuel}
      {controle}
      <table className="planche-debit-table">
        <thead>
          <tr>
            <th>{t("planche.variantes.comparer.indicateur")}</th>
            {colonnes.map((c) => <th key={c.variante ?? "base"} translate={c.variante === null ? undefined : "no"}>{nomColonne(c)}</th>)}
          </tr>
        </thead>
        <tbody>
          {LIGNES.map((l) => (
            <tr key={l.cle} data-planche-comparatif-ligne={l.cle}>
              <td>{t(`planche.variantes.comparer.${l.cle}`)}</td>
              {colonnes.map((c) => {
                const v = l.valeur(c);
                const b = base ? l.valeur(base) : null;
                const ecart = c.variante !== null && v !== null && b !== null && Math.abs(v - b) > 1e-9;
                return (
                  <td key={c.variante ?? "base"} className={ecart ? "planche-variantes-ecart" : undefined} data-planche-comparatif-valeur={v ?? ""} data-planche-comparatif-ecart={ecart ? "" : undefined}>
                    {v === null ? t("planche.variantes.comparer.non-evaluee") : l.texte(v)}
                  </td>
                );
              })}
            </tr>
          ))}
          <LigneCoutVariantes colonnes={colonnes} comparaison={comparaison} />
        </tbody>
      </table>
      <p className="inspecteur-aide">{t("planche.variantes.comparer.note")} {t("planche.chiffrage.comparer.csv-distinct")}</p>
      <button type="button" onClick={onExporter} data-planche-variantes-csv>{t("planche.variantes.comparer.csv")}</button>
    </section>
  );
}
