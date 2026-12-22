import type request from "supertest";

/** Suppression confirmée d'un projet dans un essai : lit le contrôle, puis renvoie le code et l'empreinte lus. */
export async function supprimerProjetConfirme(client: Pick<ReturnType<typeof request.agent>, "get" | "delete">, id: string): Promise<request.Response> {
  const [projet, controle] = [await client.get(`/projects/${id}`), await client.get(`/projects/${id}/suppression`)];
  return client.delete(`/projects/${id}`).send({ code: projet.body.code, empreinte: controle.body.empreinte });
}
