export const header = "tenant_name,mobile,room,bed,move_in_date";
export function indianPhone(source: string) {
  const raw = source.replace(/[ ()-]/g, "").replace(/^(?:\+?91|0)(?=[6-9]\d{9}$)/, "");
  return /^[6-9]\d{9}$/.test(raw) ? "+91" + raw : "";
}
function parseLine(line: string) {
  const sep = line.includes("\t") ? "\t" : ",";
  const cells: string[] = [];
  let quoted = false,
    cell = "",
    ended = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted && c === '"' && line[i + 1] === '"') {
      cell += '"';
      i++;
      continue;
    }
    if (c === '"' && (quoted || (!cell && !ended))) {
      ended = quoted;
      quoted = !quoted;
      continue;
    }
    if (!quoted && c === sep) {
      cells.push(cell.trim());
      cell = "";
      ended = false;
      continue;
    }
    if (!quoted && (c === '"' || (ended && c.trim()))) return [];
    cell += c;
  }
  return quoted ? [] : [...cells, cell.trim()];
}
export function parseRoster(text: string) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trimEnd()
    .split("\n");
  if ([header, header + ",gender"].includes(parseLine(lines[0]).join(","))) lines.shift();
  if (!lines.length || lines.length > 500) throw Error("Use 1–500 rows.");
  const counts = new Map<string, number>();
  const rows = lines.map((line, i) => {
    const cells = parseLine(line);
    const [name = "", mobile = "", room = "", bed = "", date = "", genderValue = ""] = cells;
    const phone = indianPhone(mobile);
    const moved =
      /^20\d\d-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date
        ? date
        : null;
    const gender = genderValue.toLowerCase();
    const issue = ![5, 6].includes(cells.length)
      ? "Use five columns with optional gender"
      : gender && !["male", "female", "other"].includes(gender)
        ? "Check gender"
        : !name ||
            name.length > 100 ||
            /^[=@+-]/.test(name) ||
            Array.from(name).some((c) => c.charCodeAt(0) < 32)
          ? "Check name"
          : !phone
            ? "Invalid mobile"
            : !room || !bed || room.length > 32 || bed.length > 32
              ? "Check room and bed"
              : !moved
                ? "Use YYYY-MM-DD"
                : "";
    const seat = JSON.stringify([room, bed]).toLowerCase();
    for (const key of [phone, seat]) counts.set(key, (counts.get(key) || 0) + 1);
    return { idx: i + 1, name, phone, room, bed, moved, issue, seat, gender };
  });
  return rows.map(({ seat, ...r }) => ({
    ...r,
    issue: [
      r.issue,
      r.phone && counts.get(r.phone)! > 1 ? "Shared or duplicate phone" : "",
      r.room && r.bed && counts.get(seat)! > 1 ? "Duplicate bed" : "",
    ]
      .filter(Boolean)
      .join(" · "),
  }));
}
