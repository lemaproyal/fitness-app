/**
 * Eigenes Startmodul, damit schon der erste Aufruf über den alten v22-Cache
 * den Wechsel erkennt, selbst wenn app.js noch aus v22 stammt.
 */
import { zustand } from "./speicher.js";
import { amPC } from "./heimnetz.js";

if (!amPC && "serviceWorker" in navigator) {
  let bisher = navigator.serviceWorker.controller;
  let ausstehend = false;
  let timer;

  function einplanen() {
    if (!ausstehend) return;
    clearTimeout(timer);
    timer = setTimeout(uebernehmen, 350);
  }

  async function uebernehmen() {
    // Beim Verlassen eines Feldes kann noch eine Speicherung anlaufen.
    // Auch ein schon eingetippter, noch nicht hinzugefügter Name bleibt stehen.
    const sicherung = zustand.letzteSicherung;
    try { await sicherung; } catch { return; }
    if (sicherung !== zustand.letzteSicherung) return einplanen();
    if (!ausstehend || document.hidden ||
        document.querySelector("input:focus, select:focus, dialog[open]") ||
        document.getElementById("ausdauer-wahl")?.value.trim()) return;
    ausstehend = false;
    location.reload();
  }

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const aktiv = navigator.serviceWorker.controller;
    // Beim allerersten Installieren läuft die neue Seite bereits.
    if (bisher && aktiv && bisher !== aktiv) {
      ausstehend = true;
      einplanen();
    }
    bisher = aktiv;
  });
  for (const ereignis of ["visibilitychange", "focusout", "close", "click", "input", "keydown"]) {
    document.addEventListener(ereignis, einplanen, true);
  }
}
