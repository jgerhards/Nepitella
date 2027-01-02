if (typeof translations !== "undefined")
  Object.assign(translations, {
    "Backup service unavailable or busy. Nothing was reset.":
      "Backup-Dienst nicht verfügbar oder beschäftigt. Nichts wurde zurückgesetzt.",
    "Demo data reset, but backup deletion could not be verified. Check the backup service.":
      "Demodaten zurückgesetzt. Löschen der Backups konnte nicht bestätigt werden. Bitte Backup-Dienst prüfen.",
    "Reset all": "Alles zurücksetzen",
    "Reset all? This deletes all local backups, recipes, drafts, photos, templates, dictionaries and other accounts.":
      "Alles zurücksetzen? Alle lokalen Backups, Rezepte, Entwürfe, Fotos, Vorlagen, Wörterbücher und anderen Konten werden gelöscht.",
    "Backups will also be lost. This cannot be undone. Only the initial admin account and built-in interface languages remain. Continue?":
      "Auch die Backups gehen verloren. Dies kann nicht rückgängig gemacht werden. Nur das ursprüngliche Administratorkonto und die integrierten Sprachen bleiben erhalten. Fortfahren?",
    "Type reset to confirm.": "Zur Bestätigung reset eingeben.",
    "Reset expired. Start again.":
      "Bestätigung abgelaufen. Bitte erneut beginnen.",
  });
window.cookbookTools = {
  actions: { resetDemo },
  section(state, btn, translate) {
    return state.canReset
      ? "<section><h2>Demo</h2>" +
          btn(translate("Reset all"), "resetDemo") +
          "</section>"
      : "";
  },
};
async function resetDemo() {
  if (!state.canReset) return;
  if (
    !(await ask(
      translate(
        "Reset all? This deletes all local backups, recipes, drafts, photos, templates, dictionaries and other accounts.",
      ),
    ))
  )
    return;
  const first = await post("demo_reset", { stage: "first" });
  if (
    !(await ask(
      translate(
        "Backups will also be lost. This cannot be undone. Only the initial admin account and built-in interface languages remain. Continue?",
      ),
    ))
  )
    return;
  const second = await post("demo_reset", {
    stage: "second",
    token: first.token,
  });
  formDialog(
    "Reset all",
    input("resetWord", translate("Type reset to confirm.")),
    "Reset all",
    async () => {
      const confirmation = val("resetWord");
      if (confirmation !== "reset") throw Error("Type reset to confirm.");
      await post("demo_reset", {
        stage: "finish",
        token: second.token,
        confirmation,
      });
      localStorage.removeItem("sound");
      localStorage.removeItem("timers");
      localStorage.removeItem("split");
      location.reload();
    },
  );
}
