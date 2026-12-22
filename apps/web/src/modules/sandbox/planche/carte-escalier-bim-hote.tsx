import { concevoirEscalierV2, lireEscalierNatifParOccurrence, proposerTremieFormeEscalier, type Modele, type Id } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";
import { useEffect, useState } from "react";
import type { PaquetExtension } from "@parcours/sandbox-planche-model";
import { preparerActionsBimEscalier, type CapacitesBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
import { capacitesLectureBimNatives, prouverCarteEscalierActive } from "./escaliers-v2-bim-hote";
import { CHEMINS_ICONES_ESCALIERS, ICONE_ACTION_RESULTAT_BIM, ICONE_COMMANDE_BIM, type NomIconeEscalier } from "./icones-escaliers";

/** Icône Tabler de la commande, au trait, couleur du texte du bouton ; décorative, le libellé reste le nom accessible. */
function IconeEscalier({ nom }: { nom: NomIconeEscalier }) {
  return <svg aria-hidden="true" data-tabler={nom} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}><path d={CHEMINS_ICONES_ESCALIERS[nom]} /></svg>;
}
const avecIcone = { display: "inline-flex", alignItems: "center", gap: "0.4rem" } as const;

type Actions = NonNullable<ReturnType<typeof preparerActionsBimEscalier>>;
type Reponse = ReturnType<Actions["executer"]>;
type Point = readonly [number, number];
type Service = Pick<CapacitesBimEscalier, "cadrerDansVueNative" | "demanderConfirmationPercement" | "percerTremieNativement" | "enregistrerFichierConfirme" | "modifierFormeNative">;

