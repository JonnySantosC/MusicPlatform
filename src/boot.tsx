import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { language } from "./i18n";
import "./android";

document.documentElement.lang = language();
window.MonkeyAndroid?.setLanguage?.(language());
// An iPhone or a computer reads the app's name and shortcuts from here.
if (language() === "es") document.querySelector('link[rel="manifest"]')?.setAttribute("href", "/manifest.es.json");

// A picture that cannot be fetched (no signal, or gone) shows Monkey Music's own icon
// instead of a broken one. Once: if the icon fails too, it is left alone.
document.addEventListener(
  "error",
  (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.getAttribute("src") !== "/icon-512.png") img.src = "/icon-512.png";
  },
  true
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
