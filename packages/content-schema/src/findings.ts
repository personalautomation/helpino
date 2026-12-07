import type { DataPath, YamlFile } from "./source-file.ts";

export type Level = "error" | "warning";

export interface Finding {
  level: Level;
  /** Path relative to the repository root. */
  file?: string;
  line?: number;
  message: string;
}

/** Collects findings; `at(file, path)` turns a data path into `file:line`. */
export class Findings {
  readonly list: Finding[] = [];

  error(message: string, where?: Where): void {
    this.list.push({ level: "error", message, ...where });
  }

  warning(message: string, where?: Where): void {
    this.list.push({ level: "warning", message, ...where });
  }

  get errors(): Finding[] {
    return this.list.filter((finding) => finding.level === "error");
  }

  get warnings(): Finding[] {
    return this.list.filter((finding) => finding.level === "warning");
  }
}

export interface Where {
  file?: string;
  line?: number;
}

export function at(file: YamlFile, path: DataPath = [], options?: { key?: boolean }): Where {
  return { file: file.path, line: file.lineOf(path, options) };
}

export function formatFinding(finding: Finding): string {
  const where = finding.file
    ? `${finding.file}${finding.line === undefined ? "" : `:${finding.line}`}: `
    : "";
  return `${where}${finding.message}`;
}
