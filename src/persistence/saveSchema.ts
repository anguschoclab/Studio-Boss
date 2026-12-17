import { z } from "zod";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Deep-scan for prototype-pollution keys. Phase 8 hardened semantics:
 * REJECT, never strip — silently dropping a malicious key accepts an altered
 * shape the writer did not intend, and backend parity requires identical
 * rejection. (`JSON.parse` itself is safe: it creates "__proto__" as an own
 * property rather than mutating the prototype chain.)
 */
function findForbiddenKey(value: unknown, path: string, depth = 0): string | null {
  if (depth > 40) return null;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findForbiddenKey(value[i], `${path}[${i}]`, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) {
        return `${path ? `${path}.` : ""}${key} is a forbidden prototype-pollution key`;
      }
      const found = findForbiddenKey(
        (value as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
        depth + 1
      );
      if (found) return found;
    }
  }
  return null;
}

export function safeJsonParse(jsonString: string): unknown {
  return JSON.parse(jsonString);
}

const STATE_SCHEMA = z
  .object({
    week: z.number().int().positive(),
    gameSeed: z.number(),
    tickCount: z.number(),
    rngState: z.number(),
    finance: z
      .object({
        cash: z.number(),
        ledger: z.array(z.unknown()),
        weeklyHistory: z.array(z.unknown()),
        marketState: z.object({ baseRate: z.number() }).passthrough().optional(),
      })
      .passthrough(),
    studio: z
      .object({
        id: z.string(),
        name: z.string(),
        archetype: z.enum(["major", "mid-tier", "indie"]),
        prestige: z.number(),
      })
      .passthrough(),
    entities: z
      .object({
        projects: z.record(z.string(), z.unknown()),
        releasedProjectIds: z.array(z.string()),
        talents: z.record(z.string(), z.unknown()),
        contracts: z.record(z.string(), z.unknown()),
        rivals: z.record(z.string(), z.unknown()),
        shingles: z.record(z.string(), z.unknown()).optional(),
        contractsByProjectId: z.record(z.string(), z.array(z.string())),
        contractsByTalentId: z.record(z.string(), z.array(z.string())),
      })
      .passthrough(),
    market: z
      .object({
        buyers: z.array(z.unknown()),
        opportunities: z.array(z.unknown()),
        trends: z.array(z.unknown()).optional(),
      })
      .passthrough(),
    industry: z
      .object({
        families: z.array(z.unknown()),
        agencies: z.array(z.unknown()),
        agents: z.array(z.unknown()),
        awards: z.array(z.unknown()).optional(),
        rumors: z.array(z.unknown()).optional(),
        scandals: z.array(z.unknown()).optional(),
        festivalSubmissions: z.array(z.unknown()).optional(),
        distressedOffers: z.array(z.unknown()).optional(),
        activeMergers: z.array(z.unknown()).optional(),
      })
      .passthrough(),
    culture: z
      .object({
        genrePopularity: z.record(z.string(), z.number()),
      })
      .passthrough(),
    history: z.array(z.unknown()),
    eventHistory: z.array(z.unknown()),
    simMemory: z.object({}).passthrough(),
    relationships: z
      .object({
        relationships: z.record(z.string(), z.unknown()),
        cliques: z.object({}).passthrough(),
        productionEnhancements: z.object({}).passthrough(),
        marketingPromotions: z.object({}).passthrough(),
        discovery: z.object({}).passthrough(),
      })
      .passthrough(),
    deals: z
      .object({
        activeDeals: z.array(z.unknown()),
        expiredDeals: z.array(z.unknown()),
      })
      .passthrough(),
    talentAgentRelationships: z.record(z.string(), z.unknown()),
    tvRecommendations: z.object({}).passthrough(),
    pendingDecisions: z.array(z.unknown()),
  })
  .passthrough();

/**
 * The persistence envelope owns format versioning and timestamps; runtime
 * state carries neither. Backward compatibility with other versions is
 * intentionally unsupported — wrong-version saves are rejected, not migrated.
 */
export const ENVELOPE_VERSION = 4;
export const SAVE_FORMAT = "studio-boss-save" as const;

export const SAVE_SCHEMA = z
  .object({
    format: z.literal(SAVE_FORMAT),
    saveVersion: z.number().int().positive(),
    savedAt: z.number(),
    state: STATE_SCHEMA,
  })
  .passthrough();

/** Keys banned inside runtime state: legacy mirrors and leaked persistence metadata. */
const FORBIDDEN_STATE_KEYS = ["saveVersion", "savedAt", "game"] as const;

