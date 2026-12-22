/**
 * Panneau « Types de murs » (cas 4, lot C1, suite point 2 : D4-F5-004, D4-F5-123, D4-R-001 ; maquette
 * `cas-4/maquettes/c1-suite-2a-types-murs.png`). Liste des types de la Planche (épaisseur lue, couches, nombre de murs) ;
 * nouveau type, depuis le mur sélectionné, dupliquer, supprimer (seulement sans mur). Éditeur : nom et couches de gauche à
 * droite (nom, épaisseur, monter, descendre, retirer, ajouter) ; l'épaisseur est la somme des couches, jamais saisie. Une
 * couche changée : « Appliquer aux n murs » reconstruit tous les murs du type en un pas. Aucun type n'est fourni par Fadi.
 * (F12, lot 1d, maquette f12-lot1d validée le 6.12.2026) Matière de chaque couche, choisie parmi celles de la Planche ;
 * une matière changée reconstruit les murs du type comme une épaisseur.
 */
import { ChampNombre } from "./champ-nombre";
import { useState } from "react";
import { COUCHES_MUR_MAX, COULEUR_MATERIAU_DEFAUT, NOM_TYPE_MUR_MAX, copieCouche, lireNombreSaisi, type CoucheMur, type Modele } from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE, t } from "../messages";
import { fondVignette } from "./section-texture";
import { texteMetres, texteSaisieMetres } from "./panneau-bibliotheque";

export interface TypeMurListe {
  readonly id: string;
  readonly nom: string;
  readonly epaisseur: number;
  readonly couches: readonly CoucheMur[];
  readonly murs: number;
}

export interface PropsPanneauTypesMurs {
  readonly types: readonly TypeMurListe[];
  /** (F12, lot 1d) Planche courante : ses matières, seules proposées pour une couche. */
  readonly modele: Modele;
  /** Mur seul sélectionné dans le dessin (son nom et ses couches), sinon `null`. */
  readonly mur: { readonly id: string; readonly nom: string; readonly couches: readonly CoucheMur[] } | null;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly erreur: string | null;
  readonly note: string | null;
  /** Crée un type (depuis le mur sélectionné si `depuisMur`) ; rend l'identifiant créé ou `null` (erreur affichée). */
  readonly onCreer: (nom: string, couches: readonly CoucheMur[], depuisMur: string | null) => string | null;
  readonly onModifier: (id: string, changement: { readonly nom?: string; readonly couches?: readonly CoucheMur[] }) => boolean;
  readonly onDupliquer: (id: string) => string | null;
  readonly onSupprimer: (id: string) => boolean;
}

