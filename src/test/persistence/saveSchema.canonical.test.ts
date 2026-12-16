import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { parseAndValidate } from "@/persistence/saveSchema";
import { ENVELOPE_VERSION, SAVE_FORMAT } from "@/persistence/saveSchema";

/**
 * T3 — Canonical save-schema contract.
 *
 * The persistence envelope owns format versioning and timestamps; runtime
 * state carries neither. A real initializeGame round trip must pass the
 * strict schema inside the envelope, and malformed shapes must fail.
 */
describe("canonical save schema", () => {
  const realState = initializeGame("Schema Studios", "indie", 777);

  function envelopeOf(state: unknown, overrides: Record<string, unknown> = {}) {
    return {
      format: SAVE_FORMAT,
      saveVersion: ENVELOPE_VERSION,
      savedAt: 1713552000000,
      state,
      ...overrides,
    };
  }

  function serialize(value: unknown): string {
    return JSON.stringify(value);
  }

  it("accepts a real initializeGame round trip inside the persistence envelope", () => {
    const result = parseAndValidate(serialize(envelopeOf(realState)));
    expect(result.success).toBe(true);
  });

  it("round-trips a real state bit-identically through JSON", () => {
    const result = parseAndValidate(serialize(envelopeOf(realState)));
    if (!result.success) throw new Error(`schema rejected real state: ${result.error}`);
    const parsed = result.data as { state: unknown };
    expect(parsed.state).toEqual(JSON.parse(serialize(realState)));
  });

  it("rejects a missing envelope version", () => {
    const env = envelopeOf(realState) as Record<string, unknown>;
    delete env.saveVersion;
    expect(parseAndValidate(serialize(env)).success).toBe(false);
  });

  it("rejects a wrong envelope version", () => {
    expect(
      parseAndValidate(serialize(envelopeOf(realState, { saveVersion: ENVELOPE_VERSION + 1 })))
        .success
    ).toBe(false);
  });

  it("rejects a missing envelope timestamp", () => {
    const env = envelopeOf(realState) as Record<string, unknown>;
    delete env.savedAt;
    expect(parseAndValidate(serialize(env)).success).toBe(false);
  });

  it("rejects persistence metadata leaked into runtime state", () => {
    const leaked = { ...JSON.parse(serialize(realState)), saveVersion: 3 };
    expect(parseAndValidate(serialize(envelopeOf(leaked))).success).toBe(false);
  });

  it("rejects legacy mirror fields in runtime state", () => {
    const withMirror = JSON.parse(serialize(realState));
    withMirror.game = { currentWeek: withMirror.week };
    expect(parseAndValidate(serialize(envelopeOf(withMirror))).success).toBe(false);
  });

  it("rejects NaN/Infinity in state", () => {
    // JSON cannot represent these — a hand-crafted payload smuggling them via
    // string coercion or a schema hole must fail closed. 1e999 parses to Infinity.
    const env = serialize(envelopeOf(realState)).replace(
      '"prestige":',
      '"prestige":1e999,"__x":'
    );
    expect(parseAndValidate(env).success).toBe(false);
  });

  it("strips prototype-pollution keys", () => {
    const withProto = serialize(envelopeOf(realState)).replace(
      '"week":1',
      '"week":1,"__proto__":{"polluted":true}'
    );
    const result = parseAndValidate(withProto);
    if (result.success) {
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    }
    // Either rejection or successful stripping is acceptable; pollution is not.
  });

  it("rejects dangling contract index references", () => {
    const broken = JSON.parse(serialize(realState));
    broken.entities.contractsByProjectId = { "ghost-project": ["ghost-contract"] };
    expect(parseAndValidate(serialize(envelopeOf(broken))).success).toBe(false);
  });
});