/**
 * Deep-scan for non-finite numbers (NaN/Infinity survive JSON as 1e999-style
 * exponent overflow). Validation happens once per load, so the walk is cheap
 * insurance against corrupted or hand-edited saves.
 */
function findNonFiniteNumber(value: unknown, path: string, depth = 0): string | null {
  if (depth > 40) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? null : `${path} is not finite`;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findNonFiniteNumber(value[i], `${path}[${i}]`, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const key in value as Record<string, unknown>) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
      const found = findNonFiniteNumber(
        (value as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
        depth + 1
      );
      if (found) return found;
    }
  }
  return null;
}

export type ValidationResult = { success: true; data: unknown } | { success: false; error: string };

/**
 * Referential-integrity checks beyond structural validation: record keys must
 * match entity ids, required fields must exist, and cross-references must not
 * dangle. Returns the first violation found, or null.
 */
const PROJECT_TYPES = new Set(["FILM", "SERIES"]);
const PROJECT_STATES = new Set([
  "development",
  "needs_greenlight",
  "pitching",
  "shopping",
  "turnaround",
  "production",
  "post_production",
  "marketing",
  "released",
  "post_release",
  "completed",
  "archived",
]);
const TALENT_TIERS = new Set(["A_LIST", "B_LIST", "C_LIST", "RISING_STAR", "NEWCOMER"]);
const ARCHETYPES = new Set(["major", "mid-tier", "indie"]);

/**
 * Optional-collection shape invariants, grounded in the entity types every
 * collection declares: array items are non-null objects carrying a non-empty
 * string `id`. Cross-references inside these collections are deliberately NOT
 * resolved — several are historical records (awards, expired deals, event
 * logs) that legitimately outlive the entities they reference.
 */
function checkIdBearingCollection(label: string, items: unknown): string | null {
  if (!Array.isArray(items)) return null;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return `${label}[${i}] is not an object`;
    }
    const id = (item as { id?: unknown }).id;
    if (typeof id !== "string" || id.length === 0) {
      return `${label}[${i}] is missing an id`;
    }
  }
  return null;
}

/** Object-array items whose identity is a scalar field other than `id` (trends, snapshots, ledger rows). */
function checkObjectArray(
  label: string,
  items: unknown,
  requiredNumericField?: string
): string | null {
  if (!Array.isArray(items)) return null;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return `${label}[${i}] is not an object`;
    }
    if (requiredNumericField) {
      const value = (item as Record<string, unknown>)[requiredNumericField];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return `${label}[${i}] has invalid ${requiredNumericField}`;
      }
    }
  }
  return null;
}

