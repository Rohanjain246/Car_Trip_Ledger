import { inr } from "../utils/tracking.js";

export default function RecordTable({
  isAdmin,
  hasAdminRecordSelection,
  hasPartialRecordRange,
  hasRecordRange,
  validRecordRange,
  visibleRows,
  entriesCount,
  canEdit = isAdmin,
  isRapido = false,
  onSelectRecord,
  onEditRecord,
}) {
  const columnCount = (isRapido ? 6 : 7) + (canEdit ? 1 : 0);

  const handleKeyDown = (event, entry) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectRecord(entry);
    }
  };

  return (
    <section className="card wrap">
      <table>
        <thead>
          <tr>
            <th>Date</th><th>Day</th><th>Trips</th><th>{isRapido ? "Total amount" : "Trip amt"}</th><th>{isRapido ? "Petrol" : "CNG"}</th><th>{isRapido ? "Total profit" : "Profit"}</th>
            {!isRapido && <th>Yellanka (escort)</th>}
            {canEdit && <th>Action</th>}
          </tr>
        </thead>
        <tbody>
          {isAdmin && !hasAdminRecordSelection && !hasPartialRecordRange && (
            <tr><td colSpan={columnCount}>Choose a month or complete date range to load records.</td></tr>
          )}
          {!isAdmin && !hasRecordRange && visibleRows.length === 0 && (
            <tr><td colSpan={columnCount}>No saved records for this month.</td></tr>
          )}
          {hasPartialRecordRange && (
            <tr><td colSpan={columnCount}>Choose both a From and To date to view records.</td></tr>
          )}
          {hasRecordRange && !validRecordRange && (
            <tr><td colSpan={columnCount}>The From date must be on or before the To date.</td></tr>
          )}
          {validRecordRange && visibleRows.length === 0 && (
            <tr><td colSpan={columnCount}>{entriesCount ? "No records in this date range." : "No saved records yet."}</td></tr>
          )}
          {visibleRows.map((entry) => (
            <tr
              key={`${entry.sheet}-${entry.date}`}
              className="record-row"
              tabIndex={0}
              role="button"
              aria-label={`View details for ${entry.date}`}
              onClick={() => onSelectRecord(entry)}
              onKeyDown={(event) => handleKeyDown(event, entry)}
            >
              <td>{entry.date.slice(8)}/{entry.date.slice(5, 7)}/{entry.date.slice(0, 4)}</td>
              <td>{entry.day}</td><td>{entry.totalTrips}</td>
              <td>{inr(entry.tripAmount)}</td><td>{inr(entry.cngAmount)}</td><td>{inr(entry.profit)}</td>
              {!isRapido && <td>{entry.yellankaCount} ({entry.escortCount})</td>}
              {canEdit && <td><button type="button" className="link" onClick={(event) => {
                event.stopPropagation();
                onEditRecord(entry);
              }}>Edit</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
