/**
 * A small CSV reader and writer for the product import. Client-safe.
 *
 * Reads what spreadsheets really export: a UTF-8 byte order mark, quoted
 * fields holding the delimiter, quotes ("") and line breaks, CRLF or LF, and
 * semicolons instead of commas (Excel in Spanish locales).
 */

export type CsvDelimiter = "," | ";" | "\t";

export type ParsedCsv = {
  delimiter: CsvDelimiter;
  /** Every record, the header included. Fully blank records are dropped. */
  records: string[][];
  /** The sheet row of each record, counting from 1 and blank rows too. */
  lines: number[];
};

const DELIMITERS: CsvDelimiter[] = [",", ";", "\t"];

/**
 * Excel on Windows still saves "CSV" in Windows-1252 unless told otherwise,
 * which turns ñ and accents into garbage when read as UTF-8.
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The delimiter that splits the first record into the most fields. */
export function detectDelimiter(text: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') index += 1;
      else quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    if (char === "\n" || char === "\r") {
      // A leading blank line says nothing; keep going to the header.
      if (counts[","] + counts[";"] + counts["\t"] > 0) break;
      continue;
    }
    if (char === "," || char === ";" || char === "\t") counts[char] += 1;
  }
  let best: CsvDelimiter = ",";
  for (const delimiter of DELIMITERS) {
    if (counts[delimiter] > counts[best]) best = delimiter;
  }
  return best;
}

export function parseCsv(input: string, delimiter?: CsvDelimiter): ParsedCsv {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const separator = delimiter ?? detectDelimiter(text);

  const records: string[][] = [];
  const lines: number[] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  /** Whether the current field opened with a quote, so `"  "` is kept as is. */
  let wasQuoted = false;
  let line = 1;

  const endField = () => {
    record.push(wasQuoted ? field : field.trim());
    field = "";
    wasQuoted = false;
  };
  const endRecord = () => {
    endField();
    if (record.some((cell) => cell !== "")) {
      records.push(record);
      lines.push(line);
    }
    record = [];
    line += 1;
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && !wasQuoted && field.trim() === "") {
      quoted = true;
      wasQuoted = true;
      field = "";
    } else if (char === separator) {
      endField();
    } else if (char === "\n") {
      endRecord();
    } else if (char === "\r") {
      if (text[index + 1] === "\n") index += 1;
      endRecord();
    } else if (!wasQuoted) {
      field += char;
    }
    // Anything between a closing quote and the next delimiter is dropped.
  }
  if (field !== "" || wasQuoted || record.length > 0) endRecord();

  return { delimiter: separator, records, lines };
}

function escapeCell(value: string, delimiter: CsvDelimiter): string {
  // A leading =, @, + or - makes a spreadsheet run the cell as a formula.
  // Plain signed numbers stay as they are, so a re-import reads them back.
  const safe =
    /^[=@]/.test(value) || /^[+-](?![\d.,]+$)/.test(value)
      ? `'${value}`
      : value;
  return safe.includes('"') ||
    safe.includes(delimiter) ||
    safe.includes("\n") ||
    safe.includes("\r")
    ? `"${safe.replaceAll('"', '""')}"`
    : safe;
}

/** With a byte order mark, so Excel reads the accents. */
export function toCsv(
  records: string[][],
  delimiter: CsvDelimiter = ",",
): string {
  const body = records
    .map((record) =>
      record.map((cell) => escapeCell(cell, delimiter)).join(delimiter),
    )
    .join("\r\n");
  return `﻿${body}\r\n`;
}
