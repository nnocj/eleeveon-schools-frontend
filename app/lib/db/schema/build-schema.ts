import { IS_INDEPENDENT_DATABASE } from "../db-version";
import { FINANCE_ASSESSMENT_STORES } from "../modules/finance-assessment.tables";
/**
 * app/lib/db/schema/build-schema.ts
 * --------------------------------------------------------------------------
 * Versioned schema composition and validation for Eleeveon Schools.
 *
 * Version history:
 * - Version 1: historical baseline
 * - Version 2: current operational/pre-Platform-V2 database
 * - Version 3: Platform V2 schema plus assessment hierarchy migration
 *
 * Never modify already released version 1 or version 2 store definitions.
 */

import type {
  Transaction,
} from "dexie";

import {
  LOCAL_SYSTEM_STORES,
} from "../db-migrations";

import {
  validateStoreMap,
} from "../core/indexes";

import {
  DOMAIN_STORES,
  findDuplicateModuleStores,
} from "../modules";

import {
  migrateAssessmentHierarchy,
} from "../migrations/assessment-hierarchy";

import {
  SCHEMA_V1_STORES,
  SCHEMA_V1_VERSION,
} from "./schema-v1";

import {
  SCHEMA_V2_STORES,
  SCHEMA_V2_VERSION,
} from "./schema-v2";

// ======================================================
// VERSION 3 — PLATFORM V2 + ASSESSMENT HIERARCHY
// ======================================================

export const SCHEMA_V3_VERSION = 3 as const;

/**
 * Current Platform V2 schema.
 *
 * DOMAIN_STORES:
 * - school-domain tables;
 * - platform/backend cache tables;
 * - assessment hierarchy indexes and fields.
 *
 * LOCAL_SYSTEM_STORES:
 * - migration journal;
 * - database recovery backups;
 * - sync quarantine;
 * - local health and protection stores.
 */
export const SCHEMA_V3_STORES: Readonly<
  Record<string, string>
> = Object.freeze({
  ...DOMAIN_STORES,
  ...LOCAL_SYSTEM_STORES,
});

// ======================================================
// VERSION REGISTRY
// ======================================================

export interface VersionedDexieSchema {
  version: number;
  stores: Readonly<Record<string, string>>;
  label: string;
}

export const SCHEMA_V4_VERSION = 4 as const;
export const SCHEMA_V4_STORES = Object.freeze({ ...SCHEMA_V3_STORES, independentJournalQueue: "id,accountId,createdAt" });

export const SCHEMA_V5_VERSION = 5 as const;
export const SCHEMA_V5_STORES = Object.freeze({ ...SCHEMA_V4_STORES, independentAppliedJournals: "id,accountId,createdAt" });

export const INDEPENDENT_SCHEMA_VERSION = 1 as const;
export const INDEPENDENT_SCHEMA_STORES = SCHEMA_V5_STORES;

// Cloud v4 is additive. The earlier SCHEMA_V4_STORES / SCHEMA_V5_STORES
// above are intermediate Independent maps, not Cloud migrations.
export const CLOUD_FINANCE_ASSESSMENT_VERSION = 4 as const;
export const CLOUD_FINANCE_ASSESSMENT_STORES = Object.freeze({
  ...SCHEMA_V3_STORES,
  ...FINANCE_ASSESSMENT_STORES,
});
// Rehearsal only: never register this version in Independent until the
// authenticated restore, journal and cross-package paths support it.
export const INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_VERSION = 2 as const;
export const INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_STORES = Object.freeze({
  ...INDEPENDENT_SCHEMA_STORES,
  ...FINANCE_ASSESSMENT_STORES,
});

export const CLOUD_VERSIONED_SCHEMAS = [
  {
    version: SCHEMA_V1_VERSION,
    stores: SCHEMA_V1_STORES,
    label: "Historical baseline",
  },
  {
    version: SCHEMA_V2_VERSION,
    stores: SCHEMA_V2_STORES,
    label: "Current operational schema",
  },
  {
    version: SCHEMA_V3_VERSION,
    stores: SCHEMA_V3_STORES,
    label:
      "Platform V2 and assessment hierarchy foundation",
  },
  {
    version: CLOUD_FINANCE_ASSESSMENT_VERSION,
    stores: CLOUD_FINANCE_ASSESSMENT_STORES,
    label: "Finance and assessment staging stores",
  },
] as const satisfies readonly VersionedDexieSchema[];

export const INDEPENDENT_VERSIONED_SCHEMAS = [{ version: INDEPENDENT_SCHEMA_VERSION, stores: INDEPENDENT_SCHEMA_STORES, label: "Independent baseline" }] as const;
export const VERSIONED_SCHEMAS: readonly VersionedDexieSchema[] = IS_INDEPENDENT_DATABASE ? INDEPENDENT_VERSIONED_SCHEMAS : CLOUD_VERSIONED_SCHEMAS;

