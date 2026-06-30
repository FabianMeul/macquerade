import * as React from "react";
import { createRoot } from "react-dom/client";
import "./preview.css";

// Imported completely unmodified from the real plugin source. Vite's
// alias config (vite.config.ts) redirects its "./api" and "@decky/ui"
// imports to harness-local mocks before this file ever runs.
import plugin from "../../src/index";

function App() {
  // plugin is definePlugin's return value: a zero-arg function that
  // returns the { name, content, icon, titleView } descriptor.
  const descriptor = plugin();

  return (
    <>
      <div className="preview-banner">
        ⚠️ UI logic/structure preview only — NOT real Steam Deck styling.
        See harness/README.md for why.
      </div>
      <div className="qam-frame">{descriptor.content}</div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
