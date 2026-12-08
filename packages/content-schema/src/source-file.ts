import { readFileSync } from "node:fs";
import { isMap, isPair, isScalar, isSeq, LineCounter, parseDocument } from "yaml";
import type { Document, Node } from "yaml";

/** A path into parsed YAML data: object keys and array indexes. */
export type DataPath = readonly (string | number)[];

/**
 * A parsed YAML file that remembers where every value came from, so findings
 * can name `file:line`.
 */
export interface YamlFile<T = unknown> {
  /** Path relative to the repository root, with forward slashes. */
  path: string;
  text: string;
  data: T;
  /** Parse errors (duplicate keys, bad indentation…), already with line numbers. */
  parseErrors: { line: number; message: string }[];
  /** Line (1-based) of the value at `path`, or of its nearest ancestor that exists. */
  lineOf(path: DataPath, options?: { key?: boolean }): number;
}

export function readYaml<T = unknown>(absolutePath: string, relativePath: string): YamlFile<T> {
  const text = readFileSync(absolutePath, "utf8");
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: false });
  const lineAt = (offset: number) => lineCounter.linePos(offset).line;
  return {
    path: relativePath,
    text,
    data: doc.toJS() as T,
    parseErrors: doc.errors.map((error) => ({
      line: lineAt(error.pos[0]),
      message: error.message.split("\n")[0] ?? error.message,
    })),
    lineOf(path, options) {
      const offset = offsetOf(doc, path, options?.key ?? false);
      return offset === undefined ? 1 : lineAt(offset);
    },
  };
}

/** Start offset of the node at `path` (or of its key), falling back to the nearest ancestor. */
function offsetOf(doc: Document, path: DataPath, wantKey: boolean): number | undefined {
  let node: unknown = doc.contents;
  let offset = rangeStart(node);
  for (const [index, segment] of path.entries()) {
    const last = index === path.length - 1;
    if (isMap(node)) {
      const pair = node.items.find(
        (item) => isPair(item) && isScalar(item.key) && String(item.key.value) === String(segment),
      );
      if (!pair) return offset;
      if (last && wantKey) return rangeStart(pair.key) ?? offset;
      node = pair.value;
      // A key with no value (`title:`) has no value node: point at the key.
      offset = rangeStart(node) ?? rangeStart(pair.key) ?? offset;
    } else if (isSeq(node) && typeof segment === "number") {
      node = node.items[segment];
      if (node === undefined) return offset;
      offset = rangeStart(node) ?? offset;
    } else {
      return offset;
    }
  }
  return offset;
}

function rangeStart(node: unknown): number | undefined {
  return (node as Node | null | undefined)?.range?.[0];
}

/** `steps[3].kind` — a readable form of a data path. */
export function formatPath(path: DataPath): string {
  return path
    .map((segment, index) =>
      typeof segment === "number" ? `[${segment}]` : index === 0 ? segment : `.${segment}`,
    )
    .join("");
}
