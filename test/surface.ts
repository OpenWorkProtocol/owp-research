// Tests run against the pinned reference snapshot shipped in this repository.
// Any change these narratives would require of that snapshot is still a spec
// finding, recorded as evidence rather than patched into the runtime.
import { Surface, OwpError } from '../vendor/owp-reference/src/surface.ts';
import { Store } from '../vendor/owp-reference/src/store.ts';
import { makeServer } from '../vendor/owp-reference/src/http.ts';

// The runtime, and nothing else: each test file builds its own client set, so
// this module exports the surface's own names and no local scaffolding.
export { Surface, Store, OwpError, makeServer };
