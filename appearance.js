const appearanceMedia = window.matchMedia?.("(prefers-color-scheme: dark)");
function applyAppearance() {
  const scheme = ["alpine", "cornflower"].includes(localStorage.scheme)
    ? localStorage.scheme
    : "botanical";
  // Keep the existing browser key for previously selected light and dark modes.
  const mode = ["light", "dark"].includes(localStorage.theme)
    ? localStorage.theme
    : "auto";
  document.body.classList.toggle("cornflower", scheme === "cornflower");
  document.body.classList.toggle("alpine", scheme === "alpine");
  document.body.classList.toggle(
    "dark",
    mode === "auto" ? !!appearanceMedia?.matches : mode === "dark",
  );
  if (document.getElementById("schemeChoice")) {
    document.getElementById("schemeChoice").value = scheme;
    document.getElementById("appearanceChoice").value = mode;
  }
}
applyAppearance();
appearanceMedia?.addEventListener("change", applyAppearance);
window.addEventListener("storage", applyAppearance);
