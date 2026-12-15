import { config } from '../config.js';
import { MemoryRepository } from '../repositories/memory.js';
import { createEventService } from './eventService.js';
import { createApp } from '../http/app.js';

const repository = new MemoryRepository();
const eventService = createEventService(repository);
const sampleDate = new Date();
sampleDate.setUTCDate(sampleDate.getUTCDate() + 30);

const sampleEvent = await eventService.createEvent(
  {
    title: 'Summer Sounds',
    city: 'Lagos',
    venue: 'Freedom Park',
    date: sampleDate.toISOString().slice(0, 10),
  },
  'demo-organizer',
);
await eventService.addTier(
  sampleEvent.id,
  { name: 'General Admission', priceCents: 5000, capacity: 50 },
  'demo-organizer',
);
await eventService.publishEvent(sampleEvent.id, 'demo-organizer');

const server = createApp({ repository });

server.on('error', (error) => {
  console.error('HTTP server failed to start.', error);
  process.exitCode = 1;
});

server.listen(config.port, () => {
  console.log(`Event ticketing server listening on port ${config.port}.`);
});
