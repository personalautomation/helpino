import type { AnchorHTMLAttributes, ReactNode } from "react";
import styles from "./ui.module.css";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className"> & {
  variant?: "primary" | "secondary";
  children: ReactNode;
};

/** A plain link that looks like a button: it navigates, so it stays an `<a>`. */
export function ButtonLink({ variant = "primary", children, ...rest }: Props) {
  return (
    <a className={`${styles["button"]} ${styles[variant]}`} {...rest}>
      {children}
    </a>
  );
}
