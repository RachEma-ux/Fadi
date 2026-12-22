/**
 * Corps JSON d'un envoi qui porte un dessin : compressé quand il est lourd et que le navigateur sait le faire, sinon tel
 * quel. Un relevé réel de 10,7 Mo part en 1,8 Mo : l'enregistrement suit même sur une liaison lente.
 */
/** En caractères : les envois courants, plus légers, partent sans attendre. */
const COMPRESSER_AU_DELA = 1024 * 1024;

export interface CorpsEnvoye {
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | Blob;
}

export async function corpsJson(...parties: readonly string[]): Promise<CorpsEnvoye> {
  const headers = { "Content-Type": "application/json" };
  if (parties.reduce((n, p) => n + p.length, 0) <= COMPRESSER_AU_DELA) return { headers, body: parties.join("") };
  const clair = new Blob([...parties]);
  if (typeof CompressionStream === "undefined") return { headers, body: clair };
  try {
    const body = await new Response(clair.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    return { headers: { ...headers, "Content-Encoding": "gzip" }, body };
  } catch {
    return { headers, body: clair };
  }
}
