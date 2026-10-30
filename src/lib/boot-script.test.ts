import { describe, expect, it } from "vitest";
import { ANOMALY_FLASH_MS, ANOMALY_TEXT, BOOT_SCRIPT, FAILING_PROCESS, nextPercent } from "./boot-script";

const loads = BOOT_SCRIPT.filter((s) => s.kind === "load");

describe("boot script", () => {
  it("loads files in the required order", () => {
    expect(loads.map((s) => s.kind === "load" && s.name)).toEqual([
      "terrain", "characters", "skills", "inventory", "quests", "world_rank", "revive.sistem",
    ]);
  });
  it("revive.sistem always fails and is the last process", () => {
    const last = loads.at(-1);
    expect(last).toEqual({ kind: "load", name: FAILING_PROCESS, result: "FAIL" });
    expect(loads.slice(0, -1).every((s) => s.kind === "load" && s.result === "OK")).toBe(true);
  });
  it("percent never exceeds 100", () => {
    expect(nextPercent(98, () => 0.99)).toBe(100);
  });
  it("flashes the subliminal anomaly with the exact leet wording", () => {
    expect(ANOMALY_TEXT).toBe("D0 YOU W4NN4 PL4Y?");
    expect(ANOMALY_FLASH_MS).toBeGreaterThan(0);
    expect(ANOMALY_FLASH_MS).toBeLessThan(200);
  });
});

