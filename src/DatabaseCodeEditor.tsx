import { useMemo, type RefObject } from "react";
import CodeMirror, { EditorView, type Extension } from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { MariaSQL, MSSQL, MySQL, PLSQL, PostgreSQL, SQLite, sql } from "@codemirror/lang-sql";
import type { DbObject, Engine } from "./databaseProfiles";

const dialects = {mysql: MySQL, mariadb: MariaSQL, postgresql: PostgreSQL, sqlserver: MSSQL, sqlite: SQLite, oracle: PLSQL};
const editorSetup = {lineNumbers: true, bracketMatching: true, autocompletion: true, foldGutter: false, highlightActiveLine: true};
const theme = EditorView.theme({
  "&": {color: "var(--text)", backgroundColor: "var(--bg)"},
  ".cm-content, .cm-gutter": {fontFamily: "var(--mono, Consolas, monospace)"},
  ".cm-gutters, .cm-tooltip": {color: "var(--muted)", backgroundColor: "var(--sidebar)", borderColor: "var(--border)"},
  ".cm-activeLine, .cm-activeLineGutter": {backgroundColor: "var(--selection)"},
  ".cm-cursor": {borderLeftColor: "var(--text)"},
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {backgroundColor: "var(--selection)"},
});
const syntax = syntaxHighlighting(HighlightStyle.define([
  {tag:[tags.keyword, tags.operatorKeyword], color:"var(--accent)"},
  {tag:[tags.string, tags.special(tags.string)], color:"var(--success, var(--accent))"},
  {tag:[tags.number, tags.bool, tags.null], color:"var(--warning, var(--text))"},
  {tag:tags.comment, color:"var(--muted)", fontStyle:"italic"},
]));

export type KnownColumns = Record<string, string[]>;
export function DatabaseCodeEditor({engine, objects, columns, value, onChange, viewRef, onRun, onSave}: {
  engine: Engine; objects: DbObject[]; columns: KnownColumns; value: string; onChange(value: string): void;
  viewRef: RefObject<EditorView | null>; onRun(): void; onSave(): void;
}) {
  const documentMode = engine === "mongodb" || engine === "redis";
  const extensions = useMemo<Extension[]>(() => {
    const attrs = EditorView.contentAttributes.of({"aria-label": documentMode ? "Database command" : "SQL query", spellcheck:"false"});
    if (engine === "mongodb" || engine === "redis") return [attrs, json(), syntax];
    const schemas = new Map<string, Map<string, string[]>>();
    for (const obj of objects) {
      const tables = schemas.get(obj.schema) ?? new Map();
      tables.set(obj.name, columns[JSON.stringify([obj.schema, obj.name])] ?? []);
      schemas.set(obj.schema, tables);
    }
    const schema = Object.fromEntries([...schemas].map(([name, tables]) => [name, Object.fromEntries(tables)]));
    const defaultSchema = schemas.size === 1 ? objects[0]?.schema : undefined;
    return [attrs, sql({dialect: dialects[engine], schema, defaultSchema, upperCaseKeywords: true}), syntax];
  }, [objects, columns, engine, documentMode]);
  return <div className="db-code-editor" onKeyDownCapture={event => {
    if (!(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
    const key = event.key.toLowerCase();
    if (key !== "enter" && key !== "s") return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) { if (key === "enter") onRun(); else onSave(); }
  }}><CodeMirror value={value} onChange={onChange} extensions={extensions} theme={theme}
    onCreateEditor={view => { viewRef.current = view; }} basicSetup={editorSetup} height="100%" /></div>;
}
