import type { Worksheet } from "exceljs";

const palette = ["FF173B63", "FF155D74", "FF414681", "FF28635E"];
const green = ["FFDCFCE7", "FF166534"];
const amber = ["FFFEF3C7", "FF92400E"];
const red = ["FFFEE2E2", "FF991B1B"];
const statuses = new Map([
  ["approved", green], ["completed", green], ["delivered", green],
  ["pending", amber], ["under review", amber], ["rejected", red], ["overdue", red],
  ["approved with comments", ["FFE0ECFF", "FF1E40AF"]],
]);

function fill(argb: string) {
  return { type: "pattern", pattern: "solid", fgColor: { argb } } as const;
}

export function styleExcelSheet(sheet: Worksheet, headerNumber = 1, groups: readonly string[] = []) {
  const width = sheet.columnCount;
  if (!width) return;
  sheet.properties.tabColor = { argb: "FF188778" };
  sheet.views = sheet.views.map(view => ({ ...view, showGridLines: false }));
  sheet.autoFilter = { from: { row: headerNumber, column: 1 }, to: { row: headerNumber, column: width } };

  const header = sheet.getRow(headerNumber);
  header.height = 34;
  const statusColumns = new Set<number>();
  let section = 0;
  for (let index = 1; index <= width; index++) {
    const cell = header.getCell(index);
    if (index > 1 && groups[index - 1] !== groups[index - 2]) section++;
    const column = sheet.getColumn(index);
    column.width = Math.min(58, Math.max(column.width ?? 18, Math.min(36, cell.text.length + 5)));
    if (/\b(status|stage)\b/i.test(cell.text)) statusColumns.add(index);
    cell.fill = fill(palette[section % palette.length]);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.alignment = { vertical: "middle", wrapText: true, indent: 1 };
    cell.border = { bottom: { style: "medium", color: { argb: "FF36B5AA" } } };
  }

  for (let index = headerNumber + 1; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);
    const background = (index - headerNumber) % 2 ? "FFFFFFFF" : "FFF0F6FC";
    let lines = 1;
    for (let column = 1; column <= width; column++) {
      const cell = row.getCell(column);
      const status = statusColumns.has(column) ? statuses.get(cell.text.trim().toLowerCase()) : undefined;
      cell.fill = fill(status?.[0] ?? background);
      cell.font = { size: 11, bold: Boolean(status), color: { argb: status?.[1] ?? "FF233952" } };
      cell.alignment = { ...cell.alignment, vertical: "middle", wrapText: true };
      if (typeof cell.value === "string") {
        const characters = Math.max(1, (sheet.getColumn(column).width ?? 18) - 3);
        const estimated = cell.value.split("\n").reduce((total, line) => total + Math.max(1, Math.ceil(line.length / characters)), 0);
        lines = Math.max(lines, estimated);
      }
    }
    row.height = Math.min(120, Math.max(22, lines * 15 + 6));
  }
}
