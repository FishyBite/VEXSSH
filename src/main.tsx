import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { adoptLocalPreferences } from "./legacyPreferences";
import { installDisplayDiagnostics } from "./diagnostics";
import "./styles.css";
import "@xterm/xterm/css/xterm.css";
import "./polish.css";
const removeDisplayDiagnostics = installDisplayDiagnostics();
try { adoptLocalPreferences(localStorage); } catch { /* Storage can be unavailable in browser preview. */ }
if (import.meta.hot) import.meta.hot.dispose(removeDisplayDiagnostics);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
