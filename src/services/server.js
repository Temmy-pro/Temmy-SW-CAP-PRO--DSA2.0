import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../../src/config.js';
import { createApp } from '../../src/http/app.js';

const __filename = fileURLToPath(import.meta.url);

const __dirname = path.dirname(__filename);

const publicDirectory = path.join(__dirname, '..', 'public');

const server = createApp();

server.on('error', (error) => {
  console.error('HTTP server failed to start.', error);
  process.exitCode = 1;
});

server.listen(config.port, () => {
  console.log(`Event ticketing server listening on port ${config.port}.`);
});
