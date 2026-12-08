import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { qualifierLecture, type ContexteChamp } from "@parcours/geodata-model";
import { lireGeo } from "./Globe";

const cle = ["studio05-contexte-prive", "champs"] as const;
type Notice = Pick<ContexteChamp, "id" | "revision">;
type Mesure = { valeur: number | { vitesse: number; u: number; v: number } | null };

export function ChampEnvironnement() {
  const [selection, choisir] = useState("");
  const liste = useQuery({
    queryKey: [...cle, "liste"], queryFn: ({ signal }) => lireGeo<{ champs: Notice[] }>("champs", signal),
    gcTime: 0, retry: false,
  });
  const notice = liste.data?.champs.find(c => c.id === selection);
  const chemin = notice && `champs/${encodeURIComponent(notice.id)}`;
  const champ = useQuery({
    queryKey: [...cle, notice?.id, notice?.revision], enabled: !!notice, gcTime: 0, retry: false,
    queryFn: ({ signal }) => lireGeo<ContexteChamp>(`${chemin}?${new URLSearchParams({ revision: notice!.revision, vue: "contexte" })}`, signal),
  });
  return <section aria-label="Champs environnementaux">
    {liste.isError || champ.isError ? <p role="alert">Lecture du champ impossible.</p> :
      liste.isPending ? <p>Lecture des champs…</p> :
      !liste.data.champs.length ? <p>Aucun champ environnemental qualifié.</p> :
      <label>Champ environnemental<select value={selection} onChange={e => choisir(e.target.value)}>
        <option value="">Choisir un champ</option>
        {liste.data.champs.map(c => <option key={c.id} value={c.id}>{c.id} · {c.revision}</option>)}
      </select></label>}
    {notice && champ.data && !champ.isError && !liste.isError && <LectureChamp key={JSON.stringify(notice)} champ={champ.data} />}
  </section>;
}

function LectureChamp({ champ }: { champ: ContexteChamp }) {
  const [x, setX] = useState(""), [y, setY] = useState(""), [pas, setPas] = useState("");
  const [instant, setInstant] = useState(champ.instants[0] ?? "");
  const [lecture, setLecture] = useState(false);
  const nombre = (v: string) => v.trim() ? Number(v) : NaN;
  const qualite = qualifierLecture(champ, nombre(x), nombre(y), instant, nombre(pas));
  const anime = champ.animation && qualite.valeurs;
  useEffect(() => {
    if (!lecture || !anime) return;
    const timer = window.setInterval(() => setInstant(t => champ.instants[(champ.instants.indexOf(t) + 1) % champ.instants.length]!), 1000);
    return () => window.clearInterval(timer);
  }, [lecture, anime, champ.instants]);
  const mesure = useQuery({
    queryKey: [...cle, champ.id, champ.revision, x, y, instant, "echantillon"], gcTime: 0, retry: false,
    enabled: qualite.valeurs,
    queryFn: ({ signal }) => lireGeo<Mesure>(`champs/${encodeURIComponent(champ.id)}/echantillon?${new URLSearchParams({ revision: champ.revision, x, y, instant })}`, signal),
  });
  const v = mesure.data?.valeur;
  return <article>
    <h3>{champ.id} · {champ.niveau}</h3>
    <p>Révision · {champ.revision}</p>
    <p>Méthode · {champ.methode}</p><p>Rapport qualité · {champ.rapportQualite}</p>
    <p>Sources · {champ.sources.map(s => s.datasetId + " / " + s.versionId).join(", ")}</p>
    <p>Repère · {champ.crs}</p>
    {champ.grille && <p>Pas de grille dans le repère source · {champ.grille.dx} × {champ.grille.dy}</p>}
    <p>Période · {champ.instants[0]} — {champ.instants.at(-1)}</p>
    <p>Incertitude · consulter le rapport qualité.</p>
    {champ.niveau === "E0" ? <p>Champ illustratif.</p> : <>
      <label>X <input type="number" step="any" value={x} onChange={e => setX(e.target.value)} /></label>
      <label>Y <input type="number" step="any" value={y} onChange={e => setY(e.target.value)} /></label>
      <label>Pas maximal acceptable dans le repère source<input type="number" min="0" step="any" value={pas} onChange={e => setPas(e.target.value)} /></label>
      <label>Instant avec fuseau<input value={instant} onChange={e => { setLecture(false); setInstant(e.target.value); }} /></label>
      {x && y && !qualite.territoire && <p>Point hors couverture.</p>}
      {pas && !qualite.echelle && <p>Résolution insuffisante pour le pas demandé.</p>}
      {!qualite.periode && <p>Instant hors période.</p>}
      {anime && <button type="button" aria-pressed={lecture} onClick={() => setLecture(!lecture)}>Parcourir les instants mesurés</button>}
      {qualite.valeurs && (mesure.isError ? <p role="alert">Lecture du champ impossible.</p> :
        mesure.isPending ? <p>Lecture du point…</p> :
        <output>{v == null ? "Point non évalué." : `${typeof v === "number" ? v : v.vitesse} ${champ.unite}`}</output>)}
    </>}
  </article>;
}
