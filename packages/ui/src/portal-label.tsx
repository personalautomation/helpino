import styles from "./ui.module.css";

/**
 * A label as the portal shows it, in Portuguese, next to its translation:
 * the reader finds the words on screen and knows what they mean.
 */
export function PortalLabel({ pt, translation }: { pt: string; translation?: string | undefined }) {
  return (
    <span className={styles["label"]}>
      <span className={styles["labelPt"]} lang="pt-PT">
        {pt}
      </span>
      {translation && translation !== pt && (
        <span className={styles["labelTranslation"]}> ({translation})</span>
      )}
    </span>
  );
}
