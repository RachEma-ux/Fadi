/**
 * Panneau « Niveaux » (cas 4 du catalogue des extensions, étape 1 : D4-F5-001 et D4-F5-054 ; maquette validée le
 * 27 novembre 2026, `analyses/catalogue-extensions/cas-4/maquettes/etape-1-niveaux.png`) : niveaux d'étage nommés,
 * altitude relative au ±0,00, hauteur d'étage, altitude NGF calculée depuis le niveau de référence de la Planche
 * (« non évaluée » sans lui), nombre d'objets rattachés ; barre : ajouter, travailler sur ce niveau, rattacher la
 * sélection ; Supprimer ; formulaire du niveau choisi (enregistré par Entrée ou en quittant le champ).
 * Lot C1, étape 1a (D4-F5-002, maquette `c1-etape-1a-selecteur-etage.png`) : colonne « Coupe », hauteur de plan du niveau
 * saisie dans le tableau (vide = 1,10 m par défaut) ; la commande « Étage » vit dans la vue, pas dans cette barre.
 * Lot C1, étape 1b (D4-F5-041, maquette `c1-etape-1b-brut-fini.png`) : altitude brute, épaisseur de sol fini saisie dans le
 * tableau, niveau fini et fini NGF calculés (« non évalué » sans sol fini saisi).
 * Lot C1, étape 1c (D4-F5-117, maquette `c1-etape-1c-etages-repetes.png`) : colonne « Lien » (étage lié à sa source,
 * exceptions comptées ; source de n étages), commande « Répéter l'étage » et son formulaire (appliqué par Entrée),
 * rétablir les exceptions, détacher l'étage.
 */
import { type ErreurNiveau, type ErreurRepetition, type EtatLien, type Id, type Niveau, altitudeFinie, altitudeNGF, hauteurDePlan, texteAltitude } from "@parcours/sandbox-planche-model";
import { useEffect, useState } from "react";
import { LANGUE_INTERFACE, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_NIVEAUX, type Disponibilite, type IdCommandeNiveau } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";

export interface SaisieNiveau {
  readonly nom: string;
  readonly altitude: string;
  readonly hauteur: string;
}

/** Formulaire « Répéter l'étage » (lot C1, étape 1c) : saisie brute, lue par `lireSaisieRepetition`. */
export interface SaisieRepetition {
  readonly source: Id;
  readonly fois: string;
  readonly hauteur: string;
  readonly noms: string;
}

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const separateur = (): "," | "." => (LANGUE_INTERFACE === "en" ? "." : ",");
const nombre = (v: number): string => String(Math.round(v * 1e6) / 1e6).replace(".", separateur());
const deuxDecimales = (v: number): string => v.toFixed(2).replace(".", separateur());
const metres = (v: number): string => `${deuxDecimales(v)} m`;
const saisieDe = (n: Niveau | null): SaisieNiveau => ({ nom: n?.nom ?? "", altitude: n ? nombre(n.altitude) : "", hauteur: n ? nombre(n.hauteur) : "" });
const CHAMPS = ["nom", "altitude", "hauteur"] as const;

/** Hauteur de plan saisie dans le tableau : enregistrée par Entrée ou en quittant le champ. */
function CelluleCoupe({ niveau, lecture, onCoupe }: { niveau: Niveau; lecture: boolean; onCoupe: (id: Id, texte: string) => void }) {
  const valeur = deuxDecimales(hauteurDePlan(niveau));
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const enregistrer = () => {
    if (texte !== valeur) onCoupe(niveau.id, texte);
  };
  return (
    <input className="planche-niveaux-coupe" value={texte} disabled={lecture} inputMode="decimal" aria-label={t("planche.niveaux.colonne.coupe")} onClick={arreter} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") enregistrer(); }} onBlur={enregistrer} onChange={(e) => setTexte(e.target.value)} data-planche-niveau-coupe={niveau.id} />
  );
}

