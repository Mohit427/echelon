/**
 * Splits a heading into word spans for the scroll reveal (ScrollFx lights them
 * up one by one as the heading crosses the screen). Lines are separate strings.
 * The text stays whole for screen readers.
 */
export function Words({ lines }: { lines: string[] }) {
  return (
    <span data-reveal aria-label={lines.join(" ")}>
      {lines.map((line, i) => (
        <span key={i} className="block" aria-hidden>
          {line.split(" ").map((w, j) => (
            <span key={j} className="rw inline-block">
              {w}
              {j < line.split(" ").length - 1 ? " " : ""}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
