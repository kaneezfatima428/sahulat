import http from 'node:http';
import './config/env.js';
import { env } from './config/env.js';
import connectDB from './config/db.js';
import app, { allowedOrigins } from './app.js';
import { initSocket } from './sockets/socket.js';

const httpServer = http.createServer(app);
initSocket(httpServer, allowedOrigins);

(async () => {
  await connectDB();
})();

if (env.nodeEnv !== 'production' || process.env.VERCEL !== '1') {
  httpServer.listen(env.port, () => {
    console.log('==================================================');
    console.log(`Sahulat Server running on port ${env.port}`);
    console.log(`REST API : http://localhost:${env.port}/api/health`);
    console.log(`Socket.IO: ws://localhost:${env.port}`);
    console.log('==================================================');
  });
}

export { httpServer };
export default app;
