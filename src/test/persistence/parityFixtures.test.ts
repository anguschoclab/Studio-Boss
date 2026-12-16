import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { parseAndValidate } from "@/persistence/saveSchema";

/**
 * Backend parity fixtures (Phase 8 item 2 mandate).
 *
 * Semantic validation happens exactly once in the shared facade regardless of
 * backend, so accept/reject parity is structural. These fixtures pin the
 * canonical outcomes every backend must produce — if the Electron transport
 * path or the OPFS path ever grows its own semantic judgment (the drift the
 * redesign eliminated), this is the contract they must both be measured
 * against. The transport layer may only reject for transport reasons (size,
// unp parseable JSON, pollution keys, bad slots) — a subset of what the
 * schema rejects, never a superset, and never different content.
 */

function validEnvelopeJson(): string {
  const state = initializeGame("Parity Studios", "major", 42);
  return JSON.stringify({
    format: "studio-boss-save",
    saveVersion: 4,
    savedAt: 1713552000000,
    state,
  });
}

const fixtures: { name: string; build: () => string; expectAccept: boolean }[] = [
  { name: "valid envelope", build: validEnvelopeJson, expectAccept: true },
  {
    name: "legacy v3 envelope — rejected, never migrated",
    build: () => validEnvelopeJson().replace('"saveVersion":4', '"saveVersion":3'),
    expectAccept: false,
  },
  {
    name: "missing format marker",
    build: () => {
      const parsed = JSON.parse(validEnvelopeJson());
      delete parsed.format;
      return JSON.stringify(parsed);
    },
    expectAccept: false,
  },
  {
    name: "raw legacy state without envelope — rejected",
    build: () => JSON.stringify(initializeGame("Raw", "major", 42)),
    expectAccept: false,
  },
  {
    name: "truncated mid-write payload",
    build: () => validEnvelopeJson().slice(0, 200),
    expectAccept: false,
  },
  {
    name: "prototype pollution in entities",
    build: () =>
      validEnvelopeJson().replace('"contracts":{}', '"contracts":{"__proto__":{"polluted":true}}'),
    expectAccept: false,
  },
  {
    name: "missing required container (no silent default)",
    build: () => {
      const parsed = JSON.parse(validEnvelopeJson());
      delete parsed.state.industry.families;
      return JSON.stringify(parsed);
    },
    expectAccept: false,
  },
  {
    name: "NaN-smuggling exponent overflow in state",
    build: () => validEnvelopeJson().replace(/"cash":([0-9]+)/, '"cash":1e999'),
    expectAccept: false,
  },
];

describe("backend parity fixtures — canonical accept/reject outcomes", () => {
  for (const fixture of fixtures) {
    it(`${fixture.expectAccept ? "accepts" : "rejects"}: ${fixture.name}`, () => {
      const json = fixture.build();
      let outcome: boolean;
      try {
        outcome = parseAndValidate(json).success;
      } catch {
        outcome = false; // parse throw == rejection
      }
      expect(outcome).toBe(fixture.expectAccept);
    });
  }

  it("every rejection outcome is identical when the same bytes arrive twice", () => {
    // the structural parity proof: validation is a pure function of the payload
    // with no backend-dependent inputs — same bytes in, same verdict out.
    for (const fixture of fixtures) {
      const json = fixture.build();
      const first = (() => {
        try {
          return parseAndValidate(json).success;
        } catch {
          return false;
        }
      })();
      const second = (() => {
        try {
          return parseAndValidate(json).success;
        } catch {
          return false;
        }
      })();
      expect(first).toBe(second);
    }
  });
});
