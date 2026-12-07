function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (error) {
    return json({ status: "error", message: "Invalid JSON request." });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME);
    if (!sheet) return json({ status: "error", message: "Rapido sheet was not found." });

    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map(rapidoNormalizeHeader);
    const columns = {
      date: headers.indexOf("date"),
      day: headers.indexOf("day"),
      trips: headers.map((header, index) => /^trip\d+$/.test(header) ? index : -1).filter((index) => index >= 0),
      petrol: [headers.indexOf("petrol1"), headers.indexOf("petrol2")].filter((index) => index >= 0),
      totalTrip: headers.indexOf("totalTrip"),
      totalAmount: headers.indexOf("totalAmount"),
      totalProfit: headers.indexOf("totalProfit"),
    };

    if (columns.date < 0 || columns.day < 0
      || columns.trips.length !== 8 || columns.petrol.length !== 2
      || columns.totalTrip < 0 || columns.totalAmount < 0 || columns.totalProfit < 0) {
      return json({ status: "error", message: "The Rapido sheet headers do not match the expected layout." });
    }

    if (data.action !== "create" && data.action !== "update") {
      return json({ status: "error", message: "Action must be create or update." });
    }

    const date = rapidoNormalizeDate(data.date);
    if (!date) return json({ status: "error", message: "A valid date is required." });
    if (typeof data.day !== "string" || !data.day.trim()) {
      return json({ status: "error", message: "A day is required." });
    }

    const trips = rapidoReadAmounts(data.trips, 8, "trips");
    const petrol = rapidoReadAmounts(data.cng, 2, "petrol");
    const lastRow = sheet.getLastRow();
    let targetRow = 0;
    let summaryRow = 0;

    for (let row = 2; row <= lastRow; row += 1) {
      const current = sheet.getRange(row, columns.date + 1).getValue();
      if (String(current).trim().toLowerCase() === "total") {
        summaryRow = row;
        continue;
      }
      if (rapidoCellDate(current) === date) {
        targetRow = row;
        break;
      }
    }

    const action = data.action === "update" ? "update" : "create";
    if (action === "update" && !targetRow) {
      return json({ status: "error", message: "No Rapido record exists for this date." });
    }
    if (action === "create" && targetRow) {
      return json({ status: "error", message: "A Rapido record already exists for this date." });
    }

    if (!targetRow) {
      const lastDataRow = summaryRow ? summaryRow - 1 : lastRow;
      for (let row = 2; row <= lastDataRow; row += 1) {
        if (sheet.getRange(row, columns.date + 1).isBlank()) {
          targetRow = row;
          break;
        }
      }
      if (!targetRow && summaryRow) {
        sheet.insertRowBefore(summaryRow);
        targetRow = summaryRow;
      } else if (!targetRow) {
        targetRow = lastRow + 1;
      }
    }

    const timezone = Session.getScriptTimeZone();
    const dateValue = Utilities.parseDate(date, timezone, "yyyy-MM-dd");
    sheet.getRange(targetRow, columns.date + 1).setValue(dateValue).setNumberFormat("dd/mm/yyyy");
    sheet.getRange(targetRow, columns.day + 1).setValue(data.day.trim());
    columns.trips.forEach((column, index) => {
      sheet.getRange(targetRow, column + 1).setValue(trips[index] ?? "");
    });
    columns.petrol.forEach((column, index) => {
      sheet.getRange(targetRow, column + 1).setValue(petrol[index] ?? "");
    });

    const tripRange = sheet.getRange(targetRow, columns.trips[0] + 1, 1, columns.trips.length).getA1Notation();
    const petrolRange = columns.petrol
      .map((column) => sheet.getRange(targetRow, column + 1).getA1Notation().replace(/\d+$/, ""))
      .join(",");
    sheet.getRange(targetRow, columns.totalTrip + 1).setFormula(`=COUNTA(${tripRange})`);
    sheet.getRange(targetRow, columns.totalAmount + 1).setFormula(`=SUM(${tripRange})`);
    const totalAmountCell = sheet.getRange(targetRow, columns.totalAmount + 1).getA1Notation();
    sheet.getRange(targetRow, columns.totalProfit + 1).setFormula(`=${totalAmountCell}-SUM(${petrolRange})`);
    SpreadsheetApp.flush();

    return json({ status: "ok", action, row: targetRow });
  } catch (error) {
    return json({ status: "error", message: String(error) });
  } finally {
    lock.releaseLock();
  }
}

function rapidoNormalizeHeader(value) {
  return String(value).trim().split(/\s+/).map((part, index) =>
    index === 0 ? part.toLowerCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
  ).join("");
}

function rapidoNormalizeDate(value) {
  const text = String(value ?? "").trim();
  let iso = text;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!isoMatch) {
    const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
    if (!dmy) return "";
    iso = `${dmy[3]}-${("0" + dmy[2]).slice(-2)}-${("0" + dmy[1]).slice(-2)}`;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1])
    || date.getUTCMonth() !== Number(match[2]) - 1
    || date.getUTCDate() !== Number(match[3])) return "";
  return iso;
}

function rapidoCellDate(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  return rapidoNormalizeDate(value);
}

function rapidoReadAmounts(values, limit, label) {
  if (!Array.isArray(values) || values.length > limit) {
    throw new Error(`Rapido supports up to ${limit} ${label} values.`);
  }
  return values.map((value) => {
    const amount = typeof value === "object" && value !== null ? value.amount : value;
    if (amount === "" || amount == null) return "";
    const number = Number(amount);
    if (!Number.isFinite(number) || number < 0) {
      throw new Error(`All ${label} values must be non-negative numbers.`);
    }
    return number;
  });
}