interface LigneCouche {
  readonly nom: string;
  readonly epaisseur: string;
  /** Matière de la couche (identifiant), `""` : aucune. */
  readonly materiau: string;
}
interface Brouillon {
  /** Type édité, ou `null` pour un nouveau type. */
  readonly id: string | null;
  readonly depuisMur: string | null;
  readonly nom: string;
  readonly couches: readonly LigneCouche[];
}

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export function PanneauTypesMurs(p: PropsPanneauTypesMurs) {
  const m = (x: number) => texteMetres(x, p.separateur);
  const versLignes = (c: readonly CoucheMur[]): LigneCouche[] => c.map((x) => ({ nom: x.nom ?? "", epaisseur: texteSaisieMetres(x.epaisseur, p.separateur), materiau: x.materiau ?? "" }));
  const matieres = Object.values(p.modele.annotations?.materiaux ?? {}).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const nomMatiere = (id: string) => p.modele.annotations?.materiaux[id]?.nom ?? null;
  const [choisi, setChoisi] = useState<string | null>(p.types[0]?.id ?? null);
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const type = p.types.find((x) => x.id === choisi) ?? null;
  // Brouillon courant : celui en cours, sinon le type choisi tel qu'il est dans la Planche.
  const b: Brouillon | null = brouillon ?? (type ? { id: type.id, depuisMur: null, nom: type.nom, couches: versLignes(type.couches) } : null);
  const lues = b ? b.couches.map((c) => ({ nom: c.nom.trim() === "" ? null : c.nom.trim(), epaisseur: lireNombreSaisi(c.epaisseur), materiau: c.materiau && nomMatiere(c.materiau) !== null ? c.materiau : null })) : [];
  const couchesValides = lues.length >= 1 && lues.length <= COUCHES_MUR_MAX && lues.every((c) => c.epaisseur !== null && c.epaisseur > 0);
  const couches: CoucheMur[] = couchesValides ? lues.map((c) => ({ nom: c.nom, epaisseur: c.epaisseur!, ...(c.materiau ? { materiau: c.materiau } : {}) })) : [];
  const somme = couchesValides ? Math.round(couches.reduce((s, c) => s + c.epaisseur, 0) * 1e9) / 1e9 : null;
  const avant = b?.id ? p.types.find((x) => x.id === b.id) : undefined;
  const couchesChangees = !!avant && couchesValides && JSON.stringify(couches) !== JSON.stringify(avant.couches.map((c) => copieCouche(c)));
  const nomChange = !!avant && b!.nom.trim() !== avant.nom;
  const nomValide = !!b && b.nom.trim() !== "" && b.nom.trim().length <= NOM_TYPE_MUR_MAX;
  const changer = (suite: Partial<Brouillon>) => b && setBrouillon({ ...b, ...suite });
  const changerCouche = (k: number, suite: Partial<LigneCouche>) => b && changer({ couches: b.couches.map((c, i) => (i === k ? { ...c, ...suite } : c)) });
  const deplacer = (k: number, sens: -1 | 1) => {
    if (!b) return;
    const l = [...b.couches];
    const j = k + sens;
    if (j < 0 || j >= l.length) return;
    [l[k], l[j]] = [l[j]!, l[k]!];
    changer({ couches: l });
  };
  const choisir = (id: string) => {
    setChoisi(id);
    setBrouillon(null);
  };
  const appliquer = () => {
    if (!b || !nomValide || !couchesValides) return;
    if (b.id === null) {
      const id = p.onCreer(b.nom.trim(), couches, b.depuisMur);
      if (id) {
        setChoisi(id);
        setBrouillon(null);
      }
      return;
    }
    const ok = p.onModifier(b.id, { ...(nomChange ? { nom: b.nom.trim() } : {}), ...(couchesChangees ? { couches } : {}) });
    if (ok) setBrouillon(null);
  };
  const nouveau = () => setBrouillon({ id: null, depuisMur: null, nom: "", couches: [{ nom: "", epaisseur: "", materiau: "" }] });
  const depuisMur = () => p.mur && setBrouillon({ id: null, depuisMur: p.mur.id, nom: "", couches: versLignes(p.mur.couches) });
  const dupliquer = () => {
    if (!type) return;
    const id = p.onDupliquer(type.id);
    if (id) choisir(id);
  };
  const supprimer = () => {
    if (!type) return;
    if (p.onSupprimer(type.id)) choisir(p.types.find((x) => x.id !== type.id)?.id ?? "");
  };
  const fige = p.lecture;
  return (
    <div className="planche-controle planche-types-murs" data-planche-types-murs={p.types.length}>
      <p className="inspecteur-aide">{t("planche.types-murs.aide")}</p>
      {p.types.length === 0 ? (
        <p className="inspecteur-aide" data-planche-types-murs-vide>{t("planche.types-murs.vide")}</p>
      ) : (
        <table className="planche-types-murs-liste">
          <thead>
            <tr>
              <th>{t("planche.types-murs.type")}</th>
              <th className="n">{t("planche.mur.epaisseur")}</th>
              <th className="n">{t("planche.mur.couches")}</th>
              <th className="n">{t("planche.types-murs.murs")}</th>
            </tr>
          </thead>
          <tbody>
            {p.types.map((x) => (
              <tr key={x.id} className={x.id === choisi && brouillon?.id !== null ? "sel" : undefined} onClick={() => choisir(x.id)} data-planche-type-mur={x.id} data-planche-type-mur-nom={x.nom}>
                <td translate="no">{x.nom}</td>
                <td className="n" data-planche-type-mur-epaisseur={x.epaisseur}>{m(x.epaisseur)}</td>
                <td className="n">{String(x.couches.length)}</td>
                <td className="n" data-planche-type-mur-murs={x.murs}>{String(x.murs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="planche-types-murs-boutons">
        <button type="button" disabled={fige} onClick={nouveau} data-planche-types-murs-action="nouveau">{t("planche.types-murs.nouveau")}</button>
        <button type="button" disabled={fige || !p.mur} title={p.mur ? undefined : t("planche.types-murs.motif.mur")} onClick={depuisMur} data-planche-types-murs-action="depuis-mur">{t("planche.types-murs.depuis-mur")}</button>
        <button type="button" disabled={fige || !type} onClick={dupliquer} data-planche-types-murs-action="dupliquer">{t("planche.types-murs.dupliquer")}</button>
        <button type="button" disabled={fige || !type || type.murs > 0} title={type && type.murs > 0 ? t("planche.types-murs.motif.utilise", { nombre: String(type.murs) }) : undefined} onClick={supprimer} data-planche-types-murs-action="supprimer">{t("planche.types-murs.supprimer")}</button>
      </div>
      {b && (
        <div className="planche-types-murs-editeur" data-planche-types-murs-editeur={b.id ?? "nouveau"}>
          <label className="planche-types-murs-nom">
            <b>{b.id === null ? t(b.depuisMur ? "planche.types-murs.nouveau.depuis" : "planche.types-murs.nouveau.titre") : avant?.nom}</b>
            <span>{t("planche.types-murs.nom")}</span>
            <input value={b.nom} maxLength={NOM_TYPE_MUR_MAX} disabled={fige} aria-invalid={!nomValide} onKeyDown={arreter} onChange={(e) => changer({ nom: e.target.value })} data-planche-types-murs-champ="nom" />
          </label>
          <table className="planche-types-murs-couches">
            <thead>
              <tr>
                <th />
                <th>{t("planche.info.mur.couche")}</th>
                <th>{t("planche.types-murs.epaisseur.m")}</th>
                <th>{t("planche.types-murs.matiere")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {b.couches.map((c, k) => {
                const ancienne = avant?.couches[k];
                const lue = lues[k]?.epaisseur ?? null;
                const changee = !!ancienne && lue !== null && Math.abs(ancienne.epaisseur - lue) > 1e-9;
                const matiere = c.materiau ? p.modele.annotations?.materiaux[c.materiau] : undefined;
                const matiereChangee = !!ancienne && (ancienne.materiau ?? "") !== c.materiau;
                return (
                  <tr key={k} className={changee || matiereChangee ? "sel" : undefined} data-planche-types-murs-couche={k + 1}>
                    <td className="n">{String(k + 1)}</td>
                    <td>
                      <input value={c.nom} disabled={fige} aria-label={t("planche.types-murs.couche.nom", { n: String(k + 1) })} onKeyDown={arreter} onChange={(e) => changerCouche(k, { nom: e.target.value })} data-planche-types-murs-couche-nom={k + 1} />
                    </td>
                    <td>
                      <ChampNombre className="planche-types-murs-epaisseur" value={c.epaisseur} inputMode="decimal" disabled={fige} aria-invalid={lue === null || lue <= 0} aria-label={t("planche.types-murs.couche.epaisseur", { n: String(k + 1) })} onKeyDown={arreter} onChange={(e) => changerCouche(k, { epaisseur: e.target.value })} data-planche-types-murs-couche-epaisseur={k + 1} />
                      {changee && <span className="planche-types-murs-etait" data-planche-types-murs-etait={k + 1}>{t("planche.types-murs.etait", { valeur: m(ancienne.epaisseur) })}</span>}
                    </td>
                    <td className="planche-types-murs-matiere">
                      <span className={matiere?.texture ? "planche-pastille est-texturee" : "planche-pastille"} style={matiere ? fondVignette(p.modele, matiere) : { background: COULEUR_MATERIAU_DEFAUT }} aria-hidden="true" />
                      <select value={matiere ? c.materiau : ""} disabled={fige} aria-label={t("planche.types-murs.couche.matiere", { n: String(k + 1) })} onKeyDown={arreter} onChange={(e) => changerCouche(k, { materiau: e.target.value })} data-planche-types-murs-couche-matiere={k + 1}>
                        <option value="">{t("planche.types-murs.matiere.aucune.court")}</option>
                        {matieres.map((x) => (
                          <option key={x.id} value={x.id} translate="no">{x.nom}</option>
                        ))}
                      </select>
                      {matiereChangee && <span className="planche-types-murs-etait" data-planche-types-murs-matiere-etait={k + 1}>{t("planche.types-murs.etait", { valeur: (ancienne?.materiau && nomMatiere(ancienne.materiau)) || t("planche.types-murs.matiere.aucune.court").toLocaleLowerCase(LANGUE_INTERFACE) })}</span>}
                    </td>
                    <td className="planche-types-murs-gestes">
                      <button type="button" disabled={fige || k === 0} onClick={() => deplacer(k, -1)} data-planche-types-murs-monter={k + 1}>{t("planche.types-murs.monter")}</button>
                      <button type="button" disabled={fige || k === b.couches.length - 1} onClick={() => deplacer(k, 1)} data-planche-types-murs-descendre={k + 1}>{t("planche.types-murs.descendre")}</button>
                      <button type="button" disabled={fige || b.couches.length === 1} onClick={() => changer({ couches: b.couches.filter((_, i) => i !== k) })} data-planche-types-murs-retirer={k + 1}>{t("planche.types-murs.retirer")}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="planche-types-murs-somme">
            <span data-planche-types-murs-somme={somme ?? ""}>{somme !== null ? t("planche.types-murs.somme", { epaisseur: m(somme) }) : t("planche.types-murs.motif.couches")}</span>{" "}
            <button type="button" disabled={fige || b.couches.length >= COUCHES_MUR_MAX} onClick={() => changer({ couches: [...b.couches, { nom: "", epaisseur: "", materiau: "" }] })} data-planche-types-murs-action="ajouter-couche">{t("planche.types-murs.ajouter")}</button>
          </p>
          {couchesChangees && avant && avant.murs > 0 && (
            <p className="planche-types-murs-alerte" data-planche-types-murs-alerte={avant.murs}>{t("planche.types-murs.alerte", { nombre: String(avant.murs) })}</p>
          )}
          <div className="planche-types-murs-boutons">
            <button type="button" className="est-principal" disabled={fige || !nomValide || !couchesValides || (b.id !== null && !couchesChangees && !nomChange)} onClick={appliquer} data-planche-types-murs-action="appliquer">
              {b.id === null ? t("planche.types-murs.creer") : couchesChangees && avant && avant.murs > 0 ? t("planche.types-murs.appliquer.murs", { nombre: String(avant.murs) }) : t("planche.types-murs.appliquer")}
            </button>
            <button type="button" disabled={fige || brouillon === null} onClick={() => setBrouillon(null)} data-planche-types-murs-action="retablir">{t("planche.types-murs.retablir")}</button>
          </div>
          <p className="inspecteur-aide">{t("planche.types-murs.note.modifie")}</p>
          <p className="inspecteur-aide">{t("planche.types-murs.note.matiere")}</p>
        </div>
      )}
      {p.erreur && <p className="planche-message" role="alert" data-planche-types-murs-erreur>{p.erreur}</p>}
      {p.note && <p className="inspecteur-aide" data-planche-types-murs-note>{p.note}</p>}
      <p className="inspecteur-aide">{t("planche.types-murs.ifc")}</p>
    </div>
  );
}
