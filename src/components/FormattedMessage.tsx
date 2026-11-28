import type { ReactNode } from "react";

import "./FormattedMessage.css";

type FormattedMessageProps = {
  content: string;
};

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+?\*\*|__[^_]+?__|~~[^~]+?~~|`[^`]+`|\*[^*\n]+?\*|_[^_\n]+?_|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  const pieces = text.split(tokenPattern).filter((piece) => piece !== "");

  return pieces.map((piece, index) => {
    const key = `${keyPrefix}-${index}`;

    if ((piece.startsWith("**") && piece.endsWith("**")) ||
        (piece.startsWith("__") && piece.endsWith("__"))) {
      return <strong key={key}>{piece.slice(2, -2)}</strong>;
    }

    if (piece.startsWith("~~") && piece.endsWith("~~")) {
      return <del key={key}>{piece.slice(2, -2)}</del>;
    }

    if (piece.startsWith("`") && piece.endsWith("`")) {
      return <code className="formatted-inline-code" key={key}>{piece.slice(1, -1)}</code>;
    }

    if ((piece.startsWith("*") && piece.endsWith("*")) ||
        (piece.startsWith("_") && piece.endsWith("_"))) {
      return <em key={key}>{piece.slice(1, -1)}</em>;
    }

    const linkMatch = piece.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (linkMatch) {
      return (
        <a key={key} href={linkMatch[2]} target="_blank" rel="noreferrer">
          {linkMatch[1]}
        </a>
      );
    }

    return <span key={key}>{piece}</span>;
  });
}

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function isTableDivider(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, "")));
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  return (
    /^\s*```/.test(line) ||
    /^\s{0,3}#{1,6}\s+/.test(line) ||
    /^\s*[-*+]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line) ||
    /^\s*>/.test(line) ||
    /^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line) ||
    (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1]))
  );
}

export default function FormattedMessage({ content }: FormattedMessageProps) {
  const normalizedContent = content
    .replace(/\r\n?/g, "\n")
    // Alguns modelos escrevem o marcador de lista colado no negrito (ex.: -**Texto**).
    .replace(/^(\s*)-+(?=\*\*|[A-Za-zÀ-ÿ])/gm, "$1- ");
  const lines = normalizedContent.split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockNumber = 0;

  while (index < lines.length) {
    const line = lines[index];
    const key = `block-${blockNumber++}`;

    if (!line.trim()) {
      index += 1;
      continue;
    }

    // Blocos de código
    if (/^\s*```/.test(line)) {
      const language = line.trim().slice(3).trim();
      index += 1;
      const codeLines: string[] = [];

      while (index < lines.length && !/^\s*```/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }

      if (index < lines.length) index += 1;

      blocks.push(
        <pre className="formatted-code-block" key={key}>
          <code data-language={language || undefined}>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Títulos
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const HeadingTag = `h${level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      blocks.push(
        <HeadingTag className="formatted-heading" key={key}>
          {renderInline(heading[2].trim(), key)}
        </HeadingTag>
      );
      index += 1;
      continue;
    }

    // Tabelas Markdown
    if (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1])) {
      const headers = splitTableRow(line);
      index += 2;
      const rows: string[][] = [];

      while (index < lines.length && lines[index].trim() && lines[index].includes("|")) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }

      blocks.push(
        <div className="formatted-table-wrap" key={key}>
          <table className="formatted-table">
            <thead>
              <tr>{headers.map((cell, cellIndex) => (
                <th key={`${key}-head-${cellIndex}`}>{renderInline(cell, `${key}-head-${cellIndex}`)}</th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={`${key}-row-${rowIndex}`}>
                  {headers.map((_, cellIndex) => (
                    <td key={`${key}-${rowIndex}-${cellIndex}`}>
                      {renderInline(row[cellIndex] ?? "", `${key}-${rowIndex}-${cellIndex}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Listas
    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const isOrdered = Boolean(ordered);
      const items: string[] = [];

      while (index < lines.length) {
        const itemMatch = isOrdered
          ? lines[index].match(/^\s*\d+[.)]\s+(.+)$/)
          : lines[index].match(/^\s*[-*+]\s+(.+)$/);

        if (!itemMatch) break;
        items.push(itemMatch[1]);
        index += 1;
      }

      const ListTag = isOrdered ? "ol" : "ul";
      blocks.push(
        <ListTag className="formatted-list" key={key}>
          {items.map((item, itemIndex) => (
            <li key={`${key}-item-${itemIndex}`}>{renderInline(item, `${key}-item-${itemIndex}`)}</li>
          ))}
        </ListTag>
      );
      continue;
    }

    // Citações
    if (/^\s*>/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      blocks.push(
        <blockquote className="formatted-quote" key={key}>
          {quoteLines.map((quoteLine, quoteIndex) => (
            <p key={`${key}-${quoteIndex}`}>{renderInline(quoteLine, `${key}-${quoteIndex}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Linha horizontal
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      blocks.push(<hr className="formatted-divider" key={key} />);
      index += 1;
      continue;
    }

    // Parágrafos
    const paragraphLines: string[] = [];
    while (index < lines.length && lines[index].trim() && !(paragraphLines.length > 0 && isBlockStart(lines, index))) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }

    blocks.push(
      <p className="formatted-paragraph" key={key}>
        {paragraphLines.map((paragraphLine, paragraphIndex) => (
          <span key={`${key}-${paragraphIndex}`}>
            {paragraphIndex > 0 ? " " : ""}
            {renderInline(paragraphLine, `${key}-${paragraphIndex}`)}
          </span>
        ))}
      </p>
    );
  }

  return <div className="formatted-message">{blocks}</div>;
}
