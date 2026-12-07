function getScriptUrl(source = "car") {
  const setting = source === "rapido" ? "VITE_RAPIDO_SCRIPT_URL" : "VITE_SCRIPT_URL";
  const url = source === "rapido"
    ? import.meta.env.VITE_RAPIDO_SCRIPT_URL
    : import.meta.env.VITE_SCRIPT_URL;
  if (!url) {
    throw new Error(`${setting} is missing. Set it in your .env.local file.`);
  }
  return url;
}

export async function loadSheet(source) {
  const res = await fetch(getScriptUrl(source));
  const data = await res.json();
  if (source === "rapido") {
    if (data.status !== "ok" || !Array.isArray(data.data)) {
      throw new Error(data.message || "Could not load Rapido entries");
    }

    return {
      title: "Rapido tracker",
      summary: data.summary,
      entries: data.data.map(normalizeRapidoEntry),
    };
  }

  if (!data.ok) throw new Error(data.error || "Could not load entries");
  // title = row 1, headings = row 2, entries = [{ date, day, trips:[{amount,paid}], cng:[...] }]
  return { title: data.title, headings: data.headings, entries: data.entries };
}

function normalizeRapidoEntry(row) {
  const date = normalizeDate(row.date);
  const trips = Array.isArray(row.trips)
    ? row.trips.map((amount) => ({ amount: Number(amount), paid: false, note: "" }))
    : [];
  const petrol = [row.petrol1, row.petrol2]
    .map(toNumber)
    .filter((amount) => amount !== null);

  return {
    date,
    day: row.day == null ? "" : String(row.day),
    sheet: "Rapido_Tracker_Dec",
    trips,
    cng: petrol,
    reportedTotalTrips: toNumber(row.totalTrip),
    reportedTripAmount: toNumber(row.totalAmount),
    reportedProfit: toNumber(row.totalProfit),
  };
}

function toNumber(value) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeDate(value) {
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (dmy) {
    return `${dmy[3]}-${String(dmy[2]).padStart(2, "0")}-${String(dmy[1]).padStart(2, "0")}`;
  }
  return text;
}

export async function saveEntry(entry, source) {
  await postEntry({ ...entry, action: "create" }, source);
}

export async function updateEntry(entry, source) {
  await postEntry({ ...entry, action: "update" }, source);
}

async function postEntry(entry, source) {
  // no-cors: the browser can't read the reply, so success means "sent"
  await fetch(getScriptUrl(source), {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(entry),
  });
}