import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  detailsTrousDalles,
  etendueEspace,
  lireNoyauAscenseur,
  murBordeGaine,
  objetsDeClasse,
  niveauxTraverses,
  raisonVerrou,
  type Commande,
  type ModeleAtelier,
  type Occurrence, accord } from "@parcours/atelier-model";
import { LANGUE } from "../../../../lib/i18n";
import { t } from "../messages";
import { IconeAtelier } from "../../icones/Icone";
import { niveauSansTremie } from "./noyau-tremies";

interface Props {
  etat: ModeleAtelier;
  selection?: Occurrence<"noyau:ascenseur">;
  readOnly: boolean;
  demandeOutils?: () => void;
  onCommandes: (commandes: Commande[], label: string) => void;
}

type Noyau = Occurrence<"noyau:ascenseur">;
type Liens = Noyau["params"];
type Tremie = Liens["tremies"][number];

const liensVides = (): Liens => ({ nom: null, gaineId: "", murIds: [], tremies: [] });
const cle = (t: Tremie) => JSON.stringify([t.dalleId, t.empreinteContour]);
const modifier = <T,>(liste: T[], valeur: T, coche: boolean, id: (x: T) => string) =>
  coche ? [...liste, valeur] : liste.filter((x) => id(x) !== id(valeur));

function memesLiens(a: Liens, b: Liens): boolean {
  return a.gaineId === b.gaineId && JSON.stringify([...a.murIds].sort()) === JSON.stringify([...b.murIds].sort())
    && JSON.stringify(a.tremies.map(cle).sort()) === JSON.stringify(b.tremies.map(cle).sort());
}

function nomObjet(o: { id: string; params: { nom?: string | null } }): string {
  return o.params.nom || o.id;
}

function niveauNom(etat: ModeleAtelier, id: string | null | undefined): string {
  return id ? etat.niveaux[id]?.nom ?? id : "Niveau non évalué";
}

// Chemins de l'icône elevator, collection outline de @tabler/icons 3.49.0 (MIT).
const TRACE_ELEVATOR = [
  "M5 5a1 1 0 0 1 1 -1h12a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-12a1 1 0 0 1 -1 -1l0 -14",
  "M10 10l2 -2l2 2",
  "M10 14l2 2l2 -2",
];

function PictoElevator({ taille = 20 }: { taille?: number }) {
  return <svg viewBox="0 0 24 24" width={taille} height={taille} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-tabler-icon="elevator">{TRACE_ELEVATOR.map((d) => <path key={d} d={d} />)}</svg>;
}

/** Entrée Outils → Créer de l'Atelier ; ouvre le formulaire natif, sans commande ni raccourci. */
export function EntreeOutilsNoyauAscenseur({ readOnly, onOuvrir }: { readOnly: boolean; onOuvrir: () => void }) {
  const libelle = t("noyau.ascenseur.outils");
  return <button type="button" className="outil" aria-label={libelle} title={libelle} disabled={readOnly}
    data-atelier-outil-noyau-ascenseur onClick={onOuvrir}>
    <PictoElevator taille={18} /> <span className="outil-libelle">{libelle}</span>
  </button>;
}

