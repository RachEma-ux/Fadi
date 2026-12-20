import { lireEscalierNatifParOccurrence, proposerTremieFormeEscalier } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";
import { useEffect, useState } from "react";
import type { PaquetExtension } from "@parcours/sandbox-planche-model";
import { preparerActionsBimEscalier, type CapacitesBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
import { capacitesLectureBimNatives, prouverCarteEscalierActive } from "./escaliers-v2-bim-hote";

type Actions = NonNullable<ReturnType<typeof preparerActionsBimEscalier>>;
type Reponse = ReturnType<Actions["executer"]>;
type Point = readonly [number, number];
type Service = Pick<CapacitesBimEscalier, "cadrerDansVueNative" | "demanderConfirmationPercement" | "percerTremieNativement" | "enregistrerFichierConfirme">;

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
      }));
    });
    return () => { active = false; };
    // Les services sont attachés au panneau ; les callbacks consultent uniquement les refs hôte fraîches.
  }, [paquet, cible.planche, cible.modele, cible.occurrence, cible.revision, cible.lecture, vue, langue]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!actions) return null;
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
    {plansEtat === "chargement" && <p role="status">{langue === "en" ? "Loading opening geometry…" : "Chargement de la géométrie de trémie…"}</p>}
    {plansEtat === "indisponible" && <p role="status">{langue === "en" ? "The opening geometry engine is unavailable." : "Le moteur de géométrie de trémie est indisponible."}</p>}
    <div style={{display: "grid", gap: "0.45rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 8rem), 1fr))"}}>
      {actions.carte.commandes.map((c) => <div key={c.id}><button type="button" data-commande-bim={c.id}
        disabled={occupee || !("action" in c)}
        {...("action" in c ? { onClick: commencer(() => actions.executer(c.action)) } : { title: c.motif })}>{c.libelle}</button>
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
      data-escalier-bim-export={f} onClick={commencer(() => actions.exporter(f))}>{f.toUpperCase()}</button>)}</p>}
    {resultat?.etat === "tremie" && <div data-escalier-bim-tremie>
      {resultat.proposition.etat === "a-confirmer" ? <>
        <p>{"Aperçu sur la dalle d’arrivée. Aucun percement appliqué."}</p>
        <Schema traits={[[...resultat.proposition.contour, resultat.proposition.contour[0]!].map((p) => [p.x, p.y])]} titre={"Contour proposé"} />
        {resultat.confirmable && <button type="button" disabled={occupee} data-escalier-bim-percer onClick={commencer(actions.confirmerTremie)}>{"Demander le percement"}</button>}
      </> : <p>{resultat.proposition.etat === "deja-percee" ? "Cette trémie existe déjà." : "Aucune trémie valide sur la dalle d’arrivée."}</p>}
    </div>}
  </section>;
}
