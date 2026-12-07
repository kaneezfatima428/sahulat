import http from 'node:http';
import './config/env.js';
import { env } from './config/env.js';
import connectDB from './config/db.js';
import app from './app.js';

const httpServer = http.createServer(app);

(async () => {
  await connectDB();
})();

if (env.nodeEnv !== 'production' || process.env.VERCEL !== '1') {
  httpServer.listen(env.port, () => {
    console.log('==================================================');
    console.log(`Sahulat Server running on port ${env.port}`);
    console.log(`REST API : http://localhost:${env.port}/api/health`);
    console.log('==================================================');
  });
}

export { httpServer };
export default app;
