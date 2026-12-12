import assert from "node:assert/strict";
import { test } from "node:test";
import { formatConnections, parseConnections, partitionConnections } from "../src/admin/connections.ts";

test("imports LinkedIn connections without email or employment dates and normalizes duplicates", () => {
  const { entries, skipped } = parseConnections([
    "\uFEFFNotes:",
    "Some connections do not share email addresses.",
    "",
    "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
    'Alex,Example,https://linkedin.com/in/ALEX/,sample@example.test,"Studio, Inc.",Developer,12 Dec 2026',
    "Alex,Example,https://www.linkedin.com/in/alex/?trk=export,,,,",
    "Taylor,Example,https://linkedin.example.com/in/taylor/,,,,",
  ].join("\r\n"));
  assert.deepEqual(entries, [{
    name: "Alex Example", linkedinProfileUrl: "https://www.linkedin.com/in/alex/",
    company: "Studio, Inc.", title: "Developer", history: [],
  }]);
  assert.deepEqual(skipped, [7]);
});

test("round-trips multiple roles and protects text fields when opened in a spreadsheet", () => {
  const entries = [{
    name: "=Alex", linkedinProfileUrl: "https://www.linkedin.com/in/alex/", company: "@Studio", title: "'Lead",
    history: [{ company: "+Studio", title: "Engineer", start: "2019-01-01", end: "2022-01-01" },
      { company: "Other studio", title: "Advisor", start: "2022-01-01", end: null }],
  }];
  const csv = formatConnections(entries);
  assert.match(csv, /'=Alex/);
  assert.deepEqual(parseConnections(csv), { entries, skipped: [] });
  assert.deepEqual(parseConnections(csv.replaceAll("2022-01-01", "2022-02-30")).skipped, [2, 3]);
  assert.deepEqual(partitionConnections(Array.from({ length: 201 }, () => entries[0])).map(batch => batch.length), [100, 100, 1]);
});
