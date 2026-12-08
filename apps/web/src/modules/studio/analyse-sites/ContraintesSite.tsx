import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { lireGeo } from "./Globe";
import { referencePerimetre } from "./contexte-terrain";
import type { Reference } from "./configuration";

interface Constat {
  code: string; document: string; repere: string; constat: string; juridiction: string;
  debut: string; fin: string | null; scenario: string | null; nonCompensable: boolean | null;
}
interface Lecture {
  version: string; source: string; licence: string; attribution: string; ecartes: number; constats: Constat[];
}
export function ContraintesSite({ references, famille }: { references: Reference[]; famille: "regles" | "eau-risques" }) {
  const perimetre = referencePerimetre(references, "zone-etude");
  const [couche, choisir] = useState("");
  const [date, dater] = useState("");
  const couches = useQuery({
    queryKey: ["studio05-contexte-prive", "catalogue-contraintes"], gcTime: 0,
    queryFn: ({ signal }) => lireGeo<{ couches: { id: string; titre: string; proprietesExposees: string[] }[] }>("catalogue", signal),
  });
  const disponibles = couches.data?.couches.filter(c => c.proprietesExposees.includes("studio05_nature")) ?? [];
  const prete = !!perimetre && disponibles.some(c => c.id === couche) && !!date;
  const lecture = useQuery({
    queryKey: ["studio05-contexte-prive", "contraintes", famille, perimetre, couche, date], enabled: prete, gcTime: 0, retry: false,
    queryFn: ({ signal }) => lireGeo<Lecture>("contraintes-site?" + new URLSearchParams({
      zone: perimetre!.id, revision: String(perimetre!.revision), famille, couche, date,
    }), signal),
  });
  return <article>
    <h3>{famille === "regles" ? "Clauses recoupant le périmètre" : "Constats d’eau et de risque"}</h3>
    <p>{famille === "regles" ? "Les clauses affichées demandent une revue de leur applicabilité." : "Lecture des documents de risque. La simulation hydrologique est indisponible."}</p>
    {!perimetre && <p>Retenez une zone d’étude dans Parcelles et repères.</p>}
    {couches.isError ? <p role="alert">Catalogue inaccessible.</p> : couches.isPending ? <p>Chargement du catalogue…</p> :
      !disponibles.length ? <p>Aucune couche documentaire compatible.</p> :
      <label>Couche documentaire<select value={couche} onChange={e => choisir(e.target.value)}>
        <option value="">Choisir une couche</option>{disponibles.map(c => <option value={c.id} key={c.id}>{c.titre}</option>)}
      </select></label>}
    <label>Date d’examen<input type="date" value={date} onChange={e => dater(e.target.value)} /></label>
    {prete && (lecture.isError ? <p role="alert">Lecture indisponible pour cette révision et ces droits.</p> :
      lecture.isPending ? <p>Chargement des constats…</p> : <>
        <p>{lecture.data.source} · {lecture.data.version} · {lecture.data.attribution} · {lecture.data.licence}</p>
        {!lecture.data.constats.length && <p>Aucun constat qualifié pour ce périmètre et cette date.</p>}
        <p>Références écartées</p><output>{lecture.data.ecartes}</output>
        {lecture.data.constats.map(c => <section key={c.code}><h4>{c.document} · {c.repere}</h4>
          <p>{c.constat}</p><p>{c.juridiction} · {c.debut}{c.fin && " – " + c.fin}</p>
          {c.scenario && <p>{c.scenario}</p>}
          {c.nonCompensable === true && <strong>Contrainte non compensable déclarée par la source</strong>}
        </section>)}
      </>)}
  </article>;
}
