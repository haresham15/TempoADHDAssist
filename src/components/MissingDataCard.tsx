import React from "react";
import styles from "./MissingDataCard.module.css";

type HeadingLevel = 2 | 3 | 4 | 5 | 6;

interface MissingDataCardProps {
  hypotheses: string[];
  /** Heading level for the label, chosen by the parent to fit the page outline. */
  headingLevel?: HeadingLevel;
}

export default function MissingDataCard({ hypotheses, headingLevel = 3 }: MissingDataCardProps) {
  if (!hypotheses || hypotheses.length === 0) return null;
  const Heading = `h${headingLevel}` as "h2" | "h3" | "h4" | "h5" | "h6";
  return (
    <section className={styles.card} aria-label="Missing data">
      <Heading className={styles.label}>
        What is in the text vs. what your brain is filling in
      </Heading>
      <ul className={styles.list}>
        {hypotheses.map((h, i) => (
          <li key={i} className={styles.item}>
            {h}
          </li>
        ))}
      </ul>
    </section>
  );
}
