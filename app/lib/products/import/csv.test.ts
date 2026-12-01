import { describe, expect, it } from "vitest";

import { decodeCsvBytes, detectDelimiter, parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("reads a plain comma file", () => {
    const { records, delimiter, lines } = parseCsv("nombre,precio\nTote,120\n");
    expect(delimiter).toBe(",");
    expect(records).toEqual([
      ["nombre", "precio"],
      ["Tote", "120"],
    ]);
    expect(lines).toEqual([1, 2]);
  });

  it("drops a UTF-8 byte order mark", () => {
    const { records } = parseCsv("﻿nombre,precio\nTote,120");
    expect(records[0][0]).toBe("nombre");
  });

  it("reads semicolon files, as Excel exports them in Spanish", () => {
    const { records, delimiter } = parseCsv(
      "nombre;precio;stock\r\nTote;120,50;3\r\n",
    );
    expect(delimiter).toBe(";");
    expect(records[1]).toEqual(["Tote", "120,50", "3"]);
  });

  it("keeps delimiters, quotes and line breaks inside quoted fields", () => {
    const { records, lines } = parseCsv(
      'nombre,descripcion,precio\n"Tote, negra","Dice ""hola""\nen dos líneas",120\nOtra,,5',
    );
    expect(records[1]).toEqual([
      "Tote, negra",
      'Dice "hola"\nen dos líneas',
      "120",
    ]);
    // The quoted line break does not move the next row's sheet number.
    expect(lines).toEqual([1, 2, 3]);
    expect(records[2]).toEqual(["Otra", "", "5"]);
  });

  it("does not take a comma inside quotes for the delimiter", () => {
    expect(detectDelimiter('"a,b,c,d";precio\n')).toBe(";");
  });

  it("skips blank rows but keeps counting them", () => {
    const { records, lines } = parseCsv("nombre,precio\n\n,\nTote,1\n");
    expect(records).toHaveLength(2);
    expect(lines).toEqual([1, 4]);
  });

  it("trims unquoted cells and keeps quoted spaces", () => {
    const { records } = parseCsv('a,b\n  x  ," y "');
    expect(records[1]).toEqual(["x", " y "]);
  });

  it("reads a last row with no line break and CR-only breaks", () => {
    expect(parseCsv("a,b\r1,2").records).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("reads tab-separated text", () => {
    expect(parseCsv("a\tb\n1\t2").records[1]).toEqual(["1", "2"]);
  });
});

describe("decodeCsvBytes", () => {
  it("reads UTF-8", () => {
    expect(decodeCsvBytes(new TextEncoder().encode("diseño"))).toBe("diseño");
  });

  it("falls back to Windows-1252 for old Excel files", () => {
    // "diseño" with ñ as the single byte 0xF1, which is not valid UTF-8.
    const bytes = new Uint8Array([0x64, 0x69, 0x73, 0x65, 0xf1, 0x6f]);
    expect(decodeCsvBytes(bytes)).toBe("diseño");
  });
});

describe("toCsv", () => {
  it("round-trips through parseCsv", () => {
    const records = [
      ["nombre", "error"],
      ['Tote "negra", grande', "Falta el precio.\nOtra línea"],
      ["-5", "+3,5"],
    ];
    expect(parseCsv(toCsv(records)).records).toEqual(records);
    expect(parseCsv(toCsv(records, ";")).records).toEqual(records);
  });

  it("defuses cells a spreadsheet would run as formulas", () => {
    expect(toCsv([["=SUM(A1)", "@x", "-cmd", "-5"]])).toBe(
      "﻿'=SUM(A1),'@x,'-cmd,-5\r\n",
    );
  });
});
