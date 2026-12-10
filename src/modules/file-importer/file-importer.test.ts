import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import {
  buildImportedEntries,
  parseImportPayload,
} from "@/lib/fileImporter";

function toBytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe("fileImporter interface", () => {
  it("parses multi-sheet .xlsx workbooks and infers headers, name column, and weight column", () => {
    const wb = XLSX.utils.book_new();
    const sheet1 = XLSX.utils.aoa_to_sheet([
      ["ID", "Participante", "Boletos"],
      [1, "Sofía Méndez", 3],
      [2, "Mateo Rojas", 1],
      [3, "Valentina Cruz", 5],
      [4, "sofía méndez", 2],
    ]);
    const sheet2 = XLSX.utils.aoa_to_sheet([
      ["Premio"],
      ["Teclado mecánico"],
      ["Monitor 4K"],
    ]);
    XLSX.utils.book_append_sheet(wb, sheet1, "Sorteo Principal");
    XLSX.utils.book_append_sheet(wb, sheet2, "Premios");

    const xlsxOut = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const result = parseImportPayload({
      fileName: "participantes.xlsx",
      bytes: new Uint8Array(xlsxOut),
    });

    expect(result.ok).toBe(true);
    if (!result.ok || result.source.kind !== "tabular") return;

    expect(result.source.sheets).toHaveLength(2);
    const firstSheet = result.source.sheets[0]!;
    expect(firstSheet.name).toBe("Sorteo Principal");
    expect(firstSheet.inferredHasHeader).toBe(true);
    expect(firstSheet.inferredNameCol).toBe(1); // "Participante" (skips ID col 0)
    expect(firstSheet.inferredWeightCol).toBe(2); // "Boletos"

    const preview = buildImportedEntries(result.source, {
      sheetIndex: 0,
      deduplicate: true,
    });
    expect(preview.duplicatesRemoved).toBe(1);
    expect(preview.entries).toEqual([
      { text: "Sofía Méndez", weight: 3 },
      { text: "Mateo Rojas", weight: 1 },
      { text: "Valentina Cruz", weight: 5 },
    ]);

    const secondPreview = buildImportedEntries(result.source, {
      sheetIndex: 1,
    });
    expect(secondPreview.entries).toEqual([
      { text: "Teclado mecánico", weight: 1 },
      { text: "Monitor 4K", weight: 1 },
    ]);
  });

  it("parses semicolon-delimited Spanish CSVs without weight false positives on non-weight columns", () => {
    const csv = "ID;Alumno;Grupo\n1;Lucía Gómez;101\n2;Diego Silva;102\n3;Elena Paz;101";
    const parsed = parseImportPayload({
      fileName: "curso.csv",
      bytes: toBytes(csv),
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.source.kind !== "tabular") return;

    const sheet = parsed.source.sheets[0]!;
    expect(sheet.inferredHasHeader).toBe(true);
    expect(sheet.inferredNameCol).toBe(1); // "Alumno"
    expect(sheet.inferredWeightCol).toBeNull(); // Defaults to equal weight!
    expect(sheet.numericColumns).toContain(2);
  });

  it("cleans Markdown and plain text list prefixes and deduplicates case-insensitively", () => {
    const md = `# Ideas de almuerzo
- Tacos al pastor
* Ramen tonkotsu
1. Pizza napolitana
2) Ceviche clásico
- [x] tacos AL PASTOR
`;
    const parsed = parseImportPayload({
      fileName: "lista.md",
      bytes: toBytes(md),
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const summary = buildImportedEntries(parsed.source, { deduplicate: true });
    expect(summary.duplicatesRemoved).toBe(1);
    expect(summary.entries.map((e) => e.text)).toEqual([
      "Tacos al pastor",
      "Ramen tonkotsu",
      "Pizza napolitana",
      "Ceviche clásico",
    ]);
  });

  it("extracts items from JSON string arrays and object arrays", () => {
    const jsonObjects = JSON.stringify([
      { name: "Equipo Norte", weight: 2 },
      { name: "Equipo Sur", weight: 4 },
    ]);
    const res = parseImportPayload({
      fileName: "equipos.json",
      bytes: toBytes(jsonObjects),
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const summary = buildImportedEntries(res.source);
    expect(summary.entries).toEqual([
      { text: "Equipo Norte", weight: 2 },
      { text: "Equipo Sur", weight: 4 },
    ]);
  });

  it("rejects binary image/executable files with a clear error message", () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const res = parseImportPayload({
      fileName: "foto.png",
      mimeType: "image/png",
      bytes: pngBytes,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("formato binario");
    }
  });

  it("handles HR/CRM tables with 'ID Usuario', empty 'Nombre Completo', 'Nombre'+'Apellido' pair, and bottom summary footers", () => {
    const complexCsv = `ID Usuario,Nombre,Apellido,Nombre Completo,Género,Correo Electrónico,Teléfono,Fecha Nacimiento,Edad,País,Ciudad,Departamento,Cargo,Estado,Fecha Registro,Observaciones
USR-0001,Carlos,Jiménez,,M,carlos.jimenez@empresa.org,+57 310 328-3286,1998-01-14,,Colombia,Bogotá,Tecnología,Soporte Técnico,Activo,2026-08-28,Acceso habilitado nivel básico
USR-0002,Carlos,Martínez,,M,carlos.martinez@correo.test,+57 310 617-1434,1990-03-06,,Colombia,Bogotá,Ventas,Asesor Comercial,Activo,2026-04-05,Sin observaciones adicionales
USR-0003,María,Romero,,F,maria.romero@correo.test,+34 6 532-6574,1977-06-19,,España,Barcelona,Ventas,Gerente Comercial,Activo,2025-04-15,Registro estándar importado
USR-0050,Paula,Ramírez,,F,paula.ramirez@empresa.org,+52 55 653-2320,1971-03-18,,México,Ciudad de México,Ventas,Gerente Comercial,Activo,2025-06-06,Cuenta de prueba funcional
,,
,Resumen de Datos de Prueba (Personas),
,,
,Métrica General,Valor
,Total de Registros,
,Usuarios Activos,
,,
,Departamento,Cantidad
,Tecnología,
,Ventas,
,Total,`;

    // Test both as .csv and as .txt
    for (const ext of ["usuarios.csv", "usuarios.txt"]) {
      const parsed = parseImportPayload({
        fileName: ext,
        bytes: toBytes(complexCsv),
      });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok || parsed.source.kind !== "tabular") return;

      const sheet = parsed.source.sheets[0]!;
      expect(sheet.inferredHasHeader).toBe(true);
      expect(sheet.inferredNameCol).toBe(1); // "Nombre" (skips "ID Usuario" col 0 and empty "Nombre Completo" col 3)
      expect(sheet.inferredSecondaryNameCol).toBe(2); // "Apellido"

      const preview = buildImportedEntries(parsed.source);
      expect(preview.entries.map((e) => e.text)).toEqual([
        "Carlos Jiménez",
        "Carlos Martínez",
        "María Romero",
        "Paula Ramírez",
      ]);
    }
  });

  it("imports 1,000+ row CSV tables cleanly without losing rows or including summary footers", () => {
    const header = "ID,Nombre,Apellido,Departamento,Estado";
    const rows = Array.from(
      { length: 1000 },
      (_, idx) => `${idx + 1},Persona ${idx + 1},Apellido ${idx + 1},Ventas,Activo`,
    );
    const footer = "\n,,\n,Total de Registros,1000";
    const csv = [header, ...rows].join("\n") + footer;

    const parsed = parseImportPayload({
      fileName: "mil-registros.csv",
      bytes: toBytes(csv),
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.source.kind !== "tabular") return;

    const preview = buildImportedEntries(parsed.source);
    expect(preview.entries).toHaveLength(1000);
    expect(preview.entries[0]?.text).toBe("Persona 1 Apellido 1");
    expect(preview.entries[999]?.text).toBe("Persona 1000 Apellido 1000");
  });
});
