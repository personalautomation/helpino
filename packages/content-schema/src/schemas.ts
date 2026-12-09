import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv/dist/2020.js";
import { at, type Findings } from "./findings.ts";
import { formatPath, type DataPath, type YamlFile } from "./source-file.ts";
import country from "../schemas/country.json" with { type: "json" };
import defs from "../schemas/defs.json" with { type: "json" };
import event from "../schemas/event.json" with { type: "json" };
import glossaryTerms from "../schemas/glossary-terms.json" with { type: "json" };
import instruction from "../schemas/instruction.json" with { type: "json" };
import rule from "../schemas/rule.json" with { type: "json" };
import ruleTest from "../schemas/rule-test.json" with { type: "json" };
import strings from "../schemas/strings.json" with { type: "json" };
import task from "../schemas/task.json" with { type: "json" };

// Imported, not read from disk: the web app bundles the pipeline to run it at
// build time, and a bundled module has no folder of its own to read schemas from.
const SCHEMAS = [country, defs, event, glossaryTerms, instruction, rule, ruleTest, strings, task];

export const SCHEMA_KINDS = [
  "country",
  "task",
  "instruction",
  "strings",
  "glossary-terms",
  "event",
  "rule",
  "rule-test",
] as const;

export type SchemaKind = (typeof SCHEMA_KINDS)[number];

let validators: Record<SchemaKind, ValidateFunction> | undefined;

function getValidators(): Record<SchemaKind, ValidateFunction> {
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
  for (const schema of SCHEMAS) ajv.addSchema(schema);
  validators = Object.fromEntries(
    SCHEMA_KINDS.map((kind) => {
      const validate = ajv.getSchema(`https://helpino.invalid/schemas/${kind}.json`);
      if (!validate) throw new Error(`Schema ${kind}.json is missing from SCHEMAS`);
      return [kind, validate];
    }),
  ) as Record<SchemaKind, ValidateFunction>;
  return validators;
}

/** Validates a parsed file against its schema; reports `file:line: what is wrong`. Returns true if valid. */
export function validateFile(file: YamlFile, kind: SchemaKind, findings: Findings): boolean {
  for (const error of file.parseErrors) {
    findings.error(`YAML: ${error.message}`, { file: file.path, line: error.line });
  }
  if (file.parseErrors.length > 0) return false;

  const validate = getValidators()[kind];
  if (validate(file.data)) return true;

  for (const error of relevantErrors(validate.errors ?? [])) {
    const { path, message, key = false } = describe(error);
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

function describe(error: ErrorObject): { path: DataPath; message: string; key?: boolean } {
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
      };
    case "enum": {
      const allowed = (params["allowedValues"] as unknown[]).map(String).join(", ");
      return { path, message: `${where}: must be one of ${allowed}${got}` };
    }
    case "const":
      return {
        path,
        message: `${where}: must be ${JSON.stringify(params["allowedValue"])}${got}`,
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
      };
    case "not": {
      const together = (error.schema as { required?: string[] } | undefined)?.required;
      return {
        path,
        message: `${where}: ${together ? together.join(" and ") : "these properties"} cannot be used together`,
      };
    }
    default:
      return { path, message: `${where}: ${error.message ?? "is invalid"}${got}` };
  }
}
