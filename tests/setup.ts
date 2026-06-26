import { afterAll } from "bun:test";
import { closeDb } from "../src/db/client";

// Close the shared DB connection once, after the whole suite, so the test
// process exits cleanly. Preloaded via bunfig.toml.
afterAll(async () => {
  await closeDb();
});