export type RegisteredSchemaVersion =
  (typeof VERSIONED_SCHEMAS)[number]["version"];

// ======================================================
// BUILD HELPERS
// ======================================================

export function schemaForVersion(
  version: number,
): Readonly<Record<string, string>> {
  const schema = VERSIONED_SCHEMAS.find(
    (entry) => entry.version === version,
  );

  if (!schema) {
    throw new Error(
      `Unsupported Eleeveon database schema version ${version}.`,
    );
  }

  return schema.stores;
}

export function latestSchema():
  Readonly<Record<string, string>> {
  return IS_INDEPENDENT_DATABASE ? INDEPENDENT_SCHEMA_STORES : CLOUD_FINANCE_ASSESSMENT_STORES;
}

export function latestSchemaVersion(): number {
  return IS_INDEPENDENT_DATABASE ? INDEPENDENT_SCHEMA_VERSION : CLOUD_FINANCE_ASSESSMENT_VERSION;
}

// ======================================================
// VALIDATION
// ======================================================

export interface SchemaValidationResult {
  ok: boolean;
  version: number;
  tableCount: number;
  issues: string[];
}

/**
 * Validates one Dexie store map without opening IndexedDB.
 */
export function validateSchema(
  version: number,
  stores: Readonly<Record<string, string>>,
): SchemaValidationResult {
  const issues = validateStoreMap({
    ...stores,
  });

  return {
    ok: issues.length === 0,
    version,
    tableCount: Object.keys(
      stores,
    ).length,
    issues,
  };
}

/**
 * Validates every historical/current version and checks that
 * current module stores have exactly one owning module.
 */
export function validateAllSchemas():
  SchemaValidationResult[] {
  const duplicateModuleStores =
    findDuplicateModuleStores();

  const results = VERSIONED_SCHEMAS.map(
    ({ version, stores }) =>
      validateSchema(
        version,
        stores,
      ),
  );

  if (duplicateModuleStores.length) {
    const current = results.find(
      (result) =>
        result.version ===
        SCHEMA_V3_VERSION,
    );

    current?.issues.push(
      ...duplicateModuleStores.map(
        (tableName) =>
          `Table ${tableName} is declared by more than one database module.`,
      ),
    );

    if (current) {
      current.ok = false;
    }
  }

  return results;
}

/**
 * Throws during development when the latest/current schema is malformed.
 */
export function assertValidLatestSchema(): void {
  const result = validateSchema(
    latestSchemaVersion(),
    latestSchema(),
  );

  const duplicateModuleStores =
    findDuplicateModuleStores();

  if (duplicateModuleStores.length) {
    result.issues.push(
      ...duplicateModuleStores.map(
        (tableName) =>
          `Duplicate module store: ${tableName}.`,
      ),
    );

    result.ok = false;
  }

  if (!result.ok) {
    throw new Error(
      [
        "Invalid Eleeveon Platform V2 Dexie schema:",
        ...result.issues.map(
          (issue) => `- ${issue}`,
        ),
      ].join("\n"),
    );
  }
}

// ======================================================
// DEXIE REGISTRATION
// ======================================================

export interface DexieVersionRegistrar {
  stores(
    schema: Record<string, string>,
  ): {
    upgrade(
      callback: (
        transaction: Transaction,
      ) => void | Promise<void>,
    ): unknown;
  };
}

/**
 * Minimal structural contract required by registerSchemas().
 *
 * Keeping this contract here prevents build-schema.ts from importing
 * EleeveonDatabase or the database singleton.
 */
export interface DexieSchemaRegistrar {
  version(
    versionNumber: number,
  ): DexieVersionRegistrar;
}

/**
 * Registers every historical schema in ascending order.
 *
 * The hierarchy migration belongs only to version 3. Existing version-2
 * databases will therefore run it exactly once when upgrading to version 3.
 */
export function registerSchemas(
  database: DexieSchemaRegistrar,
): void {
  if (IS_INDEPENDENT_DATABASE) {
    database.version(INDEPENDENT_SCHEMA_VERSION).stores({ ...INDEPENDENT_SCHEMA_STORES });
    return;
  }
  database
    .version(SCHEMA_V1_VERSION)
    .stores({
      ...SCHEMA_V1_STORES,
    });

  database
    .version(SCHEMA_V2_VERSION)
    .stores({
      ...SCHEMA_V2_STORES,
    });

  database
    .version(SCHEMA_V3_VERSION)
    .stores({
      ...SCHEMA_V3_STORES,
    })
    .upgrade(
      migrateAssessmentHierarchy,
    );

  // Do not rewrite legacy term scores or invoice data during startup.
  database.version(CLOUD_FINANCE_ASSESSMENT_VERSION).stores({
    ...CLOUD_FINANCE_ASSESSMENT_STORES,
  });

}