// Point d'entrée serverless Vercel : réutilise l'app Express existante.
// Les sessions sont stateless (jeton chiffré), donc chaque fonction peut
// traiter n'importe quelle requête sans état partagé.
import app from '../server/index.js';

export const config = {
  maxDuration: 60,
};

export default app;
