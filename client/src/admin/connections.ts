import { csvFormatRows, csvParseRows } from "d3-dsv";
import { linkedInTabUrl } from "../utils/linkedinTabCapture.ts";

export type ImportRole = { company: string; title: string; start: string; end: string | null };
export type Connection = {
  name: string; linkedinProfileUrl: string; company: string; title: string; history: ImportRole[];
};

const exportFields = ["Name", "LinkedIn URL", "Company", "Title", "Start Date", "End Date", "Current Company", "Current Title"];
const normalize = (value: string) => value.trim().toLowerCase();
const key = (role: ImportRole) => JSON.stringify(role);

export function parseConnections(csv: string) {
  const rows = csvParseRows(csv.replace(/^\uFEFF/, ""));
  const headerIndex = rows.findIndex(row => {
    const fields = row.map(normalize);
    return (fields.includes("first name") && fields.includes("last name") && fields.includes("url")) ||
      exportFields.slice(0, 6).every(field => fields.includes(normalize(field)));
  });
  if (headerIndex < 0) throw new Error("Choose LinkedIn’s Connections.csv or an export from this importer.");
  const columns = rows[headerIndex].map(normalize);
  if (new Set(columns).size !== columns.length) throw new Error("The CSV has duplicate column headers.");
  const roster = columns.includes("first name");
  const entries = new Map<string, Connection>();
  const skipped: number[] = [];

  rows.slice(headerIndex + 1).forEach((row, index) => {
    if (row.every(value => !value.trim())) return;
    const get = (field: string) => row[columns.indexOf(field)]?.trim() ?? "";
    // Undo the single spreadsheet-safe prefix from our own format.
    const exported = (field: string) => get(field).replace(/^'(?=['=+@-])/, "");
    try {
      if (row.length !== columns.length) throw new Error("Column count");
      const linkedinProfileUrl = linkedInTabUrl(get(roster ? "url" : "linkedin url"));
      const name = roster ? [get("first name"), get("last name")].filter(Boolean).join(" ") : exported("name");
      const company = roster ? get("company") : exported("current company");
      const title = roster ? get("position") : exported("current title");
      if (!name || name.length > 150 || company.length > 120 || title.length > 120) throw new Error("Invalid profile");
      const profile = entries.get(linkedinProfileUrl) ?? { name, linkedinProfileUrl, company, title, history: [] };
      if (!roster && (get("company") || get("title") || get("start date") || get("end date"))) {
        const role = {
          company: exported("company"), title: exported("title"),
          start: get("start date"), end: get("end date") || null,
        };
        if (!validRole(role)) throw new Error("Invalid role");
        if (!profile.history.some(item => key(item) === key(role))) profile.history.push(role);
      }
      entries.set(linkedinProfileUrl, profile);
    } catch {
      skipped.push(headerIndex + index + 2);
    }
  });
  return { entries: [...entries.values()], skipped };
}

function validDate(value: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validRole(role: ImportRole) {
  const today = new Date().toISOString().slice(0, 10);
  return Boolean(role.company.trim() && role.company.length <= 120 && role.title.trim() && role.title.length <= 120 &&
    validDate(role.start) && role.start <= today && (!role.end || (validDate(role.end) && role.start <= role.end && role.end <= today)));
}

const spreadsheetText = (value: string) => /^['=+@-]/.test(value) ? "'" + value : value;

export function formatConnections(entries: Connection[]) {
  return csvFormatRows([exportFields, ...entries.flatMap(entry => {
    const roles = entry.history.length ? entry.history : [undefined];
    return roles.map(role => [
      spreadsheetText(entry.name), entry.linkedinProfileUrl, spreadsheetText(role?.company ?? ""),
      spreadsheetText(role?.title ?? ""), role?.start ?? "", role?.end ?? "",
      spreadsheetText(entry.company), spreadsheetText(entry.title),
    ]);
  })]);
}

export function partitionConnections(entries: Connection[]) {
  const batches: Connection[][] = [];
  const bytes = new TextEncoder();
  let batch: Connection[] = [];
  let size = 0;
  for (const entry of entries) {
    const rowSize = bytes.encode(JSON.stringify(entry)).length + 1;
    if (rowSize > 90_000) throw new Error("One profile exceeds the upload limit.");
    if (batch.length >= 100 || size + rowSize > 90_000) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(entry);
    size += rowSize;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