function Schema({ traits, titre }: { traits: readonly (readonly Point[])[]; titre: string }) {
  const points = traits.flat();
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  const s = Math.max(w, h);
  if (!points.length || !Number.isFinite(s) || s <= 0) return null;
  return <svg role="img" aria-label={titre} viewBox="0 0 100 65" style={{ display: "block", width: "100%", maxHeight: 110 }}>
    {traits.map((tr, i) => <polyline key={i} points={tr.map(([px, py]) => `${50 + (px - x - w / 2) * 53 / s},${32.5 - (py - y - h / 2) * 53 / s}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="0.65" />)}
  </svg>;
}

/**
 * F07.4 P2 : paramètres enregistrés d’une forme native courbe ou hélicoïdale (objet v2). Rien n’est déduit ; le giron
 * sur foulée vient du calcul de conception du modèle ; l’échappée n’est pas calculée.
 */
export function lireFormeRadiale(m: Modele, occurrence: Id) {
  const e = lireEscalierNatifParOccurrence(m, occurrence);
  if (e?.genre !== "v2-etude" || e.objet.version !== 2 || e.geometrie !== "intacte") return null;
  const p = e.objet.parametres;
  if (p.type !== "courbe" && p.type !== "helicoidal") return null;
  const conception = concevoirEscalierV2(p);
  const gironFouleeM = conception.ok ? conception.conception.gironFouleeM ?? null : null;
  const commun = { largeurM: p.largeurM, contremarches: p.contremarches, hauteurM: p.hauteurM, gironFouleeM, sens: p.sens };
  if (p.type === "helicoidal") return { type: "helicoidal" as const, ...commun,
    rayonInterieurM: p.rayonInterieurM, fouleeM: p.fouleeM ?? null, degagementEntreToursM: p.degagementEntreToursM };
  return p.trajetM ? { type: "courbe" as const, ...commun, pointsTrace: p.trajetM.length, fouleeM: p.fouleeM } : null;
}

function BlocForme({ forme, quantite }: { forme: NonNullable<ReturnType<typeof lireFormeRadiale>>; quantite: (v: unknown, unite: string) => string }) {
  const sens = forme.sens === "gauche" ? "Gauche" : "Droite";
  const lignes: [string, string][] = forme.type === "helicoidal" ? [
    ["Sens", sens], ["Rayon intérieur", quantite(forme.rayonInterieurM, "m")], ["Distance de foulée", quantite(forme.fouleeM, "m")],
    ["Dégagement entre tours", quantite(forme.degagementEntreToursM, "m")],
  ] : [
    ["Tracé", `instantané de ${forme.pointsTrace} points`], ["Côté intérieur", sens], ["Distance de foulée", quantite(forme.fouleeM, "m")],
  ];
  lignes.push(["Largeur", quantite(forme.largeurM, "m")], ["Contremarches", quantite(forme.contremarches, "")],
    ["Hauteur déclarée", quantite(forme.hauteurM, "m")], ["Giron sur foulée", quantite(forme.gironFouleeM, "m")], ["Échappée", quantite(null, "m")]);
  return <div data-escalier-bim-forme={forme.type} style={{ margin: "0.55rem 0 0.2rem", border: "1px solid var(--line, #dce5df)", borderRadius: 5, padding: "0.45rem 0.55rem" }}>
    <h5 style={{ margin: "0 0 0.25rem" }}>{forme.type === "helicoidal" ? "Forme : hélicoïdal" : "Forme : courbe sur tracé"}</h5>
    <dl style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "0.1rem 0.7rem", margin: 0 }}>
      {lignes.map(([nom, valeur]) => <div key={nom} style={{ display: "contents" }}><dt>{nom}</dt><dd style={{ margin: 0, textAlign: "right" }}>{valeur}</dd></div>)}
    </dl>
    <p><small>{forme.type === "helicoidal" ? "Valeurs de l’objet natif. Ce qui n’est pas calculé reste « Non évalué »."
      : "Le tracé est une copie prise à la pose : modifier la courbe d’origine ne change pas l’escalier."}</small></p>
  </div>;
}

export function CarteEscalierBimHote({ paquet, cible, lireCible, lirePreuve, services, langue }: {
  paquet: PaquetExtension; cible: CibleBimEscalier; lireCible: () => CibleBimEscalier | null;
  lirePreuve: () => Promise<string | null>; services: Service; langue: "fr" | "en";
}) {
  const [actions, setActions] = useState<Actions | null>(null);
  const [resultat, setResultat] = useState<Reponse | null>(null);
  const [occupee, setOccupee] = useState(false);
  const [plansEtat, setPlansEtat] = useState<"sans-objet" | "chargement" | "ok" | "indisponible">("sans-objet");
  const vue = !!services.cadrerDansVueNative;
  useEffect(() => {
    let active = true;
    setActions(null); setResultat(null); setOccupee(false); setPlansEtat("sans-objet");
    void prouverCarteEscalierActive(paquet, lirePreuve).then(async (preuve) => {
      if (!active || !preuve || !lireCible()) return;
      const natif = lireEscalierNatifParOccurrence(cible.modele, cible.occurrence);
      const hote: CapacitesBimEscalier = { ...capacitesLectureBimNatives(cible.modele, cible.occurrence), ...services };
      setActions(preparerActionsBimEscalier(cible, lireCible, hote));
      // Le chargement du même moteur plan ne masque pas la carte et ses autres commandes.
      if (natif?.genre !== "v2-etude" || natif.objet.version !== 2 || natif.geometrie !== "intacte") return;
      setPlansEtat("chargement");
      const plans = (await chargerBooleens().catch(() => null))?.plans;
      if (!active || !lireCible()) return;
      setPlansEtat(plans ? "ok" : "indisponible");
      if (plans) setActions(preparerActionsBimEscalier(cible, lireCible, {
        ...hote, proposerTremie: c => proposerTremieFormeEscalier(c.modele, c.occurrence, plans),
        ...(hote.percerTremieNativement ? { percerTremieNativement: (c, p) => hote.percerTremieNativement!(c, p, plans) } : {}),
      }));
    });
    return () => { active = false; };
    // Les services sont attachés au panneau ; les callbacks consultent uniquement les refs hôte fraîches.
  }, [paquet, cible.planche, cible.modele, cible.occurrence, cible.revision, cible.lecture, vue, langue]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!actions) return null;
  const forme = lireFormeRadiale(cible.modele, cible.occurrence);
  const ne = "Non évalué";
  const nombres = new Intl.NumberFormat(langue, { maximumFractionDigits: 3 });
  const quantite = (v: unknown, unite: string) => typeof v === "number" && Number.isFinite(v) ? `${nombres.format(v)} ${unite}`.trim() : ne;
  const regles = [
    resultat?.etat === "quantitatifs" && Object.hasOwn(resultat.donnees, "hauteurPoseeM")
      ? ["hauteurPoseeM", "Hauteur de la volée posée", "m"]
      : ["hauteurDeclareeM", "Hauteur déclarée entre niveaux", "m"],
    ["gironDeclareM", "Giron calculé", "m"],
    ["contremarchesDeclarees", "Contremarches déclarées", ""],
    ["largeurM", "Largeur mesurée du solide", "m"],
    ["longueurFouleeM", "Longueur mesurée de la volée", "m"],
    ["volumeM3", "Volume mesuré du solide", "m³"],
    ["echappeeM", "Échappée", "m"],
  ] as const;
  const agir = async (action: () => Reponse | Promise<Reponse>) => {
    setOccupee(true);
    try {
      setResultat(await prouverCarteEscalierActive(paquet, lirePreuve) ? await action() : { etat: "refusee", raison: "indisponible" });
    } catch { setResultat({ etat: "refusee", raison: "echec" }); }
    finally { setOccupee(false); }
  };
  const commencer = (action: () => Reponse | Promise<Reponse>) => (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.nativeEvent.isTrusted && !occupee) void agir(action);
  };
  return <section data-carte-escalier-bim-natif={cible.occurrence} data-escalier-bim-moteur-plan={plansEtat} aria-label={actions.carte.titre} style={{padding: "0.7rem", overflowWrap: "anywhere"}}>
    <h4>{actions.carte.titre}</h4><p>{actions.carte.description}</p>
    {forme && <BlocForme forme={forme} quantite={quantite} />}
    {plansEtat === "chargement" && <p role="status">{langue === "en" ? "Loading opening geometry…" : "Chargement de la géométrie de trémie…"}</p>}
    {plansEtat === "indisponible" && <p role="status">{langue === "en" ? "The opening geometry engine is unavailable." : "Le moteur de géométrie de trémie est indisponible."}</p>}
    <div style={{display: "grid", gap: "0.45rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 8rem), 1fr))"}}>
      {actions.carte.commandes.map((c) => <div key={c.id}><button type="button" data-commande-bim={c.id} style={avecIcone}
        disabled={occupee || !("action" in c)}
        {...("action" in c ? { onClick: commencer(() => c.action === "modifier-forme" ? actions.modifierForme() : actions.executer(c.action)) } : { title: c.motif })}><IconeEscalier nom={ICONE_COMMANDE_BIM[c.id]} />{c.libelle}</button>
        {"motif" in c && <small style={{display: "block"}}>{c.motif}</small>}</div>)}
    </div>
    {resultat?.etat === "effectuee" && <p role="status">{"Action effectuée."}</p>}
    {resultat?.etat === "refusee" && <p role="status">{resultat.raison === "non-confirmee" ? "Action annulée." : "Action indisponible sur cette sélection."}</p>}
    {resultat?.etat === "plans-coupes" && ("genre" in resultat.donnees ? <div data-escalier-bim-projection-etude>
      <p>{"Projection en plan des faces supérieures construites. Coupe non évaluée."}</p>
      <Schema traits={resultat.donnees.traits} titre={"Projection de la géométrie native"} />
    </div> : <div data-escalier-bim-plans>
      <p>{"Emprise de la volée"}: {quantite(resultat.donnees.aireEmpriseM2, "m²")}</p>
      <Schema traits={[[...resultat.donnees.empreinte, resultat.donnees.empreinte[0]!].map((p) => [p.x, p.y])]} titre={"Emprise réelle en plan"} />
      <p>{"Coupe longitudinale au milieu de la volée (m)"}</p>
      <Schema traits={resultat.donnees.coupeLongitudinale} titre={"Coupe du solide réel"} />
    </div>)}
    {resultat?.etat === "quantitatifs" && <dl data-escalier-bim-quantites>{regles.map(([cle, nom, unite]) =>
      <div key={cle}><dt>{nom}</dt><dd>{quantite(resultat.donnees[cle], unite)}</dd></div>)}</dl>}
    {resultat?.etat === "controles" && <dl data-escalier-bim-controles>
      <div><dt>{"Signature du solide natif"}</dt><dd>{resultat.donnees.signatureIntacte === true ? "Intacte" : "Géométrie modifiée"}</dd></div>
      <div><dt>{"Tolérances dimensionnelles et conformité réglementaire"}</dt><dd>{ne}</dd></div>
    </dl>}
    {resultat?.etat === "choix-export" && <p>{resultat.formats.map((f) => <button key={f} type="button" disabled={occupee}
      data-escalier-bim-export={f} style={avecIcone} onClick={commencer(() => actions.exporter(f))}><IconeEscalier nom={ICONE_ACTION_RESULTAT_BIM[f]} />{f.toUpperCase()}</button>)}</p>}
    {resultat?.etat === "tremie" && <div data-escalier-bim-tremie>
      {resultat.proposition.etat === "a-confirmer" ? <>
        <p>{"Aperçu sur la dalle d’arrivée. Aucun percement appliqué."}</p>
        <Schema traits={[[...resultat.proposition.contour, resultat.proposition.contour[0]!].map((p) => [p.x, p.y])]} titre={"Contour proposé"} />
        {resultat.confirmable && <button type="button" disabled={occupee} data-escalier-bim-percer style={avecIcone} onClick={commencer(actions.confirmerTremie)}><IconeEscalier nom={ICONE_ACTION_RESULTAT_BIM.percer} />{"Demander le percement"}</button>}
      </> : <p>{resultat.proposition.etat === "deja-percee" ? "Cette trémie existe déjà."
        // Revue de A sur #890 : une ouverture indépendante n'est pas reprise ; un refus du percement est dit avec son motif.
        : resultat.proposition.raison === "ouverture-independante" ? "Une ouverture indépendante occupe ce contour. Elle n’est pas liée à cet escalier : rien n’est percé."
        : resultat.proposition.raison === "tremie-refusee" && resultat.proposition.motif ? <><span>{"Percement refusé :"}</span> <span data-escalier-bim-tremie-motif>{resultat.proposition.motif}</span></>
        : "Aucune trémie valide sur la dalle d’arrivée."}</p>}
    </div>}
  </section>;
}
