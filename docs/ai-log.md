# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: Build 1 prompt (docs/build-1.md)
- **What I asked:** Implement the terminal-only domain core, secure IDs and references, FIFO waitlist, booking/cancellation rules, demo and lookup benchmark.
- **What came back:** The existing Build 1 implementation, with updates to validation, reference generation, and demo output.
- **What was wrong (or "nothing"):** The ID helper did not export `newReference`, inputs were not consistently validated, failed bookings needed stronger no-mutation checks, the benchmark used `Math.random`, and the demo did not explicitly name the next person. These were corrected and verified.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the booking state machine, layered architecture documentation, a Node HTTP server with static-file serving and health checks, configuration, and tests.
- **What came back:** Added the state machine, HTTP router and app, server configuration and entry point, and focused state-machine, router, and HTTP tests. The architecture diagrams and `start` script were already present and were retained.
- **What was wrong (or "nothing"):** No behavior from the existing domain needed changing; all automated tests passed.

## Build 5

### Prompts 1 and 2: SQLite and the overselling fix (docs/build-5.md)
- **What I asked:** Persist the existing API data in SQLite, seed a demo event, and reproduce then prevent overselling with 50 simultaneous bookings.
- **What came back:** Added the SQLite schema and repository, connected the server to a persistent database, and added seed, oversell, and concurrency-test scripts.
- **What was wrong (or "nothing"):** A read/check/save baseline let all 50 requests create bookings while inventory recorded only one seat sold. Seat reservation now uses one conditional SQLite update in the booking transaction; the final demo and tests report one success, 49 `SOLD_OUT`, and one seat sold.