/** Épaisseur de sol fini saisie dans le tableau (vide = non saisie) : enregistrée par Entrée ou en quittant le champ. */
function CelluleSolFini({ niveau, lecture, onSolFini }: { niveau: Niveau; lecture: boolean; onSolFini: (id: Id, texte: string) => void }) {
  const valeur = niveau.solFini === undefined ? "" : deuxDecimales(niveau.solFini);
  const [texte, setTexte] = useState(valeur);
  useEffect(() => setTexte(valeur), [valeur]);
  const enregistrer = () => {
    if (texte !== valeur) onSolFini(niveau.id, texte);
  };
  return (
    <input className="planche-niveaux-coupe" value={texte} disabled={lecture} inputMode="decimal" aria-label={t("planche.niveaux.colonne.sol-fini")} onClick={arreter} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") enregistrer(); }} onBlur={enregistrer} onChange={(e) => setTexte(e.target.value)} data-planche-niveau-sol-fini={niveau.id} />
  );
}

export function PanneauNiveaux({
  niveaux,
  objets,
  choisi,
  travail,
  reference,
  lecture,
  onChoisir,
  onModifier,
  onAjouter,
  onReference,
  onCoupe,
  onSolFini,
  liens,
  repetition,
  onRepetition,
  onAppliquerRepetition,
  erreurRepetition,
  executer,
  disponibilite,
  erreur,
  note,
}: {
  /** Niveaux du plus haut au plus bas. */
  niveaux: readonly Niveau[];
  /** Nombre d'objets rattachés, par niveau. */
  objets: Readonly<Record<Id, number>>;
  choisi: Id | null;
  /** Niveau de travail (plan de travail à son altitude, nouveaux objets rattachés). */
  travail: Id | null;
  /** Niveau de référence de la Planche : altitude NGF du ±0,00 ; `null` = non déclaré. */
  reference: number | null;
  lecture: boolean;
  onChoisir: (id: Id) => void;
  onModifier: (id: Id, s: SaisieNiveau) => void;
  /** Sans niveau, « Ajouter » prend la saisie du formulaire. */
  onAjouter: (s: SaisieNiveau) => void;
  onReference: (texte: string) => void;
  /** Hauteur de plan saisie dans le tableau (vide = valeur par défaut). */
  onCoupe: (id: Id, texte: string) => void;
  /** Épaisseur de sol fini saisie dans le tableau (vide = non saisie). */
  onSolFini: (id: Id, texte: string) => void;
  /** Lien de chaque étage (lié, source, aucun). */
  liens: Readonly<Record<Id, EtatLien>>;
  /** Formulaire « Répéter l'étage » ouvert, ou `null`. */
  repetition: SaisieRepetition | null;
  onRepetition: (s: SaisieRepetition) => void;
  onAppliquerRepetition: () => void;
  erreurRepetition: ErreurRepetition | null;
  executer: (id: IdCommandeNiveau) => void;
  disponibilite: (id: IdCommandeNiveau) => Disponibilite;
  erreur: ErreurNiveau | "reference" | null;
  note: string | null;
}) {
  const courant = niveaux.find((n) => n.id === choisi) ?? null;
  const [saisie, setSaisie] = useState<SaisieNiveau>(() => saisieDe(courant));
  const [ref, setRef] = useState(reference === null ? "" : deuxDecimales(reference));
  // Le niveau choisi a changé ailleurs (Annuler, autre choix) : le formulaire le suit.
  useEffect(() => setSaisie(saisieDe(courant)), [courant]);
  useEffect(() => setRef(reference === null ? "" : deuxDecimales(reference)), [reference]);
  const enregistrer = () => {
    if (!courant) return;
    const avant = saisieDe(courant);
    if (CHAMPS.some((c) => saisie[c] !== avant[c])) onModifier(courant.id, saisie);
  };
  const enregistrerRef = () => {
    if (ref !== (reference === null ? "" : deuxDecimales(reference))) onReference(ref);
  };
  return (
    <div className="planche-controle planche-niveaux" data-planche-niveaux={niveaux.length}>
      <p className="inspecteur-aide">{t("planche.niveaux.aide")}</p>
      <p className="inspecteur-aide" data-planche-niveaux-fini-aide>{t("planche.niveaux.fini.aide")}</p>
      <div className="planche-niveaux-reference">
        <label>
          <span>{t("planche.niveaux.reference")}</span>
          <input value={ref} disabled={lecture} inputMode="decimal" aria-invalid={erreur === "reference"} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") enregistrerRef(); }} onBlur={enregistrerRef} onChange={(e) => setRef(e.target.value)} data-planche-niveaux-reference />
          <span>{t("planche.niveaux.reference.unite")}</span>
        </label>
        <span className="planche-niveaux-reference-aide">{t("planche.niveaux.reference.aide")}</span>
      </div>
      {niveaux.length === 0 ? (
        <p className="inspecteur-aide" data-planche-niveaux-vide>{t("planche.niveaux.vide")}</p>
      ) : (
        <table className="planche-debit-table planche-niveaux-table">
          <thead>
            <tr>
              <th>{t("planche.niveaux.colonne.niveau")}</th>
              <th>{t("planche.niveaux.colonne.altitude")}</th>
              <th>{t("planche.niveaux.colonne.sol-fini")}</th>
              <th>{t("planche.niveaux.colonne.fini")}</th>
              <th>{t("planche.niveaux.colonne.fini-ngf")}</th>
              <th>{t("planche.niveaux.colonne.hauteur")}</th>
              <th>{t("planche.niveaux.colonne.coupe")}</th>
              <th>{t("planche.niveaux.colonne.ngf")}</th>
              <th>{t("planche.niveaux.colonne.objets")}</th>
              <th>{t("planche.niveaux.colonne.lien")}</th>
            </tr>
          </thead>
          <tbody>
            {niveaux.map((n) => {
              const ngf = altitudeNGF(n.altitude, reference);
              const finie = altitudeFinie(n);
              const finiNgf = finie === null ? null : altitudeNGF(finie, reference);
              return (
                <tr key={n.id} tabIndex={0} aria-selected={n.id === choisi} className={`${n.id === choisi ? "est-choisi" : ""}${n.id === travail ? " est-travail" : ""}`} onClick={() => onChoisir(n.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onChoisir(n.id))} data-planche-niveau={n.id} data-planche-niveau-travail={n.id === travail ? "" : undefined}>
                  <td translate="no">{n.id === travail && <span className="planche-niveaux-point" aria-hidden="true" />}{n.nom}</td>
                  <td>{texteAltitude(n.altitude, separateur())} m</td>
                  <td><CelluleSolFini niveau={n} lecture={lecture} onSolFini={onSolFini} /></td>
                  <td data-planche-niveau-fini={finie === null ? "non-evalue" : finie}>{finie === null ? t("planche.niveaux.non-evalue") : `${texteAltitude(finie, separateur())} m`}</td>
                  <td data-planche-niveau-fini-ngf={finiNgf === null ? "non-evaluee" : finiNgf}>{finiNgf === null ? t("planche.niveaux.non-evaluee") : metres(finiNgf)}</td>
                  <td>{metres(n.hauteur)}</td>
                  <td><CelluleCoupe niveau={n} lecture={lecture} onCoupe={onCoupe} /></td>
                  <td data-planche-niveau-ngf={ngf === null ? "non-evaluee" : ngf}>{ngf === null ? t("planche.niveaux.non-evaluee") : metres(ngf)}</td>
                  <td>{objets[n.id] ?? 0}</td>
                  <td data-planche-niveau-lien={liens[n.id]?.genre ?? "aucun"}>{(() => {
                    const l = liens[n.id];
                    if (l?.genre === "lie") return (
                      <>
                        <span className="planche-niveaux-lien" translate="no"><IconeSandbox nom="menuLienConsultation" /> {l.source.nom}</span>
                        {l.exceptions.length > 0 && <span className="planche-niveaux-exception" data-planche-niveau-exceptions={l.exceptions.length}>{t(l.exceptions.length === 1 ? "planche.etages.exception" : "planche.etages.exceptions", { nombre: String(l.exceptions.length) })}</span>}
                      </>
                    );
                    if (l?.genre === "source") return t("planche.etages.source", { nombre: String(l.lies) });
                    return "—";
                  })()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.niveaux.barre")}>
        {COMMANDES_NIVEAUX.filter((c) => c.id !== "niveaux" && c.id !== "etage").map((c) => {
          const d = disponibilite(c.id);
          return (
            <button key={c.id} type="button" className={c.id === "ajouter-niveau" ? "est-principal" : undefined} disabled={!d.disponible} aria-pressed={c.id === "travailler-niveau" ? choisi !== null && choisi === travail : undefined} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => (c.id === "ajouter-niveau" && niveaux.length === 0 ? onAjouter(saisie) : executer(c.id))} data-planche-commande={c.id}>
              <Pictogramme picto={c.picto} /> {t(c.court)}
            </button>
          );
        })}
      </div>
      {repetition && (
        <div className="planche-debit-reglages planche-niveaux-repetition" data-planche-repetition={repetition.source}>
          {(["fois", "hauteur", "noms"] as const).map((c) => (
            <label key={c} className="planche-debit-champ">
              <span>{c === "fois" ? t("planche.etages.champ.fois", { nom: niveaux.find((n) => n.id === repetition.source)?.nom ?? "" }) : t(`planche.etages.champ.${c}`)}</span>
              <input value={repetition[c]} disabled={lecture} inputMode={c === "noms" ? "text" : "decimal"} aria-invalid={erreurRepetition === c || (c === "noms" && erreurRepetition === "nom-pris")} onKeyDown={(e) => { arreter(e); if (e.key === "Enter") onAppliquerRepetition(); }} onChange={(e) => onRepetition({ ...repetition, [c]: e.target.value })} data-planche-repetition-champ={c} />
            </label>
          ))}
          <p className="inspecteur-aide">{t("planche.etages.aide")}</p>
          {erreurRepetition && <p className="inspecteur-aide" role="alert" data-planche-repetition-erreur={erreurRepetition}>{t(`planche.etages.erreur.${erreurRepetition}`)}</p>}
        </div>
      )}
      <div className="planche-debit-reglages planche-niveaux-formulaire">
        {CHAMPS.map((c) => (
          <label key={c} className="planche-debit-champ">
            <span>{t(`planche.niveaux.champ.${c}`)}</span>
            <input value={saisie[c]} disabled={lecture} inputMode={c === "nom" ? "text" : "decimal"} aria-invalid={erreur === c || (c === "nom" && erreur === "nom-pris")} onKeyDown={(e) => { arreter(e); if (e.key === "Enter" && courant) enregistrer(); }} onBlur={enregistrer} onChange={(e) => setSaisie({ ...saisie, [c]: e.target.value })} data-planche-niveau-champ={c} />
          </label>
        ))}
      </div>
      {erreur && <p className="inspecteur-aide" role="alert" data-planche-niveaux-erreur={erreur}>{t(`planche.niveaux.erreur.${erreur}`)}</p>}
      <p className="inspecteur-aide">{t("planche.niveaux.note")}</p>
      {niveaux.length > 0 && <p className="inspecteur-aide" data-planche-niveaux-coupe-aide>{t("planche.niveaux.coupe.aide")}</p>}
      {note && <p className="inspecteur-aide" role="status" data-planche-niveaux-note>{note}</p>}
    </div>
  );
}