function checkReferentialIntegrity(data: unknown): string | null {
  const state = data as {
    entities?: {
      projects?: Record<string, unknown>;
      releasedProjectIds?: string[];
      talents?: Record<string, unknown>;
      contracts?: Record<string, unknown>;
      rivals?: Record<string, unknown>;
      shingles?: Record<string, unknown>;
      contractsByProjectId?: Record<string, string[]>;
      contractsByTalentId?: Record<string, string[]>;
    };
    studio?: { internal?: { projects?: Record<string, unknown> } };
    finance?: { ledger?: unknown[]; weeklyHistory?: unknown[] };
    market?: { buyers?: unknown[]; opportunities?: unknown[]; trends?: unknown[] };
    industry?: {
      families?: unknown[];
      agencies?: unknown[];
      agents?: unknown[];
      awards?: unknown[];
      rumors?: unknown[];
      scandals?: unknown[];
      festivalSubmissions?: unknown[];
      distressedOffers?: unknown[];
      activeMergers?: unknown[];
    };
    history?: unknown[];
    eventHistory?: unknown[];
    deals?: { activeDeals?: unknown[]; expiredDeals?: unknown[] };
    talentAgentRelationships?: Record<string, unknown>;
    pendingDecisions?: unknown[];
  };
  const entities = state.entities;
  if (!entities) return null;

  const projects = entities.projects ?? {};
  const talents = entities.talents ?? {};
  const contracts = entities.contracts ?? {};
  const rivals = entities.rivals ?? {};

  // Every entity record must be an object whose id matches its map key.
  for (const [label, record] of [
    ["project", projects],
    ["talent", talents],
    ["contract", contracts],
    ["rival", rivals],
  ] as const) {
    for (const key in record) {
      if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
      const entity = record[key];
      if (!entity || typeof entity !== "object") {
        return `entities.${label}s['${key}'] is not an object`;
      }
      const id = (entity as { id?: unknown }).id;
      if (typeof id !== "string" || id.length === 0) {
        return `entities.${label}s['${key}'] is missing an id`;
      }
      if (id !== key) {
        return `entities.${label}s key '${key}' does not match entity.id '${id}'`;
      }
    }
  }

  // Projects must carry load-bearing identity and lifecycle fields.
  for (const key in projects) {
    if (!Object.prototype.hasOwnProperty.call(projects, key)) continue;
    const p = projects[key] as { title?: unknown; type?: unknown; state?: unknown };
    if (typeof p.title !== "string" || p.title.length === 0) {
      return `project '${key}' is missing required field 'title'`;
    }
    if (typeof p.type !== "string" || !PROJECT_TYPES.has(p.type)) {
      return `project '${key}' has invalid type '${String(p.type)}'`;
    }
    if (typeof p.state !== "string" || !PROJECT_STATES.has(p.state)) {
      return `project '${key}' has invalid state '${String(p.state)}'`;
    }
  }

  // Talents must carry identity and tier.
  for (const key in talents) {
    if (!Object.prototype.hasOwnProperty.call(talents, key)) continue;
    const t = talents[key] as { name?: unknown; tier?: unknown };
    if (typeof t.name !== "string" || t.name.length === 0) {
      return `talent '${key}' is missing required field 'name'`;
    }
    if (typeof t.tier !== "string" || !TALENT_TIERS.has(t.tier)) {
      return `talent '${key}' has invalid tier '${String(t.tier)}'`;
    }
  }

  // Rivals must carry identity, archetype, and treasury.
  for (const key in rivals) {
    if (!Object.prototype.hasOwnProperty.call(rivals, key)) continue;
    const r = rivals[key] as { name?: unknown; archetype?: unknown; cash?: unknown };
    if (typeof r.name !== "string" || r.name.length === 0) {
      return `rival '${key}' is missing required field 'name'`;
    }
    if (typeof r.archetype !== "string" || !ARCHETYPES.has(r.archetype)) {
      return `rival '${key}' has invalid archetype '${String(r.archetype)}'`;
    }
    if (typeof r.cash !== "number" || !Number.isFinite(r.cash)) {
      return `rival '${key}' has invalid cash`;
    }
  }

  // Contracts must carry their references, fee, and resolve those references.
  for (const key in contracts) {
    if (!Object.prototype.hasOwnProperty.call(contracts, key)) continue;
    const { id, projectId, talentId, fee } = contracts[key] as {
      id?: string;
      projectId?: unknown;
      talentId?: unknown;
      fee?: unknown;
    };
    const label = id ?? key;
    if (typeof projectId !== "string" || projectId.length === 0) {
      return `contract '${label}' is missing required field 'projectId'`;
    }
    if (typeof talentId !== "string" || talentId.length === 0) {
      return `contract '${label}' is missing required field 'talentId'`;
    }
    if (typeof fee !== "number" || !Number.isFinite(fee)) {
      return `contract '${label}' has invalid fee`;
    }
    if (!(projectId in projects)) {
      return `contract '${label}' references missing project '${projectId}'`;
    }
    if (!(talentId in talents)) {
      return `contract '${label}' references missing talent '${talentId}'`;
    }
  }

  // Index records must not contain ghost ids.
  for (const [indexName, index] of [
    ["contractsByProjectId", entities.contractsByProjectId],
    ["contractsByTalentId", entities.contractsByTalentId],
  ] as const) {
    const idx = index ?? {};
    for (const key in idx) {
      if (!Object.prototype.hasOwnProperty.call(idx, key)) continue;
      for (const id of idx[key]) {
        if (!(id in contracts)) {
          return `entities.${indexName}['${key}'] references missing contract '${id}'`;
        }
      }
    }
  }

  // releasedProjectIds must reference live project records.
  for (const id of entities.releasedProjectIds ?? []) {
    if (!(id in projects)) {
      return `entities.releasedProjectIds references missing project '${id}'`;
    }
  }

  // Shingles are entity records like their siblings: object, id, key match.
  const shingles = entities.shingles ?? {};
  for (const key in shingles) {
    if (!Object.prototype.hasOwnProperty.call(shingles, key)) continue;
    const shingle = shingles[key];
    if (!shingle || typeof shingle !== "object") {
      return `entities.shingles['${key}'] is not an object`;
    }
    const id = (shingle as { id?: unknown }).id;
    if (typeof id !== "string" || id.length === 0) {
      return `entities.shingles['${key}'] is missing an id`;
    }
    if (id !== key) {
      return `entities.shingles key '${key}' does not match entity.id '${id}'`;
    }
  }

  // Optional collections: structural identity invariants (see helper docs —
  // historical collections deliberately keep unresolved cross-references).
  const market = state.market ?? {};
  const industry = state.industry ?? {};
  const deals = state.deals ?? {};
  const finance = state.finance ?? {};
  const idCollections: [string, unknown][] = [
    ["market.buyers", market.buyers],
    ["market.opportunities", market.opportunities],
    ["industry.families", industry.families],
    ["industry.agencies", industry.agencies],
    ["industry.agents", industry.agents],
    ["industry.awards", industry.awards],
    ["industry.rumors", industry.rumors],
    ["industry.scandals", industry.scandals],
    ["industry.festivalSubmissions", industry.festivalSubmissions],
    ["industry.distressedOffers", industry.distressedOffers],
    ["industry.activeMergers", industry.activeMergers],
    ["eventHistory", state.eventHistory],
    ["deals.activeDeals", deals.activeDeals],
    ["deals.expiredDeals", deals.expiredDeals],
    ["pendingDecisions", state.pendingDecisions],
  ];
  for (const [label, items] of idCollections) {
    const violation = checkIdBearingCollection(label, items);
    if (violation) return violation;
  }
  const objectCollections: [string, unknown, string?][] = [
    ["market.trends", market.trends, undefined],
    ["finance.ledger", finance.ledger, "week"],
    ["finance.weeklyHistory", finance.weeklyHistory, "week"],
    ["history", state.history, "week"],
  ];
  for (const [label, items, field] of objectCollections) {
    const violation = checkObjectArray(label, items, field);
    if (violation) return violation;
  }

  // Talent-agent relationships are keyed by opaque relationshipId — no key
  // composition invariant — but values must carry both endpoints.
  const taRels = state.talentAgentRelationships ?? {};
  for (const key in taRels) {
    if (!Object.prototype.hasOwnProperty.call(taRels, key)) continue;
    const rel = taRels[key];
    if (!rel || typeof rel !== "object") {
      return `talentAgentRelationships['${key}'] is not an object`;
    }
    const { talentId, agentId } = rel as { talentId?: unknown; agentId?: unknown };
    if (typeof talentId !== "string" || talentId.length === 0) {
      return `talentAgentRelationships['${key}'] is missing talentId`;
    }
    if (typeof agentId !== "string" || agentId.length === 0) {
      return `talentAgentRelationships['${key}'] is missing agentId`;
    }
  }

  return null;
}

