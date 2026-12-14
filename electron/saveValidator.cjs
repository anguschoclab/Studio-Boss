"use strict";

const { z } = require("zod");

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function reviver(key, value) {
  if (FORBIDDEN_KEYS.has(key)) {
    return undefined;
  }
  return value;
}

function safeJsonParse(jsonString) {
  return JSON.parse(jsonString, reviver);
}

const STATE_SCHEMA = z
  .object({
    week: z.number().int().positive(),
    gameSeed: z.number(),
    tickCount: z.number(),
    rngState: z.number(),
    finance: z.object({ cash: z.number() }).passthrough(),
    studio: z
      .object({
        id: z.string(),
        name: z.string(),
        archetype: z.enum(["major", "mid-tier", "indie"]),
        prestige: z.number(),
      })
      .passthrough(),
    entities: z.record(z.string(), z.unknown()),
    market: z.object({}).passthrough(),
    industry: z.object({}).passthrough(),
    culture: z
      .object({
        genrePopularity: z.record(z.string(), z.number()),
      })
      .passthrough(),
    history: z.array(z.unknown()),
    eventHistory: z.array(z.unknown()),
  })
  .passthrough();

// The persistence envelope owns format versioning and timestamps; runtime
// state carries neither. Must stay in sync with src/persistence/saveSchema.ts.
const ENVELOPE_VERSION = 3;

const SAVE_SCHEMA = z
  .object({
    version: z.number().int().positive(),
    savedAt: z.number(),
    state: STATE_SCHEMA,
  })
  .passthrough();

function validateSaveData(parsed) {
  const result = SAVE_SCHEMA.safeParse(parsed);
  if (!result.success) {
    return { success: false, error: JSON.stringify(result.error.issues, null, 2) };
  }
  if (result.data.version !== ENVELOPE_VERSION) {
    return {
      success: false,
      error: `Unsupported save version ${result.data.version}; expected ${ENVELOPE_VERSION}`,
    };
  }
  for (const key of ["saveVersion", "savedAt", "game"]) {
    if (key in result.data.state) {
      return { success: false, error: `runtime state carries forbidden legacy key '${key}'` };
    }
  }
  return { success: true, data: result.data };
}

function parseAndValidate(jsonString) {
  const parsed = safeJsonParse(jsonString);
  return validateSaveData(parsed);
}

module.exports = { safeJsonParse, validateSaveData, parseAndValidate, SAVE_SCHEMA };
