import type { ReactNode } from "react";
import styles from "./ui.module.css";

/** A notice the reader must not miss: `draft` for unchecked content, `info` otherwise. */
export function Notice({ tone, children }: { tone: "draft" | "info"; children: ReactNode }) {
  return (
    <p className={`${styles["notice"]} ${styles[tone]}`} role="note">
      <span>{children}</span>
    </p>
  );
}