export function NoyauAscenseur({ etat, selection, readOnly, demandeOutils, onCommandes }: Props) {
  const [ouvert, setOuvert] = useState(!!selection);
  const [id, setId] = useState(selection?.id ?? "");
  const [edition, setEdition] = useState(false);
  const [liens, setLiens] = useState<Liens>(selection?.params ?? liensVides);
  const [attendu, setAttendu] = useState<{ id: string; liens: Liens } | null>(null);
  const [retrait, setRetrait] = useState("");
  const [message, setMessage] = useState("");
  const gaineChamp = useRef<HTMLSelectElement>(null);
  const modifierBouton = useRef<HTMLButtonElement>(null);
  const ouvrirBouton = useRef<HTMLButtonElement>(null);
  const placerFocus = useRef<"gaine" | "modifier" | "ouvrir" | null>(null);

  const noyaux = useMemo(() => objetsDeClasse(etat, "noyau:ascenseur"), [etat]);
  const noyau = noyaux.find((n) => n.id === id);
  const desactive = readOnly || (!!noyau && !!raisonVerrou(etat, noyau));
  const selectionActive = ouvert && edition && !desactive;
  const gaines = useMemo(() => selectionActive ? objetsDeClasse(etat, "espace").filter((o) => o.params.niveauHautId && etendueEspace(etat, o)) : [], [etat, selectionActive]);
  const murs = useMemo(() => selectionActive ? objetsDeClasse(etat, "mur") : [], [etat, selectionActive]);
  const details = useMemo(() => selectionActive ? detailsTrousDalles(etat) : [], [etat, selectionActive]);
  const gaine = gaines.find((o) => o.id === liens.gaineId);
  const traverses = new Set(gaine ? niveauxTraverses(etat, gaine) : []);
  const protections = useMemo(() => noyaux.filter((n) => n.id !== id), [noyaux, id]);
  const gainesLibres = gaines.filter((g) => g.id === liens.gaineId || !protections.some((n) => n.params.gaineId === g.id));
  const mursPossibles = murs.filter((m) => !!gaine && !!m.niveauId
    && (m.niveauId === gaine.niveauId || traverses.has(m.niveauId)) && murBordeGaine(m, gaine)
    && !protections.some((n) => n.params.murIds.includes(m.id)));
  const trierTremies = details.filter((d) => traverses.has(d.niveauId));
  const candidats = trierTremies.flatMap((d) => d.trous
    .filter((t) => !t.anomalies.length && t.aireProjetee !== null
      && !protections.some((n) => n.params.tremies.some((l) => l.dalleId === d.dalleId && l.empreinteContour === t.empreinteContour)))
    .map((t) => ({ dalleId: d.dalleId, empreinteContour: t.empreinteContour })));
  // Le lecteur métier vérifie aussi l’inclusion exacte dans la gaine, absente du seul rapport LOD-4.
  const qualifies = new Set(candidats.length ? lireNoyauAscenseur(etat, {
    id, niveauId: gaine?.niveauId ?? null, params: { ...liens, tremies: candidats },
  }).tremies.map((t) => cle({ dalleId: t.dalle.id, empreinteContour: t.empreinteContour })) : []);
  const tremiesPossibles = trierTremies.map((d) => ({
    ...d, trous: d.trous.filter((t) => qualifies.has(cle({ dalleId: d.dalleId, empreinteContour: t.empreinteContour }))),
  }));
  const cleTremies = new Set(tremiesPossibles.flatMap((d) => d.trous.map((t) => cle({ dalleId: d.dalleId, empreinteContour: t.empreinteContour }))));
  const reliees = new Set(protections.flatMap((n) => n.params.tremies.map(cle)));
  const parNiveau = [...traverses].map((niveauId) => {
    const dalles = tremiesPossibles.filter((d) => d.niveauId === niveauId && d.trous.length);
    return { niveauId, dalles, sans: dalles.length ? null : niveauSansTremie(etat, niveauId, details, reliees) };
  });
  const manquants = liens.tremies.filter((l) => !cleTremies.has(cle(l)));
  const mursManquants = liens.murIds.filter((m) => !mursPossibles.some((x) => x.id === m));
  const brouillon: Noyau = {
    id: id || "", classe: "noyau:ascenseur", niveauId: gaine?.niveauId ?? null,
    definitionId: null, calqueId: null, groupeId: null, phase: null, params: liens, proprietes: {},
  };
  const pret = edition && (!noyau || !memesLiens(noyau.params, liens)) && !!gaine && !!liens.murIds.length && !manquants.length && !mursManquants.length
    && lireNoyauAscenseur(etat, brouillon).evalue;
  const statut = useMemo(() => ouvert && !selectionActive && noyau ? lireNoyauAscenseur(etat, noyau) : null, [etat, noyau, ouvert, selectionActive]);

  useEffect(() => {
    if (attendu) {
      const confirme = noyaux.find((n) => (!attendu.id || n.id === attendu.id) && memesLiens(n.params, attendu.liens));
      if (confirme) {
        placerFocus.current = "modifier";
        setId(confirme.id);
        setLiens(confirme.params);
        setEdition(false);
        setAttendu(null);
        setMessage("Liens confirmés. Les objets existants sont conservés.");
      }
    }
    if (retrait && !noyaux.some((n) => n.id === retrait)) {
      placerFocus.current = "gaine";
      setRetrait("");
      setId("");
      setLiens(liensVides());
      setEdition(true);
      setMessage("Noyau retiré. Les objets existants sont conservés.");
    }
  }, [attendu, noyaux, retrait]);

  useEffect(() => {
    if (placerFocus.current === "gaine" && gaineChamp.current) { gaineChamp.current.focus(); placerFocus.current = null; }
    if (placerFocus.current === "modifier" && modifierBouton.current) { modifierBouton.current.focus(); placerFocus.current = null; }
    if (placerFocus.current === "ouvrir" && ouvrirBouton.current) { ouvrirBouton.current.focus(); placerFocus.current = null; }
  });

  const choisir = useCallback((idSuivant: string) => {
    const cible = noyaux.find((n) => n.id === idSuivant);
    setId(idSuivant);
    setLiens(cible?.params ?? liensVides());
    setEdition(!cible && !readOnly);
    setAttendu(null);
    setRetrait("");
    setMessage("");
  }, [noyaux, readOnly]);

  function annulerEdition() {
    setAttendu(null);
    if (noyau) { placerFocus.current = "modifier"; setEdition(false); }
    else { placerFocus.current = "ouvrir"; setOuvert(false); }
  }

  const debut = useCallback(() => {
    if (readOnly) return;
    placerFocus.current = "gaine";
    setOuvert(true);
    choisir("");
  }, [choisir, readOnly]);

  useEffect(() => {
    if (!demandeOutils) return;
    demandeOutils();
    if (!readOnly && !selection) {
      if (selectionActive) gaineChamp.current?.focus();
      else debut();
    }
  }, [debut, demandeOutils, readOnly, selection, selectionActive]);

  return (
    (!readOnly || noyaux.length > 0) && <section className="inspecteur inspecteur-noyau-ascenseur" aria-label={t("noyau.ascenseur.titre")} data-noyau-ascenseur>
      <header className="inspecteur-tete">
        <h3><PictoElevator /> <span>{t("noyau.ascenseur.titre")}</span></h3>
      </header>
      {!ouvert ? (
        <div className="noyau-actions">
          {!readOnly && <button type="button" ref={ouvrirBouton} onClick={debut}>{t("noyau.ascenseur.definir")}</button>}
          {noyaux.length > 0 && <button type="button" onClick={() => { setOuvert(true); choisir(noyaux[0]!.id); }}>Consulter les noyaux</button>}
        </div>
      ) : (
        <>
          <p>Relier les objets déjà modélisés. Aucun mur ni vide n’est créé.</p>
          {noyaux.length > 0 && (
            <label className="noyau-selecteur">
              <span>Noyaux existants</span>
              <select value={id} onChange={(e) => choisir(e.target.value)}>
                <option value="">{readOnly ? "Choisir un noyau" : "Nouveau noyau"}</option>
                {noyaux.map((n) => <option key={n.id} value={n.id} translate="no">{nomObjet(n)}</option>)}
              </select>
            </label>
          )}
          {edition && !desactive ? (
            <form onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              annulerEdition();
            }} onSubmit={(e) => {
              e.preventDefault();
              if (!pret) return;
              setAttendu({ id, liens });
              setMessage("");
              onCommandes([{ type: "noyau.ascenseur.enregistrer", params: { ...(id ? { id } : {}), gaineId: liens.gaineId, murIds: liens.murIds, tremies: liens.tremies, ...(liens.nom ? { nom: liens.nom } : {}) } }], "Confirmer les liens du noyau d’ascenseur");
            }}>
              <fieldset>
                <legend>Gaine d’ascenseur</legend>
                <select ref={gaineChamp} aria-label="Gaine d’ascenseur" value={liens.gaineId} onChange={(e) => {
                  setLiens({ ...liens, gaineId: e.target.value, murIds: [], tremies: [] });
                  setMessage("");
                  setAttendu(null);
                }}>
                  <option value="">Choisir une gaine existante</option>
                  {liens.gaineId && !gaine && <option value={liens.gaineId} disabled>Gaine non évaluée</option>}
                  {gainesLibres.map((g) => <option key={g.id} value={g.id} translate="no">{nomObjet(g)} · {niveauNom(etat, g.niveauId)} → {niveauNom(etat, g.params.niveauHautId)}</option>)}
                </select>
              </fieldset>
              <fieldset>
                <legend>Murs existants</legend>
                {mursPossibles.map((m) => (
                  <label className="noyau-case" key={m.id}><input type="checkbox" checked={liens.murIds.includes(m.id)} onChange={(e) => {
                    setLiens({ ...liens, murIds: modifier(liens.murIds, m.id, e.target.checked, (x) => x) });
                    setAttendu(null);
                  }} /><span translate="no">{nomObjet(m)} · {niveauNom(etat, m.niveauId)}</span></label>
                ))}
                {mursManquants.map((m) => (
                  <label className="noyau-case" key={m}><input type="checkbox" checked onChange={() => setLiens({ ...liens, murIds: liens.murIds.filter((x) => x !== m) })} /><span>Mur non évalué</span><small translate="no">{m}</small></label>
                ))}
                {!mursPossibles.length && <p>Aucun mur admissible.</p>}
              </fieldset>
              <fieldset>
                <legend>Trémies existantes par niveau</legend>
                {parNiveau.map(({ niveauId, dalles, sans }) => sans ? (
                  <div className="noyau-sans-tremie" key={niveauId} data-noyau-sans-tremie={niveauId}>
                    <p className="noyau-sans-tremie-titre"><IconeAtelier nom="alerte" /><span><span translate="no">{sans.niveauNom}</span>{LANGUE === "en" ? ": " : "\u00a0: "}<span>aucune trémie lisible</span></span></p>
                    <p>{sans.raison}</p>
                    {sans.correction && <>
                      <button type="button" disabled={sans.correction.verrou} onClick={() => { setMessage(""); onCommandes([sans.correction!.commande], "Retirer le sommet répété de la dalle"); }}>Retirer le sommet répété</button>
                      <p className="noyau-sans-tremie-note">{sans.correction.verrou ? "La dalle est verrouillée : la déverrouiller d'abord." : sans.correction.retombee ? "La surface de la dalle ne change pas ; sa retombée de rive sera de nouveau dessinée. Annuler rétablit le contour d'un seul geste." : "La forme et la surface de la dalle ne changent pas. Annuler rétablit le contour d'un seul geste."}</p>
                    </>}
                  </div>
                ) : dalles.map((d) => (
                  <div key={d.dalleId}>
                    <p translate="no">{d.niveauNom} · {d.dalleNom}</p>
                    {d.trous.map((t) => {
                      const lien = { dalleId: d.dalleId, empreinteContour: t.empreinteContour };
                      return <label className="noyau-case" key={cle(lien)}>
                        <input type="checkbox" checked={liens.tremies.some((l) => cle(l) === cle(lien))} onChange={(e) => {
                          setLiens({ ...liens, tremies: modifier(liens.tremies, lien, e.target.checked, cle) });
                          setAttendu(null);
                        }} /> <span>{`Trémie ${t.rang}`}</span>
                      </label>;
                    })}
                  </div>
                )))}
                {manquants.map((t) => (
                  <label className="noyau-case" key={cle(t)}><input type="checkbox" checked onChange={() => setLiens({ ...liens, tremies: liens.tremies.filter((x) => cle(x) !== cle(t)) })} /><span>Trémie non évaluée</span><small translate="no">{t.dalleId}</small></label>
                ))}
                {!cleTremies.size && <p>Aucune trémie attestée dans les dalles admissibles.</p>}
                <p className="inspecteur-meta">Les ouvertures restent liées à leurs dalles.</p>
              </fieldset>
              <p>{`${accord(liens.murIds.length, "mur")} · ${accord(liens.tremies.length, "trémie")} · ${gaine ? "1 gaine" : "0 gaine"}`}</p>
              <div className="noyau-actions">
                <button type="submit" disabled={!pret}>Confirmer les liens</button>
                <button type="button" onClick={annulerEdition}>Annuler</button>
              </div>
            </form>
          ) : noyau && statut ? (
            <>
              <p>{statut.evalue ? "Les éléments restent dans leur structure." : "Liens non évalués. Aucun rattachement automatique."}</p>
              <dl className="noyau-bilan">
                <div><dt>Gaine d’ascenseur</dt><dd>{statut.gaine ? <span translate="no">{nomObjet(statut.gaine)}</span> : "Non évaluée"}</dd></div>
                <div><dt>Murs existants</dt><dd>{statut.murs.length}</dd></div>
                <div><dt>Trémies existantes par niveau</dt><dd>{statut.tremies.length}</dd></div>
              </dl>
              {!desactive && <div className="noyau-actions">
                <button type="button" ref={modifierBouton} onClick={() => { placerFocus.current = "gaine"; setLiens(noyau.params); setEdition(true); setMessage(""); }}>{t("noyau.ascenseur.modifier")}</button>
                <button type="button" onClick={() => {
                  setRetrait(noyau.id);
                  setMessage("");
                  onCommandes([{ type: "noyau.ascenseur.retirer", params: { id: noyau.id } }], "Retirer le noyau d’ascenseur");
                }}>{t("noyau.ascenseur.retirer")}</button>
              </div>}
            </>
          ) : null}
          <p role="status">{message || (edition && !desactive ? (pret ? "Les liens peuvent être confirmés." : "À vérifier : gaine, murs et trémies par niveau.") : "")}</p>
          <div className="inspecteur-meta">
            <p>Équipement : non évalué</p>
            <p>Cabine, machinerie, charge, vitesse et conformité non renseignées.</p>
          </div>
        </>
      )}
    </section>
  );
}
