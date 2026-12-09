import type { ReactNode } from "react";
import styles from "./ui.module.css";

/** A closed section the reader opens when it applies to them. Works without JavaScript. */
export function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className={styles["disclosure"]}>
      <summary>{summary}</summary>
      <div className={styles["disclosureBody"]}>{children}</div>
    </details>
  );
}
