// Les sources TypeScript du noyau sont résolues dans le travailleur de développement seulement.
import { tsImport } from "tsx/esm/api";

await tsImport("./sandbox-step.worker.ts", import.meta.url);
