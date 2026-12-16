import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { applyGlass, loadGlass } from "./lib/glass";

// Apply the saved theme before first paint to avoid a flash.
try {
  const saved = localStorage.getItem("cc.theme");
  const dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
} catch {
  /* ignore */
}
// P8-T36: saved glass settings too.
applyGlass(loadGlass());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
