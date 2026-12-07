import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv/dist/2020.js";
import { at, type Findings } from "./findings.ts";
import { formatPath, type DataPath, type YamlFile } from "./source-file.ts";

export const SCHEMA_DIR = join(import.meta.dirname, "..", "schemas");

export const SCHEMA_KINDS = [
  "country",
  "task",
  "instruction",
  "strings",
  "glossary-terms",
  "event",
  "rule",
] as const;

export type SchemaKind = (typeof SCHEMA_KINDS)[number];

let validators: Map<SchemaKind, ValidateFunction> | undefined;

function getValidators(): Map<SchemaKind, ValidateFunction> {
  if (validators) return validators;
  const ajv = new Ajv2020({
    allErrors: true,
    // Keeps the offending value on each error, for "(got …)".
    verbose: true,
    strict: true,
    // `not: { required: [a, b] }` names properties declared next to it, not inside it.
    strictRequired: false,
    allowUnionTypes: true,
  });
  for (const file of readdirSync(SCHEMA_DIR).filter((name) => name.endsWith(".json"))) {
    ajv.addSchema(JSON.parse(readFileSync(join(SCHEMA_DIR, file), "utf8")));
  }
  validators = new Map(
    SCHEMA_KINDS.map((kind) => {
      const validate = ajv.getSchema(`https://helpino.invalid/schemas/${kind}.json`);
      if (!validate) throw new Error(`Schema ${kind}.json is missing from ${SCHEMA_DIR}`);
      return [kind, validate];
    }),
  );
  return validators;
}

/** Validates a parsed file against its schema; reports `file:line: what is wrong`. Returns true if valid. */
export function validateFile(file: YamlFile, kind: SchemaKind, findings: Findings): boolean {
  for (const error of file.parseErrors) {
    findings.error(`YAML: ${error.message}`, { file: file.path, line: error.line });
  }
  if (file.parseErrors.length > 0) return false;

  const validate = getValidators().get(kind);
  if (!validate) throw new Error(`No schema for ${kind}`);
  if (validate(file.data)) return true;

  for (const error of relevantErrors(validate.errors ?? [])) {
    const { path, message, key } = describe(error);
    findings.error(message, at(file, path, { key }));
  }
  return false;
}

/**
 * Ajv reports every branch of `anyOf`/`if` it tried. Keep the concrete errors
 * and drop the combinator summaries unless nothing else explains the failure.
 */
function relevantErrors(errors: ErrorObject[]): ErrorObject[] {
  const summaries = new Set(["anyOf", "oneOf", "if", "not"]);
  const concrete = errors.filter((error) => !summaries.has(error.keyword));
  const unique = new Map<string, ErrorObject>();
  for (const error of concrete.length > 0 ? concrete : errors) {
    unique.set(`${error.instancePath} ${error.keyword} ${JSON.stringify(error.params)}`, error);
  }
  return [...unique.values()];
}

function describe(error: ErrorObject): { path: DataPath; message: string; key: boolean } {
  const path: (string | number)[] = error.instancePath
    .split("/")
    .slice(1)
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"))
    .map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment));
  const where = path.length > 0 ? formatPath(path) : "the file";
  const params = error.params as Record<string, unknown>;
  const got = ` (got ${JSON.stringify(error.data)})`;

  switch (error.keyword) {
    case "additionalProperties": {
      const name = String(params["additionalProperty"]);
      return { path: [...path, name], message: `${where}: unknown property "${name}"`, key: true };
    }
    case "required":
      return {
        path,
        message: `${where}: missing required property "${String(params["missingProperty"])}"`,
        key: false,
      };
    case "enum": {
      const allowed = (params["allowedValues"] as unknown[]).map(String).join(", ");
      return { path, message: `${where}: must be one of ${allowed}${got}`, key: false };
    }
    case "const":
      return {
        path,
        message: `${where}: must be ${JSON.stringify(params["allowedValue"])}${got}`,
        key: false,
      };
    case "propertyNames":
      return {
        path: [...path, String(params["propertyName"])],
        message: `${where}: invalid key "${String(params["propertyName"])}"`,
        key: true,
      };
    case "pattern":
      return {
        path,
        message: `${where}: ${JSON.stringify(error.data)} does not match the expected format ${String(params["pattern"])}`,
        key: false,
      };
    case "not": {
      const together = (error.schema as { required?: string[] } | undefined)?.required;
      return {
        path,
        message: `${where}: ${together ? together.join(" and ") : "these properties"} cannot be used together`,
        key: false,
      };
    }
    default:
      return { path, message: `${where}: ${error.message ?? "is invalid"}${got}`, key: false };
  }
}
