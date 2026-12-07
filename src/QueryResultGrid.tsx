import { useMemo, useState } from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { Copy, Download } from "lucide-react";
import { request } from "./api";
import { writeClipboardText } from "./clipboard";
import { Button, ErrorBox } from "./ui";
import type { DbGrid } from "./databaseProfiles";
import { message } from "./types";

export function sortedRows(grid: DbGrid, column: number, ascending: boolean) {
  if (column < 0) return grid.rows;
  const collator = new Intl.Collator(undefined, {numeric: true});
  return [...grid.rows].sort((a,b) => {
    const x = a[column], y = b[column];
    const order = x == null ? (y == null ? 0 : -1) : y == null ? 1 : collator.compare(x,y);
    return ascending ? order : -order;
  });
}
export function ResultGrid({ grid }: { grid: DbGrid }) {
  const [sort, setSort] = useState({column:-1, ascending:true});
  const [selected, select] = useState<{row: number; column: number}>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const rows = useMemo(() => sortedRows(grid, sort.column, sort.ascending), [grid, sort]);
  if (!grid.columns.length) return <p className="db-note">Command completed.</p>;
  async function exportResult(format: "csv" | "json") {
    try {
      setError("");
      const path = await save({defaultPath: "query-results." + format, filters:[{name: format.toUpperCase(), extensions:[format]}]});
      if (!path) return;
      await request("db_export_result", {path, format, columns: grid.columns, rows});
      setStatus("Exported " + rows.length + " rows.");
    } catch (e) {setError(message(e));}
  }
  async function copy(row: boolean) {
    if (!selected) return;
    const data = rows[selected.row];
    try {
      setError("");
      await writeClipboardText(row ? data.map(cell => cell ?? "NULL").join("\t") : data[selected.column] ?? "NULL");
      setStatus(row ? "Row copied." : "Cell copied.");
    } catch(e) {setError(message(e));}
  }
  return <><div className="db-result-actions toolbar">
    <Button onClick={() => void exportResult("csv")}><Download size={13}/>Export CSV</Button>
    <Button onClick={() => void exportResult("json")}>Export JSON</Button>
    <Button disabled={!selected} onClick={() => void copy(false)}><Copy size={13}/>Copy cell</Button>
    <Button disabled={!selected} onClick={() => void copy(true)}>Copy row</Button><small role="status">{status}</small>
  </div><ErrorBox error={error}/><div className="db-grid" tabIndex={0}><table>
    <thead><tr>{grid.columns.map((column, i) => <th scope="col" key={i} aria-sort={sort.column === i ? (sort.ascending ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => {select(undefined); setSort({column: i, ascending: sort.column !== i || !sort.ascending});}}>
        {column}{sort.column === i && (sort.ascending ? " ↑" : " ↓")}</button></th>)}</tr></thead>
    <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className={selected?.row === i && selected.column === j ? "selected-cell" : undefined}
      tabIndex={0} onFocus={() => select({row:i,column:j})} onClick={() => select({row:i,column:j})}>{cell == null ? <em>NULL</em> : cell}</td>)}</tr>)}</tbody>
  </table></div></>;
}