export function validateSaveData(parsed: unknown): ValidationResult {
  // Forbidden-key scan runs on the RAW input, before zod transformation —
  // zod's object reconstruction can absorb "__proto__" own-properties during
  // key copying, which would silently strip the evidence and accept an
  // altered shape. Parity requires rejection of the original payload.
  if (parsed && typeof parsed === "object") {
    const forbiddenInput = findForbiddenKey(parsed, "");
    if (forbiddenInput) {
      return { success: false, error: forbiddenInput };
    }
  }
  const result = SAVE_SCHEMA.safeParse(parsed);
  if (!result.success) {
    return { success: false, error: JSON.stringify(result.error.issues, null, 2) };
  }
  const envelope = result.data as { saveVersion: number; state: Record<string, unknown> };
  if (envelope.saveVersion !== ENVELOPE_VERSION) {
    return {
      success: false,
      error: `Unsupported save version ${envelope.saveVersion}; expected ${ENVELOPE_VERSION}`,
    };
  }
  for (const key of FORBIDDEN_STATE_KEYS) {
    if (key in envelope.state) {
      return {
        success: false,
        error: `runtime state carries forbidden legacy/persistence key '${key}'`,
      };
    }
  }
  const forbidden = findForbiddenKey(envelope.state, "state");
  if (forbidden) {
    return { success: false, error: forbidden };
  }
  const nonFinite = findNonFiniteNumber(envelope.state, "state");
  if (nonFinite) {
    return { success: false, error: nonFinite };
  }
  const integrityError = checkReferentialIntegrity(envelope.state);
  if (integrityError) {
    return { success: false, error: integrityError };
  }
  return { success: true, data: result.data };
}

export function parseAndValidate(jsonString: string): ValidationResult {
  const parsed = safeJsonParse(jsonString);
  return validateSaveData(parsed);
}
