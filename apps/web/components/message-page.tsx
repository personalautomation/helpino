import { ButtonLink } from "@helpino/ui";

/** A short page's content: a title, a sentence and the way home (offline, not found). */
export function MessageMain({
  title,
  body,
  back,
  home,
}: {
  title: string;
  body: string;
  back: string;
  home: string;
}) {
  return (
    <main id="content" className="message" tabIndex={-1}>
      <h1>{title}</h1>
      <p>{body}</p>
      <p>
        <ButtonLink href={home}>{back}</ButtonLink>
      </p>
    </main>
  );
}
