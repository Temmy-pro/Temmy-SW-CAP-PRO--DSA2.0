import { config } from '../../src/config.js';
import { createApp } from '../../src/http/app.js';
import { openDatabase } from '../../src/db/connection.js';
import { SqliteRepository } from '../../src/repositories/sqlite.js';

const database = openDatabase();
const server = createApp({ repository: new SqliteRepository(database) });

server.on('error', (error) => {
  console.error('HTTP server failed to start.', error);
  database.close();
  process.exitCode = 1;
});

server.once('close', () => database.close());

server.listen(config.port, () => {
  console.log(`Event ticketing server listening on port ${config.port}.`);
});
