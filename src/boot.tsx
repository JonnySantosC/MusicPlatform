import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

// A picture that cannot be fetched (no signal, or gone) shows Aura's own icon
// instead of a broken one. Once: if the icon fails too, it is left alone.
document.addEventListener(
  "error",
  (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.getAttribute("src") !== "/icon.svg") img.src = "/icon.svg";
  },
  true
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
