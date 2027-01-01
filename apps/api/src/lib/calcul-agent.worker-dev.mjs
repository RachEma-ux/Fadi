// Les sources TypeScript des modèles sont résolues dans le programme de développement seulement.
import { tsImport } from "tsx/esm/api";

await tsImport("./calcul-agent.worker.ts", import.meta.url);
