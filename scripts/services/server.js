import { config } from '../../src/config.js';
import { createApp } from '../../src/http/app.js';

const server = createApp();

server.on('error', (error) => {
  console.error('HTTP server failed to start.', error);
  process.exitCode = 1;
});

server.listen(config.port, () => {
  console.log(`Event ticketing server listening on port ${config.port}.`);
});
