const el = (id) => document.getElementById(id),
  app = el("app"),
  val = (id) => el(id)?.value || "",
  lines = (text) => (text || "").split("\n").filter((x) => x.trim()),
  esc = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
const btn = (label, fn, primary = false) =>
  '<button class="' +
  (primary ? "primary" : "") +
  '" data-action="' +
  esc(fn) +
  '">' +
  esc(label) +
  "</button>";
// Data attributes identify a fixed set of commands. No code is parsed from markup.
function runButton(button) {
  const [key, arg, flag, slot] = button.dataset.action.split(":");
  const direct = {
    dictionary,
    ingredientDictionary,
    tagDictionary,
    categories,
    accounts,
    backups,
    languages,
    edit,
    templates,
    resetDemo,
    management,
    addLanguage,
    account,
    addField,
    library,
    showPrompt,
    saveFormat,
    toggleLayout,
    historyList,
    addIngredient,
    validate,
    exitEditor,
    cancelExit,
    savePrefs,
    exportResults: () => download(results),
    closeAccount: () => el("account").replaceChildren(),
    newTemplate: () => openTemplate(""),
    copyPrompt: () => copyPrompt(val("form")),
    saveDraft: () => save(false),
    publish: () => save(true),
    exportDraft: () => download(documentData()),
    keepDraft: () => finishExit(true),
    discardDraft: () => finishExit(false),
    newList: () => listDialog("create_list"),
    awake: () => awake(button),
    copyRecipe: () => copyRecipe(current),
    exportRecipe: () => download(current),
    previousStep: () => guide(Math.max(0, step - 1)),
    endGuide: () => guide(-1),
    nextStep: () => guide(step + 1),
    undo: () => restoreEdit(-1),
    redo: () => restoreEdit(1),
    cook: () => guide(el("guided").hidden ? 0 : -1),
  };
  if (arg === undefined && Object.hasOwn(direct, key)) return direct[key]();
  if (key === "focus" && /^(title|ingredients|base|section\d+)$/.test(arg))
    return (arg.startsWith("section") ? writingTarget(arg) : el(arg))?.focus();
  if (key === "insertTimer" && /^section\d+$/.test(arg))
    return insertTimer(arg);
  if (!/^\d{1,15}$/.test(arg)) return;
  if (key === "timer" && /^\d+$/.test(flag) && /^\d+$/.test(slot))
    return timer(+arg, +flag, +slot);
  const numbered = {
    templates,
    saveIngredient,
    ingredientDictionary,
    dictionary,
    changeTerm,
    account,
    saveAccount,
    deleteTemplate,
    edit,
    read,
    deleteDraft,
  };
  if (Object.hasOwn(numbered, key))
    return flag === "true" ? numbered[key](+arg, true) : numbered[key](+arg);
}
document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action],[data-format],.fieldInfo");
  if (!target) return;
  if (target.matches(".fieldInfo")) return showFieldInfo(target);
  if (target.dataset.format)
    return formatSelection(
      writingTarget(target.dataset.target),
      target.dataset.format,
    );
  return runButton(target);
});
document.addEventListener("mousedown", (e) => {
  if (e.target.closest("[data-format]")) e.preventDefault();
});
for (const type of ["focusin", "mouseover", "focusout", "mouseout", "keydown"])
  document.addEventListener(type, (e) => {
    if (!e.target.matches?.(".fieldInfo")) return;
    if (type === "focusin" || type === "mouseover") showFieldInfo(e.target);
    else if (type !== "keydown" || e.key === "Escape") hideFieldInfo();
  });
document.addEventListener("change", (e) => {
  if (e.target.id === "templateChoice") openTemplate(e.target.value);
});
el("homeButton")?.addEventListener("click", () => landing());
el("alert")?.addEventListener("click", (e) => {
  e.currentTarget.textContent = "";
});
const input = (id, label, value = "", type = "text") =>
  "<label>" +
  esc(label) +
  '<input id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '"></label>';
const area = (id, label, value = "") =>
  "<label>" +
  esc(label) +
  '<textarea id="' +
  id +
  '">' +
  esc(value) +
  "</textarea></label>";
const check = (id, label, on) =>
  '<label><input id="' +
  id +
  '" type=checkbox ' +
  (on ? "checked" : "") +
  "> " +
  esc(label) +
  "</label>";
const yes = (id) => (el(id).checked ? "yes" : "no");
const styles = {
  b: { marker: "**", tag: "strong", label: "Bold" },
  i: { marker: "__", tag: "em", label: "Italic" },
  u: { marker: "++", tag: "u", label: "Underline" },
  s: { marker: "~~", tag: "s", label: "Strikethrough" },
};
function renderText(value, editingMode = false) {
  let html = esc(value);
  for (const { marker, tag } of Object.values(styles)) {
    const delimiter = marker.replace(/[+*]/g, "\\$&");
    const pattern = new RegExp(
      "(?<!\\\\)" + delimiter + "([^\\n]+?)(?<!\\\\)" + delimiter,
      "g",
    );
    const edge = editingMode ? "<span>" + marker + "</span>" : "";
    html = html.replace(
      pattern,
      (_, content) =>
        edge + "<" + tag + ">" + content + "</" + tag + ">" + edge,
    );
  }
  if (editingMode) return html;
  return html
    .replace(/\\(\*\*|__|\+\+|~~)/g, "$1")
    .replace(
      /!\[photo\]\(([0-9a-f-]{36})\)|https?:\/\/[^\s<]+/g,
      (match, id) =>
        id
          ? '<img class="inlinePhoto" alt="' +
            translate("Recipe photo") +
            '" src="/inline/' +
            id +
            '/">'
          : '<a rel="noopener noreferrer" target="_blank" href="' +
            match +
            '">' +
            match +
            "</a>",
    );
}
const fmt = (value) => renderText(value);
function formatBar(id) {
  const buttons = Object.entries(styles)
    .map(([key, style]) => {
      const label = translate(style.label);
      return (
        '<button type="button" aria-label="' +
        label +
        '" title="' +
        label +
        '" data-format="' +
        key +
        '" data-target="' +
        esc(id) +
        '"><' +
        style.tag +
        ">" +
        key.toUpperCase() +
        "</" +
        style.tag +
        "></button>"
      );
    })
    .join("");
  return (
    '<div class="formatBar" role="group" aria-label="' +
    translate("Text formatting") +
    '">' +
    buttons +
    "</div>"
  );
}
function formatSelection(field, key) {
  const { marker } = styles[key];
  const { value, selectionStart: start, selectionEnd: end } = field;
  const selected = value.slice(start, end);
  const surrounded =
    start >= 2 &&
    value.slice(start - 2, start) === marker &&
    value.slice(end, end + 2) === marker;
  const wrapped =
    selected.length >= 4 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker);
  field.focus();
  if (start === end && !surrounded) {
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const before = value.slice(lineStart, start).split(marker);
    const next = value.indexOf(marker, end);
    if (
      before.length % 2 === 0 &&
      next >= end &&
      !value.slice(end, next).includes("\n")
    ) {
      field.setSelectionRange(next + 2, next + 2);
      return;
    }
  }
  if (surrounded) {
    field.setRangeText(selected, start - 2, end + 2, "select");
  } else if (wrapped) {
    field.setRangeText(selected.slice(2, -2), start, end, "select");
  } else {
    const result = selected
      .split("\n")
      .map((line) => (line || !selected ? marker + line + marker : ""))
      .join("\n");
    field.setRangeText(result, start, end, "end");
    field.setSelectionRange(start + 2, start + result.length - 2);
  }
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
function fieldTitle(row) {
  const message = [types[row.type], row.description]
    .filter(Boolean)
    .join(" · ");
  return (
    esc(row.name) +
    ' <button type="button" class="fieldInfo" aria-label="' +
    esc(message) +
    '">i</button>'
  );
}
function hideFieldInfo() {
  el("fieldHelp")?.remove();
}
function showFieldInfo(button) {
  hideFieldInfo();
  const tip = document.createElement("div");
  tip.id = "fieldHelp";
  tip.setAttribute("role", "tooltip");
  tip.textContent = button.getAttribute("aria-label");
  document.body.append(tip);
  const bounds = button.getBoundingClientRect();
  tip.style.left =
    Math.max(8, Math.min(innerWidth - tip.offsetWidth - 12, bounds.left - 10)) +
    "px";
  tip.style.top =
    (bounds.bottom + tip.offsetHeight + 12 < innerHeight
      ? bounds.bottom + 6
      : Math.max(8, bounds.top - tip.offsetHeight - 6)) + "px";
}
window.addEventListener("scroll", hideFieldInfo, true);
window.addEventListener("resize", hideFieldInfo);
let state,
  current,
  dirty = false,
  editing = false,
  saving = false,
  autosave,
  step = 0,
  lock;
async function post(action, fields = {}, retry = true) {
  const form = new FormData();
  form.set("action", action);
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const button = [
    "account",
    "backup_schedule",
    "add_language",
    "format",
    "delete_template",
    "catalog",
    "delete_draft",
    "timer",
    "start_timer",
    "stop_timer",
  ].includes(action)
    ? document.activeElement?.closest("button")
    : null;
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
  }
  let res;
  try {
    res = await fetch("/api/", {
      method: "POST",
      headers: {
        "X-CSRFToken": document.querySelector("[name=csrfmiddlewaretoken]")
          .value,
      },
      body: form,
    });
  } finally {
    if (button) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  }
  if (res.redirected) {
    location.reload();
    throw Error(translate("Sign in again"));
  }
  if (res.status === 428 && retry) {
    if (await verifySecurity()) return post(action, fields, false);
    throw Error(translate("Verification cancelled"));
  }
  if (!res.ok)
    throw Error(
      [400, 409].includes(res.status)
        ? await res.text()
        : "Request failed (" + res.status + ")",
    );
  const result = await res.json();
  if (
    [
      "account",
      "format",
      "add_language",
      "language",
      "delete_template",
      "catalog",
      "delete_draft",
    ].includes(action)
  )
    feedback("Changes saved");
  return result;
}
let errorTimeout;
function feedback(message) {
  showError(message, true);
}
function showError(message, success = false) {
  el("alert").setAttribute("role", "status");
  el("alert").classList.toggle("success", success);
  el("alert").classList.toggle("saved", success && message === "Changes saved");
  clearTimeout(errorTimeout);
  el("alert").textContent = translate(message);
  errorTimeout = setTimeout(() => (el("alert").textContent = ""), 3800);
}
window.onunhandledrejection = (e) => showError(e.reason.message);
window.onbeforeunload = (e) => {
  if (
    dirty ||
    saving ||
    uploads ||
    el("templateEditor")?.inert ||
    templateChanged() ||
    el("promptDraft")?.value !== el("promptDraft")?.defaultValue ||
    preferencesChanged() ||
    pendingPreferences
  )
    e.preventDefault();
};
const routes = {
  library,
  templates,
  management,
  backups,
  languages,
  accounts,
  edit,
  read,
  preferences,
  dictionary,
  ingredientDictionary,
  categories,
  tagDictionary,
};
// URLs identify screens. Search terms, filters and cooking position stay
// in the browser history entry, never in the request path.
const screenPaths = {
  management: "/management/",
  backups: "/management/backups/",
  accounts: "/management/accounts/",
  languages: "/management/languages/",
  categories: "/management/categories/",
  tagDictionary: "/management/dictionaries/tags/",
  dictionary: "/management/dictionaries/amounts/",
  ingredientDictionary: "/management/dictionaries/ingredients/",
  preferences: "/preferences/",
};
const personalLists = { favorites: "Favorites", "to-try": "To try" };
function listEntries() {
  return [
    ["favorites", translate("Favorites")],
    ...(state.lists && !Object.hasOwn(state.lists, "to-try")
      ? []
      : [["to-try", state.listNames?.["to-try"] ?? translate("To try")]]),
    ...Object.entries(state.listNames || {})
      .filter(([key]) => key !== "to-try")
      .sort((a, b) => a[1].localeCompare(b[1], state.language)),
  ];
}
function isList(mode) {
  return (
    Object.hasOwn(personalLists, mode) || /^list-[1-9]\d{0,14}$/.test(mode)
  );
}
const libraryPaths = {
  "/lists/manage/": [false, false, "listManager"],
  "/lists/favorites/": [false, false, "favorites"],
  "/lists/to-try/": [false, false, "to-try"],
  "/": [false, true],
  "/recipes/": [],
  "/drafts/": [true],
  "/templates/": [false, false, "templates"],
  "/search/": [false, false, "all"],
};
function screenPath({ name, args }) {
  const [id, start, mode] = args;
  if (name === "library") {
    if (start) return "/";
    if (id) return "/drafts/";
    if (mode === "listManager") return "/lists/manage/";
    if (isList(mode)) return "/lists/" + mode + "/";
    if (mode === "all") return "/search/";
    return ["templates", "templateSearch"].includes(mode)
      ? "/templates/"
      : "/recipes/";
  }
  if (name === "read") return "/recipes/" + id + "/";
  if (name === "edit" || name === "templates") {
    const base = name === "edit" ? "/recipes/" : "/templates/";
    return base + (id ? id + "/edit/" : "new/");
  }
  return screenPaths[name];
}
function routeFor(path) {
  const custom = path.match(/^\/lists\/(list-[1-9]\d{0,14})\/$/);
  if (custom) return { name: "library", args: [false, false, custom[1]] };
  if (Object.hasOwn(libraryPaths, path))
    return { name: "library", args: libraryPaths[path] };
  for (const [name, url] of Object.entries(screenPaths))
    if (path === url) return { name, args: [] };
  const match = path.match(
    /^\/(recipes|templates)\/(new|[1-9]\d{0,14})(\/edit)?\/$/,
  );
  if (match) {
    const [, type, key, editing] = match;
    const name =
      type === "templates"
        ? "templates"
        : editing || key === "new"
          ? "edit"
          : "read";
    return { name, args: key === "new" ? [] : [Number(key)] };
  }
  return { name: "library", args: [false, true] };
}
function canOpen({ name, args }) {
  if (name === "management")
    return state.staff && (state.manager || state.manageLanguages);
  if (name === "backups")
    return state.staff && Number.isInteger(state.backupHour);
  if (name === "languages") return state.staff && state.manageLanguages;
  if (
    [
      "accounts",
      "categories",
      "tagDictionary",
      "dictionary",
      "ingredientDictionary",
    ].includes(name)
  )
    return state.staff && state.manager;
  const [id, , mode] = args;
  if (name === "library")
    return (
      state.staff || (!id && !["templates", "templateSearch"].includes(mode))
    );
  if (name === "templates")
    return (
      state.staff &&
      (!id || state.formats.some((f) => f.id === id && f.current))
    );
  if (name === "edit") return state.staff && (!id || !!find(id));
  if (name === "read") return !!find(id);
  return name === "preferences";
}
function replacePage() {
  history.replaceState(page, "", screenPath(page));
}
function restoreScreen(entry) {
  const path = location.pathname;
  const sameUser = entry?.uid === state.uid;
  const matches =
    sameUser &&
    entry &&
    Object.hasOwn(routes, entry.name) &&
    Array.isArray(entry.args) &&
    screenPath(entry) === path;
  const next = matches ? entry : routeFor(path);
  page = canOpen(next) ? next : { name: "library", args: [] };
  page.index = Number.isInteger(entry?.index) ? entry.index : 0;
  page.uid = state.uid;
  replacePage();
  markNavigation();
  replaying = true;
  try {
    return routes[page.name](...page.args);
  } finally {
    replaying = false;
  }
}
async function startApp() {
  state = await post("load");
  restoreTimers(state);
  renderNavigation();
  initialLoad = true;
  try {
    await restoreScreen(history.state);
  } finally {
    initialLoad = false;
  }
}
let initialLoad = false;
let page = null,
  replaying = false,
  returning = false;
// Keep the viewport when an action redraws the current screen.
async function redraw(view) {
  const y = window.scrollY,
    x = window.scrollX;
  await view();
  if (window.scrollY !== y || window.scrollX !== x)
    window.scrollTo({ left: x, top: y, behavior: "instant" });
}
async function navigate(name, ...args) {
  if (replaying) {
    return true;
  }
  if (!(await leave())) return false;
  const same =
    page?.name === name && JSON.stringify(page.args) === JSON.stringify(args);
  if (!same) {
    const index = page ? page.index + 1 : 0;
    page = { name, args, index, uid: state?.uid };
    history[index ? "pushState" : "replaceState"](page, "", screenPath(page));
  }

  markNavigation();
  return true;
}
window.addEventListener("popstate", async (e) => {
  if (returning) {
    returning = false;
    return;
  }
  const next = e.state;
  if (!page || !next || !Object.hasOwn(routes, next.name)) return;
  if (!state) return;
  const previous = page;
  if (!(await leave())) {
    returning = true;
    history.go(previous.index - next.index);
    return;
  }
  await restoreScreen(next);
});
async function ask(message) {
  return (await askChoice(message)) === "yes";
}
function askChoice(
  message,
  action = "Confirm",
  discard = false,
  cancelLabel = "Cancel",
) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirmation";
    dialog.setAttribute("aria-label", message);
    dialog.innerHTML =
      '<form method="dialog"><p></p><div class=row><button value="cancel" autofocus>' +
      esc(translate(cancelLabel)) +
      "</button>" +
      (discard
        ? '<button value="discard">' +
          esc(translate("Leave anyway")) +
          "</button>"
        : "") +
      '<button class=primary value="yes">' +
      esc(translate(action)) +
      "</button></div></form>";
    dialog.querySelector("p").textContent = message;
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue);
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
async function leave() {
  if (
    uploads ||
    saving ||
    el("templateEditor")?.inert ||
    document.querySelector("dialog[open]")
  )
    return false;
  if (el("interfaceLanguage") && !(await leavePreferences())) return false;
  if (dirty || templateChanged()) {
    clearTimeout(autosave);
    if (!(await ask(translate("Discard unsaved changes?")))) {
      if (dirty) autosave = setTimeout(() => save(false), 4000);
      return false;
    }
  }
  clearTimeout(autosave);
  hideFieldInfo();
  dismissAmount();
  edits = [];
  editIndex = -1;
  typingField = null;
  currentCover = savedCover = originalCover = null;
  editing = dirty = false;
  app.oninput = null;
  app.onkeydown = null;
  lock?.release();
  return true;
}
function download(data, name = "nepitella.json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const find = (id) => state.rows.find((x) => x.id === id);
function managementLinks(dropdown = false) {
  const links =
    btn(translate("Amounts"), "dictionary") +
    btn(translate("Ingredients"), "ingredientDictionary") +
    btn(translate("Tags"), "tagDictionary");
  const dictionaries = dropdown
    ? '<div class=dictGroup><button class=dictToggle aria-expanded="false" aria-controls="dictChoices">' +
      translate("Dictionaries") +
      ' <span aria-hidden="true">▸</span></button><div class=dictOptions id=dictChoices hidden><button class=dictBack>← ' +
      translate("Back") +
      "</button>" +
      links +
      "</div></div>"
    : "<section><h2>" +
      translate("Dictionaries") +
      "</h2><div class=row>" +
      links +
      "</div></section>";
  const general =
    (state.manager
      ? btn(translate("Categories"), "categories") +
        btn(translate("Accounts"), "accounts")
      : "") +
    (Number.isInteger(state.backupHour)
      ? btn(translate("Backups"), "backups")
      : "") +
    (state.manageLanguages ? btn(translate("Languages"), "languages") : "");
  return (
    (dropdown
      ? general
      : "<section><h2>" +
        translate("General") +
        "</h2><div class=row>" +
        general +
        "</div></section>") + (state.manager ? dictionaries : "")
  );
}
function markNavigation() {
  if (!page) return;
  const { name, args } = page;
  let section = "manage";
  if (name === "library") {
    const [drafts, start, mode] = args;
    section =
      mode === "listManager" || isList(mode)
        ? "lists"
        : start || mode === "all"
          ? null
          : drafts
            ? "drafts"
            : ["templates", "templateSearch"].includes(mode)
              ? "templates"
              : "recipes";
  } else if (name === "preferences" || name === "templates") section = name;
  else if (name === "edit" || name === "read")
    section = args[0] && find(args[0])?.draft ? "drafts" : "recipes";
  const nav = el("nav");
  nav.querySelector("[aria-current]")?.removeAttribute("aria-current");
  const gear = el("accountMenu")?.querySelector(".manageToggle");
  if (gear) {
    gear.removeAttribute("aria-current");
    if (section === "preferences") gear.setAttribute("aria-current", "page");
  }
  if (section && section !== "preferences")
    nav
      .querySelector('[aria-controls="' + section + 'Choices"]')
      ?.setAttribute("aria-current", "page");
}
function verifySecurity(generate = false) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirmation";
    dialog.innerHTML =
      "<form><h2>" +
      translate(generate ? "Replace recovery codes" : "Verify your identity") +
      "</h2>" +
      (generate
        ? "<p>" +
          translate(
            "This replaces all previous codes. Save the new codes separately.",
          ) +
          "</p>"
        : "") +
      "<label>" +
      translate("Current password") +
      "<input type=password required autocomplete=current-password></label><label>" +
      translate("Authenticator code") +
      '<input pattern="[0-9]{6}" required autocomplete=one-time-code inputmode=numeric></label><p role=alert></p><button type=button>' +
      translate("Cancel") +
      "</button><button class=primary>" +
      translate("Confirm") +
      "</button></form>";
    document.body.append(dialog);
    dialog.onclose = () => {
      dialog.remove();
      resolve(false);
    };
    dialog.querySelector("button").onclick = () => dialog.close();
    const form = dialog.querySelector("form");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const submit = form.querySelector(".primary");
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const result = await post(generate ? "recovery_codes" : "reauth", {
          current: form.elements[0].value,
          code: form.elements[1].value,
        });
        if (!dialog.open) return;
        if (generate) {
          form.replaceChildren();
          const block = document.createElement("pre");
          block.style.whiteSpace = "pre-wrap";
          block.style.overflowWrap = "anywhere";
          block.textContent = result.codes.join("\n");
          const close = document.createElement("button");
          close.type = "button";
          close.textContent = translate("Close");
          close.onclick = () => dialog.close();
          form.append(
            translate("Save these codes now. They will only appear once."),
            block,
            close,
          );
        } else {
          resolve(true);
          dialog.close();
        }
      } catch (err) {
        form.querySelector("[role=alert]").textContent = translate(err.message);
      } finally {
        submit.disabled = false;
      }
    };
    dialog.showModal();
  });
}
async function activeSessions() {
  const result = await post("sessions");
  const dialog = document.createElement("dialog");
  dialog.className = "confirmation";
  dialog.innerHTML =
    "<h2>" +
    translate("Active sessions") +
    "</h2><p>" +
    translate("Last active") +
    "</p>";
  for (const row of result.sessions) {
    const line = document.createElement("p");
    line.textContent = new Date(row.active * 1000).toLocaleString() + " ";
    if (row.current) line.append(translate("This session"));
    else {
      const button = document.createElement("button");
      button.textContent = translate("Sign out");
      button.onclick = async () => {
        await post("revoke_session", { id: row.id });
        line.remove();
      };
      line.append(button);
    }
    dialog.append(line);
  }
  const close = document.createElement("button");
  close.textContent = translate("Close");
  close.onclick = () => dialog.close();
  dialog.append(close);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
function securityDialog(enroll = false) {
  const dialog = document.createElement("dialog");
  dialog.className = "confirmation";
  const title = enroll ? "Set up authenticator" : "Change password";
  const field = (id, label, auto) =>
    "<label>" +
    translate(label) +
    '<input required id="' +
    id +
    '" autocomplete="' +
    auto +
    '" ' +
    (auto === "one-time-code"
      ? 'inputmode="numeric" pattern="[0-9]{6}"'
      : 'type="password"') +
    "></label>";
  dialog.innerHTML =
    '<form><h2 id="securityTitle">' +
    translate(title) +
    "</h2>" +
    field("securityCurrent", "Current password", "current-password") +
    (enroll
      ? '<div id="securityQR"></div>'
      : "<p>" +
        translate(
          state.hasAuthenticator
            ? "8–256 characters with 2FA."
            : "15–256 characters without 2FA.",
        ) +
        " " +
        translate("Use an uncommon passphrase. Other sessions will end.") +
        "</p>" +
        field("securityNew", "New password", "new-password") +
        field("securityConfirm", "Confirm password", "new-password") +
        (state.hasAuthenticator
          ? field("securityCode", "Authenticator code", "one-time-code")
          : "")) +
    '<p role="alert"></p><button type="button">' +
    translate("Cancel") +
    '</button><button class="primary" type="submit">' +
    translate(enroll ? "Show QR code" : "Change password") +
    "</button></form>";
  dialog.setAttribute("aria-labelledby", "securityTitle");
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  const form = dialog.querySelector("form"),
    submit = form.querySelector("[type=submit]"),
    error = form.querySelector("[role=alert]");
  form.querySelector("[type=button]").onclick = () => dialog.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    error.textContent = "";
    try {
      const begin = enroll && !el("securityCode");
      const result = await post(
        enroll
          ? begin
            ? "begin_authenticator"
            : "confirm_authenticator"
          : "change_password",
        {
          current: val("securityCurrent"),
          new: val("securityNew"),
          confirm: val("securityConfirm"),
          code: val("securityCode"),
        },
      );
      if (begin) {
        if (!dialog.open) return;
        const box = el("securityQR");
        box.innerHTML =
          "<p>" +
          translate(
            "Scan or enter this key in your authenticator within five minutes. Other sessions will end.",
          ) +
          '</p><img width="200" alt="QR"><p class=wrapKey></p>' +
          field("securityCode", "Authenticator code", "one-time-code");
        box.querySelector("img").src = "data:image/png;base64," + result.qr;
        box.querySelector("p:last-of-type").textContent = result.manual;
        submit.textContent = translate("Activate");
        el("securityCode").focus();
        return;
      }
      if (enroll) {
        state.hasAuthenticator = true;
        renderNavigation();
      }
      dialog.close();
      feedback("Changes saved");
    } catch (err) {
      error.textContent = translate(
        err.message === "Request failed (429)"
          ? "Try again in five minutes"
          : err.message,
      );
    } finally {
      submit.disabled = false;
    }
  };
  dialog.showModal();
}
function showIdentity() {
  const label = el("signedIn");
  if (!label) return;
  const name = document.createElement("bdi");
  name.textContent = state.displayName?.trim() || label.dataset.username;
  name.title = name.textContent;
  label.replaceChildren(translate("Logged in as"), name);
}
function renderNavigation() {
  showIdentity();
  const nav = el("nav");
  nav.replaceChildren();
  function menu(key, label, view, actions) {
    const container = document.createElement("div");
    container.className = "manageMenu";
    container.innerHTML =
      '<button class=manageToggle aria-expanded="false" aria-controls="' +
      key +
      'Choices">' +
      esc(translate(label)) +
      '</button><div class=manageOptions id="' +
      key +
      'Choices" hidden></div>';
    if (key === "account") {
      el("accountMenu").replaceChildren(container);
      const toggle = container.querySelector("button");
      toggle.setAttribute("aria-label", translate("Settings"));
      toggle.title = translate("Settings");
      toggle.innerHTML =
        '<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><circle cx="12" cy="12" r="3.3"/><path d="M10 2h4l.6 2.7 2 .9 2.5-1.3 2.6 3.6-2 2.1v4l2 2.1-2.6 3.6-2.5-1.3-2 .9L14 22h-4l-.6-2.7-2-.9-2.5 1.3-2.6-3.6 2-2.1v-4l-2-2.1 2.6-3.6 2.5 1.3 2-.9Z"/></svg>';
    } else nav.append(container);
    const panel = el(key + "Choices");
    for (const [title, action] of actions) {
      const button = document.createElement("button");
      if (title === "Search") {
        const form = document.createElement("form"),
          field = document.createElement("input");
        form.className = "menuSearch";
        form.setAttribute("role", "search");
        field.type = "search";
        field.enterKeyHint = "search";
        field.placeholder = translate("Search " + key);
        field.setAttribute("aria-label", field.placeholder);
        button.type = "submit";
        button.setAttribute("aria-label", field.placeholder);
        button.innerHTML = el("globalSearch").querySelector("button").innerHTML;
        form.append(field, button);
        form.onsubmit = (event) => {
          event.preventDefault();
          closeMenus();
          action(field.value.trim());
        };
        panel.prepend(form);
        continue;
      }
      button.textContent = translate(title);
      button.onclick = action;
      panel.append(button);
    }
    if (key === "manage")
      panel.insertAdjacentHTML("beforeend", managementLinks(true));
    if (key === "lists") {
      panel.insertAdjacentHTML(
        "beforeend",
        '<div class=dictGroup><button class=dictToggle aria-expanded="false" aria-controls="viewLists">' +
          translate("View") +
          ' <span aria-hidden="true">▸</span></button><div class=dictOptions id=viewLists hidden><button class=dictBack>← ' +
          translate("Back") +
          "</button></div></div>",
      );
      for (const [id, title] of listEntries()) {
        const link = document.createElement("button");
        link.textContent = title;
        link.onclick = () => library(false, false, id);
        el("viewLists").append(link);
      }
    }
    bindHeaderMenu(container, view);
  }
  if (state.staff && (state.manager || state.manageLanguages))
    menu("manage", "Management", management, []);
  const recipes = () => library();
  menu("recipes", "Recipes", recipes, [
    ["View all", recipes],
    ["Search", (term) => library(false, false, "search", term)],
    ...(state.staff ? [["Create new", () => edit()]] : []),
  ]);
  const manageLists = () => library(false, false, "listManager");
  menu("lists", "Lists", manageLists, [
    ["Manage", manageLists],
    ["Add new", () => listDialog("create_list")],
  ]);
  if (state.staff) {
    const drafts = () => library(true);
    menu("drafts", "Drafts", drafts, [
      ["View all", drafts],
      ["Search", (term) => library(true, false, "search", term)],
    ]);
    const formats = () => library(false, false, "templates");
    menu("templates", "Templates", formats, [
      ["View all", formats],
      ["Search", (term) => library(false, false, "templateSearch", term)],
      ["Create new", () => templates()],
    ]);
  }
  menu("account", "Settings", null, [
    ["Preferences", preferences],
    ["Change password", () => securityDialog()],
    ...(state.hasAuthenticator
      ? []
      : [["Set up authenticator", () => securityDialog(true)]]),
    ["Active sessions", activeSessions],
    ...(state.hasAuthenticator
      ? [["Replace recovery codes", () => verifySecurity(true)]]
      : []),
    ["Sign out", signOut],
  ]);
  markNavigation();
  const field = el("headerQuery");
  field.placeholder = translate(
    state.staff ? "Search recipes, drafts and templates" : "Search recipes",
  );
  field.setAttribute("aria-label", field.placeholder);
  field.title = field.placeholder;
  field.placeholder = translate("Search") + "…";
  el("globalSearch")
    .querySelector("button")
    .setAttribute("aria-label", translate("Search"));
  field.oninput = () => {
    if (page?.name === "library" && page.args[2] === "all" && el("resultCount"))
      app.oninput?.();
  };
  el("globalSearch").onsubmit = (e) => {
    e.preventDefault();
    closeMenus();
    if (page?.name === "library" && page.args[2] === "all" && el("resultCount"))
      app.oninput?.();
    else library(false, false, "all", field.value.trim());
  };
}
function closeMenus(except) {
  document.querySelectorAll(".manageMenu").forEach((menu) => {
    if (menu !== except) menu.closeMenu?.();
  });
}
function bindHeaderMenu(menu, view) {
  const toggle = menu.querySelector(".manageToggle"),
    panel = menu.querySelector(".manageOptions");
  const group = panel.querySelector(".dictGroup"),
    dict = group?.querySelector(".dictOptions"),
    trigger = group?.querySelector(".dictToggle");
  function dictionaries(open) {
    if (!group) return;
    trigger.setAttribute("aria-expanded", String(open));
    dict.hidden = !open;
    panel.classList.remove("drill");
    if (!open) return;
    const box = group.getBoundingClientRect();
    const width = dict.offsetWidth;
    const right = box.right + width <= innerWidth - 8;
    const drill = innerWidth <= 600 || (!right && box.left < width + 8);
    panel.classList.toggle("drill", drill);
    dict.classList.toggle("toLeft", !right && !drill);
    dict.style.top = drill
      ? ""
      : Math.min(0, innerHeight - 8 - box.top - dict.offsetHeight) + "px";
  }
  function show(open, touch = false) {
    if (!open) delete menu.dataset.pinned;
    if (panel.id === "manageChoices") {
      panel.querySelector(".mobileOverview")?.remove();
      if (open && touch) {
        const overview = document.createElement("button");
        overview.className = "mobileOverview";
        overview.textContent = translate("Management overview");
        overview.onclick = view;
        panel.prepend(overview);
      }
    }
    toggle.setAttribute("aria-expanded", String(open));
    panel.hidden = !open;
    dictionaries(false);
    if (!open) return;
    closeMenus(menu);
    const box = menu.getBoundingClientRect();
    if (
      !["accountChoices", "marksChoices", "homeListChoices"].includes(panel.id)
    )
      panel.style.left =
        Math.max(
          8 - box.left,
          Math.min(0, innerWidth - box.left - panel.offsetWidth - 8),
        ) + "px";
    panel.classList.toggle(
      "above",
      box.bottom + panel.offsetHeight > innerHeight - 8 &&
        box.top > innerHeight - box.bottom,
    );
  }
  menu.closeMenu = () => show(false);
  let pointer = "";
  toggle.onpointerdown = (e) => {
    pointer = e.pointerType;
  };
  toggle.onclick = (e) => {
    if (!view) {
      if (panel.id === "accountChoices") {
        const pin = !menu.dataset.pinned;
        if (pin) menu.dataset.pinned = "yes";
        show(pin);
      } else show(panel.hidden);
      pointer = "";
      return;
    }
    const type = e.pointerType || pointer;
    pointer = "";
    if (
      type === "touch" ||
      type === "pen" ||
      (!type &&
        e.detail > 0 &&
        window.matchMedia?.("(pointer: coarse)").matches)
    ) {
      show(panel.hidden, true);
    } else {
      show(false);
      view();
    }
  };
  menu.onpointerenter = (e) => {
    if (
      (view || panel.id === "accountChoices") &&
      !document.querySelector("#accountMenu [data-pinned]") &&
      e.pointerType === "mouse" &&
      panel.hidden
    )
      show(true);
  };
  menu.onpointerleave = (e) => {
    if (
      (view || panel.id === "accountChoices") &&
      e.pointerType === "mouse" &&
      !menu.dataset.pinned &&
      !panel.contains(document.activeElement)
    )
      show(false);
  };
  menu.onfocusout = (e) => {
    if (e.relatedTarget && !menu.contains(e.relatedTarget)) show(false);
  };
  menu.onkeydown = (e) => {
    if (trigger && e.target === trigger && e.key === "ArrowRight") {
      e.preventDefault();
      dictionaries(true);
      dict.querySelector("button:not(.dictBack)")?.focus();
    } else if (
      e.key === "Escape" ||
      (e.key === "ArrowLeft" && dict && !dict.hidden)
    ) {
      e.preventDefault();
      if (dict && !dict.hidden) {
        dictionaries(false);
        trigger.focus();
      } else {
        show(false);
        toggle.focus();
      }
    } else if (e.key === "ArrowDown" && e.target === toggle) {
      e.preventDefault();
      show(true);
      panel.querySelector("input,button").focus();
    }
  };
  menu.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (
      button &&
      button !== toggle &&
      button !== trigger &&
      !button.closest(".menuSearch") &&
      !button.matches(".dictBack")
    )
      show(false);
  });
  if (!group) return;
  group.onpointerenter = (e) => {
    if (e.pointerType === "mouse" && innerWidth > 600) dictionaries(true);
  };
  group.onpointerleave = (e) => {
    if (
      e.pointerType === "mouse" &&
      !group.contains(document.activeElement) &&
      !panel.classList.contains("drill")
    )
      dictionaries(false);
  };
  trigger.onclick = (e) => {
    dictionaries(dict.hidden || (e.detail > 0 && e.pointerType === "mouse"));
    if (panel.classList.contains("drill"))
      dict.querySelector(".dictBack").focus();
  };
  dict.querySelector(".dictBack").onclick = () => {
    dictionaries(false);
    trigger.focus();
  };
}
document.addEventListener("pointerdown", (e) => {
  closeMenus(e.target.closest(".manageMenu"));
});
let menuWidth = innerWidth;
window.addEventListener("resize", () => {
  if (innerWidth !== menuWidth) closeMenus();
  menuWidth = innerWidth;
});

function cookingKey() {
  return "cooking-" + state.uid;
}
function savedCooking() {
  try {
    return JSON.parse(localStorage.getItem(cookingKey()));
  } catch {
    return null;
  }
}
function dashboardLists() {
  const entries = listEntries();
  const featured = state.featuredList ?? "to-try";
  function tile([key, label]) {
    const count = state.lists?.[key]?.length || 0;
    return (
      '<a href="/lists/' +
      key +
      '/"><strong>' +
      esc(label) +
      "</strong><span>" +
      count +
      " " +
      translate(count === 1 ? "recipe" : "recipes") +
      "</span></a>"
    );
  }
  const selected = entries.find(([key]) => key === featured);
  return (
    "<div class=homeLinks>" +
    tile(entries[0]) +
    (selected
      ? tile(selected)
      : '<a href="/preferences/"><strong>' +
        translate("Choose a list") +
        "</strong><span>" +
        translate("Featured list") +
        "</span></a>") +
    "<div class=manageMenu><button class=manageToggle aria-controls=homeListChoices aria-expanded=false><strong>" +
    translate("My lists") +
    " ▾</strong><span>" +
    entries.length +
    " " +
    translate(entries.length === 1 ? "list" : "lists") +
    "</span></button><div class=manageOptions id=homeListChoices hidden></div></div></div>"
  );
}
function renderHome() {
  const host = el("homeContent"),
    now = new Date(),
    hour = now.getHours(),
    lang = state.language === "de" ? "de" : "en-US";
  const greeting = translate(
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening",
  );
  const rows = state.rows
    .filter((r) => !r.draft)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const saved = savedCooking(),
    active = rows.find(
      (r) =>
        r.id === saved?.id &&
        r.version === saved.version &&
        Number.isInteger(saved.step) &&
        saved.step >= 0 &&
        Number.isInteger(saved.total) &&
        saved.total > saved.step,
    );
  function entry(r) {
    const days = Math.round(
      (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) -
        Date.parse(r.date)) /
        86400000,
    );
    const date = Number.isFinite(days)
      ? new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(
          -days,
          "day",
        )
      : "";
    return (
      '<button class=homeEntry data-action="read:' +
      r.id +
      '">' +
      (r.image ? '<img alt="" src="/photo/' + r.id + '/">' : "") +
      "<span><strong>" +
      esc(r.data.title) +
      "</strong>" +
      snippet(r.data.description) +
      "<small>" +
      (r.author ? translate("By ") + esc(r.author) + " · " : "") +
      esc(date) +
      "</small></span></button>"
    );
  }
  host.innerHTML =
    "<h1>" +
    greeting +
    (state.displayName ? ", " + esc(state.displayName) : "") +
    "</h1><time>" +
    now.toLocaleDateString(lang, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    }) +
    "</time><div class=newsGrid><div class=dashboardColumn>" +
    dashboardLists() +
    "<div class=latest><h2>" +
    translate("New in the cookbook") +
    "</h2>" +
    (rows.length
      ? rows.slice(0, 3).map(entry).join("")
      : translate("Your cookbook is empty") +
        (state.staff ? btn(translate("+ New recipe"), "edit", true) : "")) +
    "</div>" +
    "</div><div class=dashboardColumn>" +
    (active
      ? "<div class=resumeCard><h2>" +
        translate("Continue cooking") +
        "</h2><h3>" +
        esc(active.data.title) +
        "</h3>" +
        translate("Step ") +
        (saved.step + 1) +
        translate(" of ") +
        saved.total +
        '<progress value="' +
        (saved.step + 1) +
        '" max="' +
        saved.total +
        '"></progress><button id=resumeCooking class=primary>' +
        translate("Resume") +
        "</button></div>"
      : '<div class="resumeCard idle"><h2>' +
        translate("Continue cooking") +
        "</h2>" +
        translate("Start cooking a recipe to resume it here.") +
        "</div>") +
    "<div class=updates><h2>" +
    translate("What’s new") +
    "</h2><h3>" +
    translate("Copy a recipe") +
    "</h3>" +
    translate("Duplicate any recipe to make a new version or a variation.") +
    "<h3>" +
    translate("Sort search results") +
    "</h3>" +
    translate("Sort results by title, date added or last edit.") +
    "<details><summary>" +
    translate("View changelog") +
    "</summary><ul>" +
    [
      "Administrators can schedule daily backups under Management.",
      "Choose a featured list in Preferences.",
      "Preview earlier versions in History.",
      "Continue cooking",
      "Display name",
    ]
      .map((t) => "<li>" + translate(t) + "</li>")
      .join("") +
    "</ul></details></div></div></div>";
  const panel = el("homeListChoices");
  for (const [key, label] of listEntries()) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => library(false, false, key);
    panel.append(button);
  }
  bindHeaderMenu(panel.parentElement, null);
  if (active)
    el("resumeCooking").onclick = async () => {
      await read(active.id);
      if (page.name !== "read" || current.id !== active.id) return;
      el("portions").value = saved.portions;
      el("options").oninput();
      guide(saved.step);
    };
}
async function landing() {
  await library(false, true);
}
async function library(
  drafts = false,
  start = false,
  mode = "browse",
  initial = "",
) {
  const restoring = replaying;
  if (!(await navigate("library", drafts, start, mode, initial))) return;
  if (!restoring && (page.filters || page.advanced)) {
    delete page.filters;
    delete page.advanced;
    delete page.mine;
    replacePage();
  }
  if (!initialLoad) {
    const requested = page;
    await pendingMembership;
    await languageSave;
    const loaded = await post("load");
    if (requested !== page) return;
    state = loaded;
    page.uid = state.uid;
    replacePage();
    restoreTimers(state);
    renderNavigation();
  }
  if (mode !== "all") el("headerQuery").value = "";
  if (start) {
    app.innerHTML =
      "<div class=cookbook><section id=folders></section><div id=homeContent></div></div>";
    drawTree(false);
    renderHome();
    return;
  }
  const global = mode === "all";
  const onlyTemplates = mode === "templates" || mode === "templateSearch";
  if (mode === "listManager") {
    renderListManager();
    return;
  }
  const listMode = isList(mode);
  if (listMode && !listEntries().some(([key]) => key === mode)) {
    app.innerHTML = "<h1>" + translate("List unavailable") + "</h1>";
    return;
  }
  const title = listMode
    ? personalLists[mode]
    : global
      ? "Search results"
      : onlyTemplates
        ? "Templates"
        : drafts
          ? "Drafts"
          : "Recipes";
  const scopes = [
    ["all", "All types"],
    ["recipes", "Recipes"],
    ["drafts", "Drafts"],
    ["templates", "Templates"],
  ];
  const typeFilter =
    global && state.staff
      ? "<label>" +
        translate("Type") +
        '<select id="searchType">' +
        scopes
          .map(
            ([key, label]) =>
              '<option value="' + key + '">' + translate(label) + "</option>",
          )
          .join("") +
        "</select></label>"
      : "";
  app.innerHTML =
    "<div class=row><h1 class=pushRight>" +
    (listMode
      ? esc(state.listNames?.[mode] ?? translate(title))
      : translate(title)) +
    "</h1>" +
    (state.staff && !global && !drafts && !listMode
      ? onlyTemplates
        ? btn(translate("+ New template"), "templates", true)
        : btn(translate("+ New recipe"), "edit", true)
      : "") +
    (global || onlyTemplates
      ? ""
      : btn(translate("Export results"), "exportResults")) +
    "</div>" +
    (global
      ? ""
      : '<input type=search id=query aria-label="' +
        translate("Search") +
        '" placeholder="' +
        translate(
          onlyTemplates
            ? "Search templates"
            : "Search title, ingredients, tags or instructions…",
        ) +
        '">') +
    "<details id=advanced><summary>" +
    translate("Advanced search") +
    "</summary><div class=grid>" +
    typeFilter +
    input("description", translate("Description")) +
    input(
      "title",
      translate(
        onlyTemplates
          ? "Template name"
          : global
            ? "Title or template name"
            : "Title",
      ),
    ) +
    (onlyTemplates || (global && state.staff)
      ? input("fieldText", translate("Field name or description"))
      : "") +
    (onlyTemplates
      ? ""
      : input("tags", translate("Tags")) +
        input("category", translate("Category")) +
        input("after", translate("Added from"), "", "date") +
        input("before", translate("Added through"), "", "date")) +
    "</div></details>" +
    (drafts && state.staff
      ? check("mine", translate("Only my drafts"), false)
      : "") +
    '<div class="row sortRow"><p role=status id=resultCount></p><label>' +
    translate("Sort by") +
    " <select id=resultSort>" +
    [
      ["date-desc", "Date added · newest first"],
      ["date-asc", "Date added · oldest first"],
      ["title-asc", "Alphabetical (A–Z)"],
      ["title-desc", "Alphabetical (Z–A)"],
      ["edited-desc", "Last edited · newest first"],
      ["edited-asc", "Last edited · oldest first"],
    ]
      .map(
        ([value, label]) =>
          '<option value="' + value + '">' + translate(label) + "</option>",
      )
      .join("") +
    "</select></label></div><div id=cards></div>";
  if (!global && !onlyTemplates && !drafts) withTree(listMode ? mode : null);
  const fields = [
    "resultSort",
    "title",
    "description",
    "category",
    "tags",
    "after",
    "before",
    "searchType",
    "fieldText",
  ].filter(el);
  const query = el(global ? "headerQuery" : "query");
  query.value = page.filters?.query ?? initial;
  for (const key of fields)
    if (page.filters?.[key] != null) el(key).value = page.filters[key];
  if (el("mine")) el("mine").checked = page.mine ?? false;
  el("advanced").open = page.advanced ?? false;
  const thisPage = page;
  el("advanced").ontoggle = () => {
    if (page !== thisPage) return;
    page.advanced = el("advanced").open;
    replacePage();
  };
  app.oninput = () => {
    page.filters = {
      query: query.value,
      ...Object.fromEntries(fields.map((key) => [key, val(key)])),
    };
    page.advanced = el("advanced").open;
    page.mine = el("mine")?.checked;
    replacePage();
    search();
  };
  search();
  if (mode === "search" || mode === "templateSearch") query.focus();
}
function sortResults(rows) {
  const [key, direction] = val("resultSort").split("-");
  const sign = direction === "asc" ? 1 : -1;
  const collator = new Intl.Collator(state.language || "en", {
    numeric: true,
    sensitivity: "base",
  });
  const rank = (row) =>
    key === "title"
      ? row.data?.title || row.name || ""
      : Date.parse(key === "date" ? row.date || row.created : row.edited);
  const sorted = rows.map((row) => ({ row, value: rank(row) }));
  sorted.sort((a, b) => {
    const missing = (x) => x === "" || Number.isNaN(x);
    if (missing(a.value) !== missing(b.value)) return missing(a.value) ? 1 : -1;
    const order =
      key === "title" ? collator.compare(a.value, b.value) : a.value - b.value;
    return sign * (order || a.row.id - b.row.id);
  });
  return sorted.map((x) => x.row);
}
let results = [];
function search() {
  const [drafts, , mode] = page.args;
  const global = mode === "all";
  const kind = global
    ? val("searchType") || "all"
    : mode === "templates" || mode === "templateSearch"
      ? "templates"
      : drafts
        ? "drafts"
        : "recipes";
  const query = val(global ? "headerQuery" : "query")
    .trim()
    .toLowerCase();
  const includes = (text, term) =>
    String(text || "")
      .toLowerCase()
      .includes(term);
  const matches = (text, key) => includes(text, val(key).trim().toLowerCase());
  const recipeKeys = ["category", "tags", "after", "before"];
  if (global && state.staff) {
    for (const key of recipeKeys)
      el(key).closest("label").hidden = kind === "templates";
    el("fieldText").closest("label").hidden = kind !== "templates";
  }
  const recipeFilters =
    kind !== "templates" && recipeKeys.some((key) => val(key));
  const formats =
    state.staff && !recipeFilters && ["all", "templates"].includes(kind)
      ? state.formats.filter((f) => {
          if (
            !f.current ||
            !matches(f.name, "title") ||
            !matches(f.description, "description")
          )
            return false;
          const descriptions = rawSchema(f.id)
            .map((field) =>
              [field.name, field.description, types[field.type]].join(" "),
            )
            .join(" ");
          return (
            (kind !== "templates" || matches(descriptions, "fieldText")) &&
            includes(
              f.name + " " + (f.description || "") + " " + descriptions,
              query,
            )
          );
        })
      : [];
  const selected = isList(mode) ? new Set(state.lists?.[mode]) : null;
  results = state.rows.filter((x) => {
    if (selected && !selected.has(x.id)) return false;
    if (x.draft && !state.staff) return false;
    if (kind !== "all" && kind !== (x.draft ? "drafts" : "recipes"))
      return false;
    return (
      (!el("mine")?.checked || x.owner === state.uid) &&
      (!val("after") || x.date >= val("after")) &&
      (!val("before") || x.date <= val("before")) &&
      matches(x.data.category || translate("Uncategorized"), "category") &&
      ["title", "description", "tags"].every((key) =>
        matches(x.data[key], key),
      ) &&
      includes(Object.values(x.data).join(" "), query)
    );
  });
  results = sortResults(results);
  const group = (label, content) =>
    content
      ? (global ? "<h2>" + translate(label) + "</h2>" : "") +
        "<div class=grid>" +
        content +
        "</div>"
      : "";
  el("resultCount").textContent =
    translate("Results") + " · " + (results.length + formats.length);
  el("cards").innerHTML =
    group("Recipes", cards(results.filter((x) => !x.draft))) +
      group("Drafts", cards(results.filter((x) => x.draft))) +
      group(
        "Templates",
        sortResults(formats)
          .map(
            (f) =>
              "<section><h2>" +
              esc(f.name) +
              "</h2>" +
              snippet(f.description) +
              btn(translate("View"), "templates:" + f.id) +
              "</section>",
          )
          .join(""),
      ) || "<section>" + translate("No matches") + "</section>";
}
function editStamp(row) {
  if (!row.edited) return "";
  const time = new Date(row.edited);
  if (Number.isNaN(time.getTime())) return "";
  const label = time.toLocaleString(
    state.language === "de" ? "de-DE" : "en-GB",
    { dateStyle: "medium", timeStyle: "short" },
  );
  return (
    "<small class=editStamp>" +
    translate("Last edited") +
    ' <time datetime="' +
    esc(row.edited) +
    '">' +
    esc(label) +
    "</time></small>"
  );
}
function cards(results) {
  return results
    .map(
      (x) =>
        '<article data-action="read:' +
        x.id +
        '">' +
        (x.image ? '<img src="/photo/' + x.id + '/">' : "") +
        "<small>" +
        categoryText(x.data) +
        " · " +
        x.date.split("-").reverse().join("-") +
        "</small><h2>" +
        esc(x.data.title || translate("Untitled draft")) +
        "</h2>" +
        snippet(x.data.description) +
        esc(x.data.tags) +
        (x.private ? translate(" · Private") : "") +
        editStamp(x) +
        (x.draft
          ? "<div class=topSpace>" +
            btn(translate("Delete draft"), "deleteDraft:" + x.id) +
            "</div>"
          : "") +
        "</article>",
    )
    .join("");
}
async function deleteDraft(id) {
  const draft = find(id);
  if (
    !draft?.draft ||
    !(await ask(
      translate("Permanently delete this draft?") +
        "\n" +
        (draft.data.title || translate("Untitled draft")),
    ))
  )
    return;
  await post("delete_draft", { id, version: draft.version });
  state.rows = state.rows.filter((row) => row.id !== id);
  if (page.name === "library" && el("resultCount")) search();
}
async function templates(id = "") {
  if (!state.staff || !(await navigate("templates", id))) return;
  app.innerHTML =
    "<h1>" +
    translate("Templates") +
    "</h1><section>" +
    templatePanel() +
    "</section>";
  await openTemplate(
    state.formats.some((f) => f.id === id && f.current) ? id : "",
  );
}
async function management() {
  if (
    !state.staff ||
    !(state.manager || state.manageLanguages) ||
    !(await navigate("management"))
  )
    return;
  app.innerHTML =
    "<h1>" +
    translate("Management") +
    "</h1><div class=managementLinks>" +
    managementLinks() +
    "</div>" +
    (state.canReset
      ? "<section><h2>" +
        translate("Demo") +
        "</h2>" +
        btn(translate("Reset all"), "resetDemo") +
        "</section>"
      : "");
}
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
function dictionaryList(entries, key, label, render) {
  const host = el("dictionaryRows"),
    select = el("dictionarySort");
  const collator = new Intl.Collator(state.language || "en", {
    sensitivity: "base",
    numeric: true,
  });
  const order = localStorage[key];
  if (["az", "za", "new", "old"].includes(order)) select.value = order;
  function draw() {
    const sorted = [...entries].sort((a, b) => {
      if (select.value === "new") return b.id - a.id;
      if (select.value === "old") return a.id - b.id;
      return (
        collator.compare(a[label], b[label]) *
          (select.value === "za" ? -1 : 1) || a.id - b.id
      );
    });
    host.innerHTML = sorted.map(render).join("");
  }
  select.onchange = () => {
    localStorage[key] = select.value;
    draw();
  };
  draw();
}
function dictionaryControls() {
  return (
    "<section><label class=prefRow>" +
    translate("Sort by") +
    "<select id=dictionarySort>" +
    [
      ["az", "Alphabetical (A–Z)"],
      ["za", "Alphabetical (Z–A)"],
      ["new", "Newest first"],
      ["old", "Oldest first"],
    ]
      .map(
        ([value, label]) =>
          '<option value="' + value + '">' + translate(label) + "</option>",
      )
      .join("") +
    "</select></label><div id=dictionaryRows></div></section>"
  );
}
async function ingredientDictionary(id) {
  if (!state.manager || !(await navigate("ingredientDictionary"))) return;
  const row = state.ingredients.find((x) => x.id === id) || {};
  app.innerHTML =
    btn(translate("Management"), "management") +
    "<h1>" +
    translate("Ingredient dictionary") +
    "</h1><section>" +
    input("entryName", translate("Ingredient name"), row.name) +
    input(
      "entryAliases",
      translate("Aliases separated by commas"),
      row.aliases?.join(", "),
    ) +
    input("entryUnit", translate("Default unit"), row.unit) +
    "<label>" +
    translate("Rounding") +
    "<select id=entryPolicy>" +
    Object.entries({
      "": "Automatic",
      exact: "Exact",
      whole: "Whole only",
      up: "Round up",
      fixed: "Fixed",
    })
      .map(
        ([v, label]) =>
          '<option value="' +
          v +
          '" ' +
          (v === row.policy ? "selected" : "") +
          ">" +
          translate(label) +
          "</option>",
      )
      .join("") +
    "</select></label>" +
    btn(
      translate(row.id ? "Save" : "Add"),
      "saveIngredient:" + (row.id || 0),
      true,
    ) +
    (row.id ? btn(translate("Cancel"), "ingredientDictionary") : "") +
    "</section>" +
    dictionaryControls();
  dictionaryList(
    state.ingredients,
    "ingredientOrder",
    "name",
    (entry) =>
      "<div class=row><strong>" +
      esc(entry.name) +
      "</strong> " +
      esc(entry.aliases.join(", ")) +
      " · " +
      esc(entry.unit) +
      " " +
      btn(translate("Edit"), "ingredientDictionary:" + entry.id) +
      btn(translate("Remove"), "saveIngredient:" + entry.id + ":true") +
      "</div>",
  );
}
async function saveIngredient(id, remove = false) {
  if (remove && !(await ask(translate("Remove this term?")))) return;
  const result = await post("ingredient", {
    id: id || "",
    remove: remove ? "yes" : "no",
    name: val("entryName"),
    aliases: val("entryAliases"),
    unit: val("entryUnit"),
    policy: val("entryPolicy"),
  });
  state.ingredients = result.ingredients;
  if (page.name === "ingredientDictionary") await redraw(ingredientDictionary);
  feedback("Changes saved");
}
async function dictionary(id) {
  if (!state.manager || !(await navigate("dictionary", id))) return;
  const row = state.terms.find((t) => t.id === id) || {};
  app.innerHTML =
    btn(translate("Management"), "management") +
    "<h1>" +
    translate("Amount dictionary") +
    "</h1><section class=termEditor><div class=grid>" +
    input("term", translate("Amount term"), row.term) +
    input("plural", translate("Plural (optional)"), row.plural) +
    "</div><div class=row>" +
    check("pattern", translate("Regular expression"), row.pattern) +
    check(
      "translatable",
      translate("Translate this term in future"),
      row.translatable,
    ) +
    "</div><small id=termHint></small><div class=row>" +
    btn(
      translate(row.id ? "Save" : "Add"),
      "changeTerm:" + (row.id || 0),
      true,
    ) +
    (row.id ? btn(translate("Cancel"), "dictionary") : "") +
    "</div></section>" +
    dictionaryControls();
  el("pattern").onchange = () => {
    const pattern = el("pattern").checked;
    el("plural").disabled = el("translatable").disabled = pattern;
    el("termHint").textContent = translate(
      pattern
        ? "Match whole units, ignoring case. Use | for alternatives and ? for optional letters, e.g. Stück|Stk or cups?."
        : "Leave the plural blank for units like g. Translation is planned.",
    );
  };
  el("pattern").onchange();
  dictionaryList(
    state.terms,
    "amountOrder",
    "term",
    (t) =>
      "<div class=row><strong>" +
      esc(t.term) +
      (t.plural ? " → " + esc(t.plural) : "") +
      "</strong>" +
      (t.pattern ? " (Regex)" : "") +
      btn(translate("Edit"), "dictionary:" + t.id) +
      btn(translate("Remove"), "changeTerm:" + t.id + ":true") +
      "</div>",
  );
}
async function changeTerm(id, remove = false) {
  if (remove && !(await ask(translate("Remove this term?")))) return;
  const pattern = el("pattern").checked;
  const data = await post(
    "amount_term",
    remove
      ? { id }
      : {
          id: id || "",
          term: val("term"),
          plural: pattern ? "" : val("plural"),
          pattern: yes("pattern"),
          translatable: pattern ? "no" : yes("translatable"),
        },
  );
  state.terms = data.terms;
  if (page.name === "dictionary") await redraw(dictionary);
  feedback("Changes saved");
}
async function backups() {
  if (!canOpen({ name: "backups" }) || !(await navigate("backups"))) return;
  app.innerHTML =
    btn(translate("Management"), "management") +
    "<h1>" +
    translate("Backups") +
    "</h1><section><label>" +
    translate("Daily backup time (UTC)") +
    '<select id="backupHour">' +
    Array.from(
      { length: 24 },
      (_, h) =>
        '<option value="' +
        h +
        '">' +
        String(h).padStart(2, "0") +
        ":12</option>",
    ).join("") +
    "</select></label><p>" +
    translate(
      "Requires the hourly backup job on the server. Saving changes the schedule only.",
    ) +
    '</p><button id="backupSave">' +
    translate("Save changes") +
    "</button></section>";
  el("backupHour").value = state.backupHour;
  el("backupSave").onclick = async () => {
    const hour = val("backupHour");
    await post("backup_schedule", { hour });
    state.backupHour = Number(hour);
    feedback("Changes saved");
  };
}
async function languages() {
  if (!state.manageLanguages || !(await navigate("languages"))) return;
  app.innerHTML =
    btn(translate("Management"), "management") +
    "<h1>" +
    translate("Languages") +
    "</h1><section><ul>" +
    state.languages
      .map((l) => "<li>" + esc(l.name) + " · " + esc(l.code) + "</li>")
      .join("") +
    "</ul><p>" +
    translate(
      "New languages use English interface text until translations are available.",
    ) +
    "</p>" +
    input("languageName", translate("Language name")) +
    input("languageCode", translate("Two-letter code")) +
    btn(translate("Add language"), "addLanguage", true) +
    "</section>";
}
async function addLanguage() {
  await post("add_language", {
    code: val("languageCode"),
    name: val("languageName"),
  });
  state = await post("load");
  await redraw(languages);
}
function languageOptions(selected, interfaceMode = false) {
  const options = state.languages.map((l) => ({
    value: interfaceMode ? l.code : l.name,
    label:
      l.name +
      (interfaceMode && !["en", "de"].includes(l.code)
        ? translate(" (English interface)")
        : ""),
  }));
  if (selected && !options.some((o) => o.value === selected))
    options.push({ value: selected, label: selected });
  return options
    .map(
      (o) =>
        '<option value="' +
        esc(o.value) +
        '" ' +
        (selected === o.value ? "selected" : "") +
        ">" +
        esc(o.label) +
        "</option>",
    )
    .join("");
}
async function accounts() {
  if (!state.manager || !(await navigate("accounts"))) return;
  app.innerHTML =
    btn(translate("Management"), "management") +
    "<h1>" +
    translate("Accounts") +
    "</h1><section>" +
    state.accounts
      .map(
        (a) =>
          "<p class=row><strong>" +
          esc(a.username) +
          "</strong> · " +
          (a.is_staff ? translate("Maintainer") : translate("Visitor")) +
          " · " +
          (a.is_active ? translate("Active") : translate("Inactive")) +
          btn(translate("View"), "account:" + a.id + ":true") +
          (a.is_superuser || a.id === state.uid
            ? ""
            : btn(translate("Edit"), "account:" + a.id)) +
          "</p>",
      )
      .join("") +
    btn(translate("Create account"), "account", true) +
    "<div id=account></div></section>";
}
function account(id, readOnly = false) {
  const a = state.accounts.find((x) => x.id === id) || {};
  el("account").innerHTML =
    "<fieldset " +
    (readOnly ? "disabled" : "") +
    "><legend>" +
    (readOnly
      ? translate("Account settings")
      : id
        ? translate("Edit account")
        : translate("New account")) +
    "</legend>" +
    (id
      ? esc(a.username) +
        (a.preferences__temporary_until
          ? input(
              "password",
              translate("Replace temporary password (optional)"),
              "",
              "password",
            )
          : "")
      : input("username", translate("Username")) +
        input("password", translate("Temporary password"), "", "password")) +
    '<select id=role><option value="visitor">' +
    translate("Visitor") +
    '</option><option value="maintainer" ' +
    (a.is_staff ? "selected" : "") +
    ">" +
    translate("Maintainer") +
    "</option></select>" +
    check("active", translate("Active"), a.is_active ?? true) +
    check(
      "manager",
      translate("Manage accounts and permissions"),
      a.is_superuser || a.preferences__manager,
    ) +
    check(
      "manageLanguages",
      translate("Manage languages"),
      a.is_superuser || a.preferences__manage_languages,
    ) +
    check(
      "review",
      translate("Review hidden recipes"),
      a.is_superuser || a.preferences__review,
    ) +
    "</fieldset>" +
    (readOnly ? "" : btn(translate("Save"), "saveAccount:" + (id || 0), true)) +
    btn(readOnly ? translate("Close") : translate("Cancel"), "closeAccount");
}
async function saveAccount(id) {
  await post("account", {
    id: id || "",
    username: val("username"),
    password: val("password"),
    role: val("role"),
    active: yes("active"),
    manager: yes("manager"),
    manageLanguages: yes("manageLanguages"),
    review: yes("review"),
  });
  state = await post("load");
  await redraw(accounts);
}
let ingredientField, types;
function refreshTypes() {
  ingredientField = {
    type: "ingredients",
    name: translate("Ingredients"),
    description: "",
  };
  types = {
    ingredients: translate("Ingredients"),
    text: translate("Free text"),
    bullets: translate("Bullet points"),
    instructions: translate("Instructions"),
    list: translate("Numbered list"),
    images: translate("Images"),
  };
}
refreshTypes();
function withIngredients(rows) {
  return rows.some((row) => row.type === "ingredients")
    ? rows
    : [ingredientField, ...rows];
}
function schema(id) {
  const rows = cookingRows(withIngredients(rawSchema(id)));
  if (id && !rows.some(isInstruction))
    rows.push({
      type: "instructions",
      order: 1,
      name: translate("Preparation"),
      description: "",
    });
  return rows.map((row) => {
    const copy = { ...row };
    delete copy.prompt;
    return copy;
  });
}
function rawSchema(id) {
  const raw = state.formats.find((f) => f.id == id)?.fields;
  if (!raw)
    return [
      ingredientField,
      {
        type: "instructions",
        name: translate("Preparation"),
        description: "",
        order: 1,
      },
    ];
  if (raw.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Fall through to the legacy line-based format.
    }
  }
  return lines(raw).map((line) => {
    const [name, type, ...description] = line.split("|").map((v) => v.trim());
    return {
      name,
      type: Object.hasOwn(types, type) ? type : "text",
      description: description.join(" | "),
    };
  });
}
function templateOptions(selected) {
  return state.formats
    .filter((f) => f.current || f.id === selected)
    .map(
      (f) =>
        '<option title="' +
        esc(f.description) +
        '" value="' +
        f.id +
        '" ' +
        (f.id === selected ? "selected" : "") +
        ">" +
        esc(f.name) +
        "</option>",
    )
    .join("");
}
function templatePanel() {
  return (
    '<div class=row><select aria-label="' +
    translate("Select template") +
    '" id=templateChoice><option value="">' +
    translate("New template") +
    "</option>" +
    templateOptions() +
    "</select>" +
    btn(translate("+ New template"), "newTemplate") +
    "</div><div id=templateEditor></div>"
  );
}
async function deleteTemplate(id) {
  const template = state.formats.find((f) => f.id === id);
  if (
    !(await ask(
      translate("Remove this template from new recipes?") +
        "\n" +
        template.name,
    ))
  )
    return;
  await post("delete_template", { id });
  el("templateEditor").dataset.initial = "";
  state = await post("load");
  templates();
}
function templateSnapshot() {
  const editor = el("templateEditor");
  if (!editor) return "";
  return JSON.stringify(
    [...editor.querySelectorAll("input,textarea,select")].map((f) => f.value),
  );
}
function templateChanged() {
  const editor = el("templateEditor");
  return (
    !!editor?.dataset.initial && editor.dataset.initial !== templateSnapshot()
  );
}
async function openTemplate(id) {
  const editor = el("templateEditor");
  if (
    templateChanged() &&
    !(await ask(translate("Discard unsaved changes?")))
  ) {
    el("templateChoice").value = editor.dataset.selected;
    return;
  }
  const f = state.formats.find((x) => x.id == id);
  if (page?.name === "templates") {
    page.args = [f?.id || ""];
    replacePage();
  }
  el("templateChoice").value = id;
  el("templateChoice").title = f?.description || "";
  el("templateEditor").innerHTML =
    input("name", translate("Template name"), f?.name) +
    area("templateDescription", translate("Description"), f?.description) +
    '<div id=templateRows></div><div class="row topSpace">' +
    btn(translate("+ Add field"), "addField") +
    btn(translate("Cancel"), "library") +
    "<span id=versionActions></span></div>";
  schema(id).forEach(addField);
  editor.insertAdjacentHTML(
    "beforeend",
    btn(translate("Show prompt"), "showPrompt"),
  );
  versionActions(f);
  editor.dataset.initial = templateSnapshot();
  editor.dataset.selected = id;
}
function versionActions(f) {
  el("versionActions").innerHTML =
    btn(
      f ? translate("Save new version") : translate("Create template"),
      "saveFormat",
      true,
    ) + (f ? btn(translate("Delete template"), "deleteTemplate:" + f.id) : "");
}
let dragged;
function addField(field = { name: "", type: "text", description: "" }) {
  const row = document.createElement("div");
  row.className = "templateRow";
  row.innerHTML =
    '<span class=handle title="' +
    translate("Drag to reorder") +
    '" draggable=true>⠿</span><label>' +
    translate("Name") +
    '<input value="' +
    esc(field.name) +
    '"></label><label>' +
    translate("Type") +
    "<select>" +
    Object.entries(types)
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (k === field.type ? "selected" : "") +
          ">" +
          v +
          "</option>",
      )
      .join("") +
    "</select></label><label>" +
    translate("Description") +
    "<textarea>" +
    esc(field.description) +
    '</textarea></label><div class=row><button title="' +
    translate("Move up") +
    '">↑</button><button title="' +
    translate("Move down") +
    '">↓</button><button title="' +
    translate("Remove field") +
    '">' +
    translate("Remove") +
    "</button></div>";
  const type = row.querySelector("select");
  const order = document.createElement("label");
  order.innerHTML = translate("Cooking order") + "<input type=number min=1>";
  const rank = order.querySelector("input");
  rank.value = field.order || "";
  const wrapper = document.createElement("div");
  type.parentElement.before(wrapper);
  wrapper.append(type.parentElement, order);
  type.onchange = () => {
    order.hidden = type.value !== "instructions";
    if (!order.hidden && !rank.value)
      rank.value =
        1 +
        Math.max(
          0,
          ...Array.from(
            el("templateRows").querySelectorAll(
              "label:not([hidden]) > input[type=number]",
            ),
            (x) => +x.value,
          ),
        );
  };
  type.onchange();
  const [up, down, remove] = row.querySelectorAll("button");
  up.onclick = () => row.previousElementSibling?.before(row);
  down.onclick = () => row.nextElementSibling?.after(row);
  remove.onclick = () => row.remove();
  row.ondragstart = (e) => {
    dragged = row;
    e.dataTransfer.setData("text/plain", "field");
    e.dataTransfer.effectAllowed = "move";
  };
  row.ondragend = () => {
    dragged = null;
    row.classList.remove("over");
  };
  row.ondragover = (e) => {
    if (dragged && dragged !== row) {
      e.preventDefault();
      row.classList.add("over");
    }
  };
  row.ondragleave = () => row.classList.remove("over");
  row.ondrop = (e) => {
    e.preventDefault();
    row.classList.remove("over");
    if (!dragged || dragged === row) return;
    if (dragged.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING)
      row.after(dragged);
    else row.before(dragged);
  };
  el("templateRows").append(row);
}
function templateFields() {
  return [...el("templateRows").children].map((row) => ({
    name: row.querySelector("input").value.trim(),
    type: row.querySelector("select").value,
    description: row.querySelector("textarea").value,
    ...(row.querySelector("select").value === "instructions"
      ? { order: +row.querySelector("input[type=number]").value }
      : {}),
  }));
}
async function saveFormat(prompt = storedPrompt(val("templateChoice"))) {
  const rows = templateFields();
  const ranks = rows.filter(isInstruction).map((r) => r.order);
  if (
    !ranks.length ||
    new Set(ranks).size !== ranks.length ||
    ranks.some((n) => !Number.isSafeInteger(n) || n < 1)
  )
    throw new Error(
      "Add instructions with unique positive cooking order numbers.",
    );
  if (rows.filter((row) => row.type === "ingredients").length !== 1)
    throw new Error(translate("Add exactly one ingredients field."));
  const name = val("name").trim(),
    id = val("templateChoice");
  if (!name) throw new Error(translate("Enter a template name before saving."));
  if (prompt.trim()) rows.find((r) => r.type === "ingredients").prompt = prompt;
  const fields = JSON.stringify(rows);
  const editor = el("templateEditor");
  if (editor.inert) return false;
  editor.inert = true;
  el("templateChoice").parentElement.inert = true;
  const snapshot = templateSnapshot();
  try {
    const description = val("templateDescription").trim();
    const saved = await post("format", { id, name, fields, description });
    const previous = state.formats.find((f) => f.id == id);
    if (previous) previous.current = false;
    const format = { id: saved.id, name, fields, description, current: true };
    state.formats.push(format);
    if (el("templateEditor") !== editor) return true;
    const choice = el("templateChoice");
    choice.innerHTML =
      '<option value="">' +
      translate("New template") +
      "</option>" +
      templateOptions(saved.id);
    choice.value = saved.id;
    choice.title = description;
    editor.dataset.selected = saved.id;
    editor.dataset.initial = snapshot;
    versionActions(format);
    page.args = [saved.id];
    replacePage();
    return true;
  } finally {
    editor.inert = false;
    if (el("templateEditor") === editor)
      el("templateChoice").parentElement.inert = false;
  }
}
function sections(d) {
  if (!d.sections) return [];
  try {
    const data = JSON.parse(d.sections);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
function ingredientItem(item = {}) {
  const entry = lookupIngredient(item.name);

  const row = document.createElement("li");
  row.dataset.group = item.group || "";
  row.dataset.inferred = item.inferred || "";
  row.dataset.autoUnit = item.autoUnit ? "yes" : "";
  row.innerHTML =
    '<div class="ingredient"><input aria-label="' +
    translate("Ingredient name") +
    '" placeholder="' +
    translate("Ingredient") +
    '" value="' +
    esc(item.name) +
    '"><input aria-label="' +
    translate("Quantity") +
    '" placeholder="' +
    translate("Qty") +
    '" inputmode="decimal" value="' +
    esc(item.n) +
    '"><input aria-label="' +
    translate("Unit") +
    '" placeholder="' +
    translate("Unit") +
    '" value="' +
    esc(item.unit) +
    '"><select aria-label="' +
    translate("Rounding") +
    '" title="' +
    translate("Rounding") +
    '"><option value="">' +
    translate("Automatic") +
    '</option><option value="exact">' +
    translate("Exact") +
    '</option><option value="whole">' +
    translate("Whole only") +
    '</option><option value="up">' +
    translate("Round up") +
    '</option><option value="fixed">' +
    translate("Fixed") +
    "</option></select><details><summary>" +
    translate("Alias") +
    '</summary><input aria-label="' +
    translate("Alias in steps") +
    '" placeholder="' +
    translate("Short name in steps") +
    '" value="' +
    esc(item.alias) +
    '"></details><button title="' +
    translate("Remove ingredient") +
    '" aria-label="' +
    translate("Remove ingredient") +
    '">×</button></div>';
  const rounding = row.querySelector("select");
  rounding.value = item.policy || entry?.policy || "";
  row.labels = item.labels || ingredientLabels(entry);
  const [name, quantity, unit, alias] = row.querySelectorAll("input");
  name.setAttribute("list", "ingredientNames");
  if (!unit.value && entry) unit.value = entry.unit;
  function refreshUnit() {
    const n = Number(quantity.value.replace(",", "."));
    if (n > 0) unit.value = unitForm(unit.value.trim(), n);
  }
  refreshUnit();
  unit.onchange = refreshUnit;
  let defaultUnit = !item.unit,
    defaultPolicy = !item.policy;
  rounding.onchange = () => {
    defaultPolicy = false;
  };
  quantity.oninput = () => {
    refreshUnit();
    if (row.dataset.inferred) row.dataset.inferred = "";
  };
  unit.oninput = () => {
    defaultUnit = false;
    row.dataset.autoUnit = "";
  };
  name.onpaste = (e) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\r\n\u2028\u2029]/.test(text) || e.clipboardData.files.length)
      return;
    e.preventDefault();
    const items = text
      .split(/[\r\n\u2028\u2029]+/)
      .map(parseIngredientLine)
      .filter((x) => x.name)
      .map(ingredientItem);
    if (!items.length) return;
    if (
      !name.value &&
      !quantity.value &&
      !unit.value &&
      !alias.value &&
      !row.querySelector("select").value
    )
      row.replaceWith(...items);
    else row.after(...items);
    items.at(-1).querySelector("input").focus();
    app.oninput();
  };
  name.oninput = () => {
    const match = lookupIngredient(name.value);
    row.labels = ingredientLabels(match);
    if (defaultUnit) {
      unit.value = match?.unit || "";
      refreshUnit();
    }
    if (defaultPolicy) rounding.value = match?.policy || "";
    if (row.dataset.inferred && !alias.value)
      alias.value = row.dataset.inferred;
  };
  row.querySelector("button").onclick = () => {
    row.remove();
    if (!el("ingredients").children.length)
      el("ingredients").append(ingredientItem());
    app.oninput();
  };
  row.onkeydown = (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") {
      e.preventDefault();
      addIngredient(row);
    }
  };
  return row;
}
function addIngredient(after) {
  const item = ingredientItem();
  if (after) after.after(item);
  else el("ingredients").append(item);
  item.querySelector("input").focus();
  app.oninput();
}
function drawIngredients(d) {
  el("ingredientNames").innerHTML = (state.ingredients || [])
    .flatMap((entry) =>
      ingredientLabels(entry).map(
        (label) =>
          '<option value="' + esc(label) + '">' + esc(entry.name) + "</option>",
      ),
    )
    .join("");
  const list = el("ingredients");
  list.replaceChildren(...parseIngredients(d.ingredients).map(ingredientItem));
  if (!list.children.length) list.append(ingredientItem());
  list.dataset.legacy = d.variations || "";
}
function ingredientData(raw = false) {
  return [...el("ingredients").children]
    .map((row) => {
      const [name, n, unit, alias] = [...row.querySelectorAll("input")].map(
        (input) => (raw ? input.value : input.value.trim()),
      );
      return {
        name,
        n: raw ? n : n.replace(",", "."),
        unit,
        alias,
        policy: row.querySelector("select").value,
        group: row.dataset.group,
        labels: row.labels,
        ...(row.dataset.inferred
          ? {
              inferred: row.dataset.inferred,
              autoUnit: row.dataset.autoUnit === "yes",
            }
          : {}),
      };
    })
    .filter((item) => raw || item.name || item.n || item.unit || item.alias);
}
function syncIngredients() {
  const list = el("ingredients");
  const existing = [...list.children];
  const data = documentData();
  const rows = ingredientData(true);
  // Recompute auto amounts from the original allocations, never from a scaled preview.
  data.ingredients = JSON.stringify(
    rows.map((item) =>
      item.inferred
        ? { ...item, n: "", unit: item.autoUnit ? "" : item.unit }
        : item,
    ),
  );
  const calculated = calculate(data);
  for (const item of calculated.items) {
    if (item.rowIndex === undefined) {
      const row = ingredientItem({
        name: item.name,
        unit: unitForm(item.unit, +item.used.toFixed(5)),
        n: String(+item.used.toFixed(5)),
        inferred: item.name,
        autoUnit: true,
      });
      const empty = existing.find(
        (node, i) =>
          node.isConnected &&
          !node.contains(document.activeElement) &&
          !rows[i].name &&
          !rows[i].unit &&
          !rows[i].n &&
          !rows[i].alias &&
          !rows[i].policy,
      );
      if (empty) empty.replaceWith(row);
      else list.append(row);
      continue;
    }
    const row = existing[item.rowIndex];
    if (!row.dataset.inferred) continue;
    const [name, quantity, unit, alias] = row.querySelectorAll("input");
    if (!item.allocated) {
      if (
        name.value === row.dataset.inferred &&
        !alias.value &&
        (!row.querySelector("select").value ||
          row.querySelector("select").value ===
            lookupIngredient(name.value)?.policy) &&
        row.dataset.autoUnit
      )
        row.remove();
      else row.dataset.inferred = "";
      continue;
    }
    quantity.value = String(+item.used.toFixed(5));
    if (row.dataset.autoUnit) unit.value = unitForm(item.unit, +quantity.value);
  }
  if (!list.children.length) list.append(ingredientItem());
}
function listItem(value) {
  const item = document.createElement("li");
  const t = document.createElement("textarea");
  t.rows = 1;
  t.value = value;
  t.setAttribute("aria-label", translate("List item"));
  item.append(t);
  paintText(t);
  t.onfocus = () => {
    item.closest(".autoList").active = t;
    fit();
  };
  function fit() {
    t.style.height = "auto";
    t.style.height = Math.max(38, t.scrollHeight) + "px";
  }
  t.oninput = fit;

  requestAnimationFrame(fit);
  function split(parts) {
    const tail = t.value.slice(t.selectionEnd);
    t.value = t.value.slice(0, t.selectionStart) + parts.shift();
    let last = item;
    for (const part of parts) {
      const next = listItem(part);
      last.after(next);
      last = next;
    }
    const target = last.querySelector("textarea");
    const caret = target.value.length;
    target.value += tail;
    target.focus();
    target.setSelectionRange(caret, caret);
    t.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function deleteBoundary(backward) {
    const first = t.selectionStart === 0;
    const last = t.selectionEnd === t.value.length;
    const previous = item.previousElementSibling;
    const next = item.nextElementSibling;
    if (!previous && !next) return false;
    const empty = !t.value.trim() || (first && last);
    if (
      !empty &&
      (t.selectionStart !== t.selectionEnd ||
        !(backward ? first && previous : last && next))
    )
      return false;
    const left = backward ? previous : item;
    const right = backward ? item : next;
    let target, caret;
    if (empty) {
      const neighbor = (backward ? previous : next) || previous || next;
      target = neighbor.querySelector("textarea");
      caret = neighbor === previous ? target.value.length : 0;
      item.remove();
    } else {
      target = left.querySelector("textarea");
      caret = target.value.length;
      target.value += right.querySelector("textarea").value;
      right.remove();
    }
    target.focus();
    target.setSelectionRange(caret, caret);
    target.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  t.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      split(["", ""]);
    } else if (
      (e.key === "Backspace" || e.key === "Delete") &&
      deleteBoundary(e.key === "Backspace")
    )
      e.preventDefault();
  };
  t.addEventListener("beforeinput", (e) => {
    if (e.isComposing || !e.cancelable) return;
    if (
      e.inputType === "insertLineBreak" ||
      e.inputType === "insertParagraph"
    ) {
      e.preventDefault();
      split(["", ""]);
    }
    if (
      ["deleteContentBackward", "deleteContentForward"].includes(e.inputType) &&
      deleteBoundary(e.inputType === "deleteContentBackward")
    )
      e.preventDefault();
  });
  t.onpaste = (e) => {
    const text = e.clipboardData.getData("text/plain");
    if (e.clipboardData.files.length) return;
    const instructions = t.closest("ol")?.dataset.instructions === "true";
    if (
      !/[\n\r\u2028\u2029]/.test(text) &&
      (!instructions || highlightAllocations(text) === text)
    )
      return;
    e.preventDefault();
    const parts = text
      .split(/[\r\n\u2028\u2029]+/)
      .filter((line) => line.trim());
    if (parts.length)
      split(
        instructions
          ? parts.map((x) =>
              highlightAllocations(x.replace(/^\s*\d+[.)]\s+/, "")),
            )
          : parts,
      );
  };
  return item;
}
function drawList(key, row) {
  const source = el(key);
  source.hidden = true;
  const list = document.createElement(row.type === "bullets" ? "ul" : "ol");
  list.className = "autoList";
  list.dataset.instructions = String(isInstruction(row));
  list.append(...source.value.split("\n").map(listItem));
  list.oninput = () =>
    (source.value = [...list.querySelectorAll("textarea")]
      .map((t) => t.value)
      .join("\n"));
  list.onclick = (e) => {
    if (e.target === list)
      list.lastElementChild.querySelector("textarea").focus();
    else if (e.target.tagName === "LI")
      e.target.querySelector("textarea").focus();
  };
  source.parentElement.after(list);
  source.parentElement.onclick = (e) => {
    e.preventDefault();
    list.querySelector("textarea").focus();
  };
}
function writingTarget(key) {
  const source = el(key);
  const list = source.closest(".sectionField")?.querySelector(".autoList");
  return list
    ? list.active?.isConnected
      ? list.active
      : list.querySelector("textarea")
    : source;
}
function imageField(row, key) {
  return (
    "<div class=sectionField><h2>" +
    fieldTitle(row) +
    '</h2><input type=hidden id="' +
    key +
    '" value="' +
    esc(row.value) +
    '"><div class=imageDrop tabindex=0 data-key="' +
    key +
    '">' +
    translate("Click here and paste a photo or choose files") +
    '<input type=file multiple accept="image/png,image/jpeg,image/webp" aria-label="' +
    translate("Choose images") +
    '"></div><div class=gallery id="' +
    key +
    'Gallery"></div></div>'
  );
}
function gallery(key) {
  const source = el(key);
  const holder = el(key + "Gallery");
  holder.replaceChildren();
  const markers = lines(source.value);
  markers.forEach((marker, i) => {
    const figure = document.createElement("figure");
    figure.innerHTML =
      fmt(marker) + "<button>" + translate("Remove") + "</button>";
    figure.querySelector("button").onclick = () => {
      markers.splice(i, 1);
      source.value = markers.join("\n");
      gallery(key);
      app.oninput();
    };
    holder.append(figure);
  });
}
async function addPhotos(drop, files) {
  const key = drop.dataset.key;
  const source = el(key);
  for (const image of files) {
    uploads++;
    el("status").textContent = translate("Adding image…");
    try {
      const { token } = await post("paste", { image });
      if (!source.isConnected) return;
      source.value = [...lines(source.value), "![photo](" + token + ")"].join(
        "\n",
      );
      gallery(key);
      app.oninput();
    } finally {
      uploads--;
      if (el("status")) el("status").textContent = "";
    }
  }
}

function drawSections(d = {}) {
  const previous = cookingRows(sections(d));
  const rows = withIngredients(
    previous.length ? previous : schema(val("form")),
  );
  if (!previous.length && !val("form")) {
    if (d.notes)
      rows.push({
        type: "bullets",
        name: translate("Cooking notes"),
        description: "",
      });
    if (d.steps)
      rows.push({
        type: "instructions",
        order: 1,
        name: translate("Preparation"),
        description: "",
      });
  }
  const panel = el("ingredientPanel");
  const ingredient = rows.find((f) => f.type === "ingredients");
  panel.querySelector("h2").innerHTML = fieldTitle(ingredient);
  let hasNotes = false,
    hasSteps = false;
  el("recipeSections").innerHTML = rows
    .map((row, i) => {
      if (row.type === "ingredients")
        return '<div class="ingredientSlot"></div>';
      if (row.type === "images") return imageField(row, "section" + i);
      const numbered = isInstruction(row);
      const fallback =
        numbered && !hasSteps
          ? d.steps
          : row.type === "bullets" && !hasNotes
            ? d.notes
            : "";
      if (numbered) hasSteps = true;
      if (row.type === "bullets") hasNotes = true;
      const key = "section" + i;
      return (
        "<div class=sectionField><h2>" +
        fieldTitle(row) +
        "</h2>" +
        formatBar(key) +
        (isInstruction(row)
          ? btn("◷ " + translate("Insert timer"), "insertTimer:" + key)
          : "") +
        area(key, "", row.value ?? fallback) +
        "</div>"
      );
    })
    .join("");
  el("recipeSections").rows = rows;
  placeIngredients(panel);
  rows.forEach((row, i) => {
    const key = "section" + i;
    if (row.type === "ingredients") return;
    el(key).setAttribute("aria-label", row.name);
    if (row.type === "images") {
      const drop = el(key).nextElementSibling;
      drop.querySelector("input").onchange = async (e) => {
        await addPhotos(drop, Array.from(e.target.files));
        e.target.value = "";
      };
      drop.onclick = (e) => {
        if (e.target === drop) drop.focus();
      };
      gallery(key);
    } else if (
      isInstruction(row) ||
      row.type === "list" ||
      row.type === "bullets"
    )
      drawList(key, row);
    else el(key).rows = 3;
  });
  if (!previous.length) {
    if (!hasNotes && d.notes) el("extras").value += "\n" + d.notes;
    if (!hasSteps && d.steps) el("extras").value += "\n" + d.steps;
  }
}
function sectionData() {
  return el("recipeSections").rows.map((f, i) => ({
    ...f,
    value: val("section" + i),
  }));
}
let uploads = 0;
async function pastePhoto(e) {
  const image = Array.from(e.clipboardData.files).find((file) =>
    file.type.startsWith("image/"),
  );
  const target = e.target;
  if (!editing || !image) return;
  const drop = target.closest(".imageDrop");
  if (drop) {
    e.preventDefault();
    return addPhotos(
      drop,
      Array.from(e.clipboardData.files).filter((f) =>
        f.type.startsWith("image/"),
      ),
    );
  }
  if (target.tagName !== "TEXTAREA") return;
  e.preventDefault();
  const start = target.selectionStart,
    end = target.selectionEnd;
  const original = target.value;
  uploads++;
  el("status").textContent = translate("Adding image…");
  try {
    const { token } = await post("paste", { image });
    if (!target.isConnected) return;
    const marker = " ![photo](" + token + ") ";
    if (original === target.value)
      target.setRangeText(marker, start, end, "end");
    else
      target.setRangeText(
        marker,
        target.selectionStart,
        target.selectionStart,
        "end",
      );
    target.dispatchEvent(new Event("input", { bubbles: true }));
  } finally {
    uploads--;
    if (el("status")) el("status").textContent = "";
  }
}
app.addEventListener("paste", pastePhoto);
function previews() {
  app.querySelectorAll("textarea[id]").forEach((t) => {
    const key = t.id + "Preview";
    if (!el(key))
      t.parentElement.insertAdjacentHTML(
        "afterend",
        '<div class=preview id="' + key + '"></div>',
      );
    if (el(key).source !== t.value) {
      el(key).source = t.value;
      el(key).innerHTML = t.value.includes("![photo](") ? fmt(t.value) : "";
    }
  });
}
function renderSections(d) {
  const rows = cookingRows(sections(d));
  const sorted = ordered(rows);
  return withIngredients(rows)
    .map((row) => {
      if (row.type === "ingredients")
        return '<div class="ingredientSlot"></div>';
      if (!row.value?.trim()) return "";
      const title = "<h2>" + esc(row.name) + "</h2>";
      if (row.type === "text" || row.type === "images")
        return title + "<pre>" + fmt(row.value) + "</pre>";
      if (row.type === "bullets")
        return (
          title +
          "<ul>" +
          lines(row.value)
            .map((x) => "<li>" + fmt(x) + "</li>")
            .join("") +
          "</ul>"
        );
      if (!isInstruction(row))
        return (
          title +
          "<ol>" +
          lines(row.value)
            .map((x) => "<li>" + fmt(x) + "</li>")
            .join("") +
          "</ol>"
        );
      const first = sorted
        .slice(0, sorted.indexOf(row))
        .reduce((n, r) => n + lines(r.value).length, 0);
      const index = first + lines(row.value).length;
      const entries = plan.steps.filter(
        (s) => s.index >= first && s.index < index,
      );
      return !entries.length || plan.issues.length
        ? ""
        : title +
            "<ol>" +
            entries.map((s) => "<li>" + stepText(s) + "</li>").join("") +
            "</ol>";
    })
    .join("");
}
function storedPrompt(id) {
  return rawSchema(id).find((r) => r.type === "ingredients")?.prompt || "";
}
function showPrompt() {
  const generated = promptText(templateFields());
  const dialog = document.createElement("dialog");
  dialog.className = "promptDialog";
  dialog.setAttribute("aria-labelledby", "promptTitle");
  dialog.innerHTML =
    "<h2 id=promptTitle>" +
    translate("Transcription prompt") +
    "</h2><p>" +
    translate(
      "Saving creates a template version including current field edits. Clear the prompt to restore automatic generation.",
    ) +
    '</p><textarea id=promptDraft aria-labelledby="promptTitle"></textarea><p role=status></p><div class=row>' +
    ["Generate from fields", "Copy transcription prompt", "Exit", "Save"]
      .map(
        (label, i) =>
          '<button class="' +
          (i === 3 ? "primary" : "") +
          '">' +
          translate(label) +
          "</button>",
      )
      .join("") +
    "</div>";
  document.body.append(dialog);
  const draft = el("promptDraft"),
    status = dialog.querySelector("[role=status]");
  draft.defaultValue = storedPrompt(val("templateChoice")) || generated;
  const [generate, copy, exit, saveButton] = dialog.querySelectorAll("button");
  const changed = () => draft.value !== draft.defaultValue;
  const close = () => {
    dialog.close();
    dialog.remove();
  };
  dialog.onclose = () => dialog.remove();
  async function saveAndClose() {
    if (!changed()) {
      close();
      return;
    }
    dialog.inert = true;
    try {
      if (await saveFormat(draft.value === generated ? "" : draft.value))
        close();
    } catch (error) {
      status.textContent = translate(error.message);
    } finally {
      dialog.inert = false;
    }
  }
  async function leavePrompt() {
    if (dialog.inert) return;
    if (!changed()) return close();
    const answer = await askChoice(
      translate("Save changes before exiting?"),
      "Yes",
      false,
      "No",
    );
    if (answer === "yes") await saveAndClose();
    else if (answer === "cancel") close();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    leavePrompt();
  };
  exit.onclick = leavePrompt;
  saveButton.onclick = saveAndClose;
  generate.onclick = async () => {
    if (!draft.value || (await ask(translate("Replace custom prompt?"))))
      draft.value = generated;
  };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(draft.value || generated);
      status.textContent = translate("Prompt copied");
    } catch (error) {
      status.textContent = error.message;
    }
  };
  dialog.showModal();
}
async function copyPrompt(id) {
  await navigator.clipboard.writeText(
    storedPrompt(id) || promptText(schema(id)),
  );
  feedback("Prompt copied");
}
function promptText(rows) {
  return [
    "I will provide a recipe as text or an image. Transcribe it for Nepitella, a cookbook that uses a specific template so ingredient amounts can scale with servings and instructions can be followed step by step.",
    "Keep the original language, quantities, temperatures and timings. Do not invent missing details. Mark anything unclear with [unclear]. Return only the recipe, starting with its title and original number of servings.",
    "TEMPLATE\nUse these section headings in order. Follow each field description without copying the description into the result.",
    rows
      .map(
        (f) =>
          f.name +
          " (" +
          types[f.type] +
          ")" +
          (f.description ? " — " + f.description : ""),
      )
      .join("\n"),
    "FORMATTING\n- Put each ingredient on its own line, for example 250 g flour. Give the total needed for the recipe.\n- Use one item or step per line for bullets, numbered lists and instructions. Omit leading numbers and bullet symbols. Keep paragraphs in free text fields.\n- In instructions, put the amount used in that step immediately after the ingredient, for example flour **(150 g)**. Keep units consistent. If split across steps, the amounts must add up to the total. Repeated mentions need no extra amount. Steps can omit ingredients.\n- Use **bold** for emphasis. Single asterisks stay literal. Mark explicit durations as [timer:10 min] and keep oven temperatures and modes intact.",
  ].join("\n\n");
}
const fields = [
  "title",
  "description",
  "base",
  "category",
  "tags",
  "language",

  "comments",
  "editorial",
  "caption",
  "extras",
  "translations",
  "links",
];
function documentData() {
  const rows = sectionData();
  return {
    ...Object.fromEntries(fields.map((k) => [k, val(k)])),
    ingredients: JSON.stringify(ingredientData()),
    ...(el("ingredients").dataset.legacy
      ? { variations: el("ingredients").dataset.legacy }
      : {}),
    sections: JSON.stringify(rows),
    steps: ordered(rows)
      .map((r) => r.value)
      .join("\n"),
  };
}
function placeIngredients(panel) {
  const layout = el("layout"),
    slot = layout.querySelector(".ingredientSlot");
  if (slot && !layout.classList.contains("split")) slot.append(panel);
  else layout.prepend(panel);
}
function toggleLayout() {
  el("layout").classList.toggle("split");
  placeIngredients(el("ingredientPanel"));
  localStorage.split = el("layout").classList.contains("split") ? "yes" : "no";
}
let edits = [],
  editIndex = -1,
  typingField,
  lastInputTime = 0,
  amountHint = null;
let currentCover = null,
  savedCover = null,
  originalCover = null;
function journalButtons() {
  el("undoRecipe").disabled = editIndex <= 0;
  el("redoRecipe").disabled = editIndex >= edits.length - 1;
}
function cursor() {
  const inputs = app.querySelectorAll("input,textarea,select");
  const target = document.activeElement;
  return {
    index: [...inputs].indexOf(target),
    start: target?.selectionStart,
    end: target?.selectionEnd,
  };
}
function recordEdit(event) {
  const target = event?.target;
  const data = documentData();
  data.ingredients = JSON.stringify(ingredientData(true));
  const snapshot = {
    data,
    form: val("form"),
    private: el("private").checked,
    cover: currentCover,
  };
  const key = JSON.stringify(snapshot);
  const currentEdit = edits[editIndex];
  if (currentEdit?.key === key && currentEdit.cover === currentCover) return;
  const typing =
    event?.inputType === "insertText" &&
    event.data?.length === 1 &&
    !event.isComposing;
  const merge =
    typing &&
    target === typingField &&
    editIndex > 0 &&
    Date.now() - lastInputTime < 650;
  if (!merge) editIndex++;
  edits.length = editIndex;
  edits.push({ key, cover: currentCover, cursor: cursor() });
  if (edits.length > 501) {
    edits.shift();
    editIndex--;
  }
  typingField = typing ? target : null;
  lastInputTime = Date.now();
  journalButtons();
}
function restoreEdit(direction) {
  const entry = edits[editIndex + direction];
  if (!entry || uploads) return;
  dismissAmount();
  typingField = null;
  editIndex += direction;
  const snapshot = JSON.parse(entry.key);
  const data = snapshot.data;
  el("form").value = snapshot.form;
  el("form").dataset.selected = snapshot.form;
  el("private").checked = snapshot.private;
  currentCover = entry.cover;
  el("image").value = "";
  if (currentCover) {
    const transfer = new DataTransfer();
    transfer.items.add(currentCover);
    el("image").files = transfer.files;
  }
  for (const key of fields) el(key).value = data[key] || "";
  drawPlacements();
  templateHint();
  drawSections(data);
  drawIngredients(data);
  app.oninput();
  const focus = entry.cursor;
  const input = app.querySelectorAll("input,textarea,select")[focus.index];
  if (input && !input.hidden) {
    input.closest("details")?.setAttribute("open", "");
    input.focus({ preventScroll: true });
    if (focus.start != null && input.selectionStart != null)
      input.setSelectionRange(focus.start, focus.end);
  }
  journalButtons();
}
function dismissAmount() {
  amountHint?.button.remove();
  amountHint = null;
}
function formDialog(title, body, action, submit) {
  const dialog = document.createElement("dialog");
  dialog.innerHTML =
    "<form><h2>" +
    esc(translate(title)) +
    "</h2>" +
    body +
    "<p class=row><button type=button>" +
    esc(translate("Cancel")) +
    "</button><button class=primary>" +
    esc(translate(action)) +
    "</button></p><div role=alert></div></form>";
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.querySelector("button").onclick = () => dialog.close();
  const form = dialog.querySelector("form");
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = form.querySelector(".primary");
    if (button.disabled) return;
    dialog.querySelector("[role=alert]").textContent = "";
    button.disabled = true;
    try {
      await submit(form);
      dialog.close();
    } catch (error) {
      dialog.querySelector("[role=alert]").textContent = translate(
        error.message,
      );
    } finally {
      button.disabled = false;
    }
  };
  dialog.showModal();
  dialog.querySelector("input").select();
}
function insertTimer(key) {
  const field = writingTarget(key);
  const start = field.selectionStart,
    end = field.selectionEnd;
  const selection = field.value.slice(start, end);
  const hint = "Duration (8:30min, 1:30h, 30 sec)";
  formDialog(
    "Insert timer",
    input("timerValue", translate(hint), selection || "10 min"),
    "Insert timer",
    () => {
      const value = val("timerValue").trim();
      if (!duration(value)) throw Error(hint);
      field.setRangeText("[timer:" + value + "]", start, end, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
      requestAnimationFrame(() => field.focus());
    },
  );
}
function offerAmount(e) {
  dismissAmount();
  const field = e?.target;
  if (
    !field ||
    field.tagName !== "TEXTAREA" ||
    field.hidden ||
    e.isComposing ||
    e.inputType?.startsWith("delete")
  )
    return;
  const end = field.selectionStart;
  if (end !== field.selectionEnd) return;
  const time =
    field.closest("ol")?.dataset.instructions === "true" &&
    field.value.slice(0, end).match(/(?<![\d.,:])\b\d+(?::\d{2})?\s*[a-z]+$/i);
  const timerSuggestion = time && duration(time[0]);
  const match = timerSuggestion
    ? time
    : field.value
        .slice(0, end)
        .match(
          /\(\s*(?:\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+|[¼½¾⅓⅔⅛⅜⅝⅞])?|[¼½¾⅓⅔⅛⅜⅝⅞])\s*(?:[\p{L}µ°% -]+\.?)?\s*\)$/u,
        );
  if (
    !match ||
    (!timerSuggestion &&
      !new RegExp(
        "\\d\\s*(" + unitSource() + "|[\\p{L}µ°%]+\\.?|)\\s*\\)$",
        "iu",
      ).test(match[0]) &&
      !/[¼½¾⅓⅔⅛⅜⅝⅞]/.test(match[0])) ||
    field.value.slice(0, match.index).endsWith("**") ||
    field.value.slice(end).startsWith("**")
  )
    return;
  const button = document.createElement("button");
  button.className = "amountHint";
  button.innerHTML =
    "<strong>" +
    esc(match[0]) +
    "</strong> · " +
    translate(
      timerSuggestion
        ? "Timer? Enter to accept · Esc to dismiss"
        : "Bold? Enter to accept · Esc to dismiss",
    );
  button.onmousedown = (e) => e.preventDefault();
  button.onclick = acceptAmount;
  field.closest(".writer").after(button);
  amountHint = {
    timerSuggestion,
    button,
    field,
    start: match.index,
    end,
    text: match[0],
  };
}
function acceptAmount() {
  if (!amountHint) return;
  const { timerSuggestion, field, start, end, text } = amountHint;
  dismissAmount();
  if (field.value.slice(start, end) !== text) return;
  field.focus();
  field.setRangeText(
    timerSuggestion ? "[timer:" + text + "]" : "**" + text + "**",
    start,
    end,
    "end",
  );
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
function recipeKey(event) {
  if (!editing || event.isComposing || document.querySelector("dialog[open]"))
    return;
  const key = event.key.toLowerCase();
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    (key === "z" || key === "y")
  ) {
    event.preventDefault();
    event.stopPropagation();
    restoreEdit(key === "y" || event.shiftKey ? 1 : -1);
    return;
  }
  if (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.target.tagName === "TEXTAREA"
  ) {
    const style = event.shiftKey && key === "x" ? "s" : key;
    if (["b", "i", "u"].includes(key) || (event.shiftKey && key === "x")) {
      event.preventDefault();
      event.stopPropagation();
      formatSelection(event.target, style);
      return;
    }
  }
  if (event.key === "Escape") app.querySelector(".ingredientHints")?.remove();
  if (!amountHint) return;
  if (event.key === "Enter" || event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Enter") acceptAmount();
    else dismissAmount();
  } else if (!["Shift", "Control", "Meta", "Alt"].includes(event.key))
    dismissAmount();
}
document.addEventListener("keydown", recipeKey, true);
app.addEventListener("focusout", (e) => {
  if (e.target === amountHint?.field) dismissAmount();
  if (!e.relatedTarget?.closest?.(".ingredientHints"))
    app.querySelector(".ingredientHints")?.remove();
  typingField = null;
});
app.addEventListener("pointerdown", (e) => {
  if (!amountHint?.button.contains(e.target)) dismissAmount();
});
app.addEventListener("beforeinput", (e) => {
  if (!editing) return;
  if (["historyUndo", "historyRedo"].includes(e.inputType)) {
    e.preventDefault();
    restoreEdit(e.inputType === "historyUndo" ? -1 : 1);
    return;
  }
  if (edits[editIndex] && typingField !== e.target)
    edits[editIndex].cursor = cursor();
});
function paintText(field) {
  if (field.hidden) return;
  if (!field.mirror) {
    const wrapper = document.createElement("span");
    wrapper.className = "writer";
    field.before(wrapper);
    const mirror = document.createElement("span");
    mirror.setAttribute("aria-hidden", "true");
    mirror.className = "ink";
    wrapper.append(field, mirror);
    field.mirror = mirror;
    field.onscroll = () => {
      mirror.scrollTop = field.scrollTop;
      mirror.scrollLeft = field.scrollLeft;
    };
  }
  const mirror = field.mirror;
  if (mirror.source === field.value) return;
  mirror.source = field.value;
  mirror.innerHTML = renderText(field.value, true) + "\n";
  mirror.scrollTop = field.scrollTop;
}

function exitEditor() {
  if (saving || uploads) {
    showError(translate("Please wait for saving or uploading to finish."));
    return;
  }
  clearTimeout(autosave);
  const dialog = el("exitDialog");
  dialog.querySelector("p").textContent =
    val("title") || translate("Untitled draft");
  dialog.oncancel = (e) => {
    e.preventDefault();
    cancelExit();
  };
  dialog.showModal();
}
function cancelExit() {
  el("exitDialog").close();
  if (dirty) autosave = setTimeout(() => save(false), 4000);
}
async function finishExit(keep) {
  const dialog = el("exitDialog");
  if (!dialog.open || saving || uploads || dialog.dataset.busy) return;
  dialog.dataset.busy = "true";
  dialog.oncancel = (e) => e.preventDefault();
  dialog
    .querySelectorAll("button")
    .forEach((button) => (button.disabled = true));
  try {
    if (keep) {
      if (!current.draft || dirty) await save(false);
      if (!current.draft || dirty)
        throw Error(translate("Draft could not be saved."));
    } else if (current.draft && current.id) {
      await post("delete_draft", { id: current.id, version: current.version });
    }
  } catch (error) {
    delete dialog.dataset.busy;
    dialog
      .querySelectorAll("button")
      .forEach((button) => (button.disabled = false));
    dialog.close();
    showError(error.message);
    return;
  }
  dirty = false;
  dialog.close();
  await library(keep);
}
async function copyRecipe(row) {
  if (!state.staff || !row) return;
  await edit(undefined, "", {
    data: { ...row.data, title: "" },
    private: row.private,
    form: row.form,
    copyFrom: row.id,
    copyVersion: row.version,
  });
}
async function edit(id, folder = "", copy = null) {
  if (!(await navigate("edit", id, folder))) return;
  if (!id && !copy && !state.formats.some((f) => f.current)) {
    app.innerHTML =
      "<section><h2>" +
      translate("Create a template first") +
      "</h2>" +
      btn(translate("+ New template"), "templates", true) +
      btn(translate("Cancel"), "library") +
      "</section>";
    return;
  }
  editing = true;
  current = copy ||
    find(id) || {
      data:
        folder && state.categories?.includes(folder)
          ? { category: folder }
          : {},
    };
  const d = current.data;
  app.innerHTML =
    "<h1>" +
    (id ? translate("Edit recipe") : translate("New recipe")) +
    "</h1><div class=row>" +
    btn(translate("Layout"), "toggleLayout") +
    (state.staff && id ? btn(translate("History"), "historyList") : "") +
    check("private", translate("Private"), current.private) +
    "<select id=form>" +
    ((id || copy) && !current.form
      ? '<option value="">' + translate("Saved sections") + "</option>"
      : "") +
    templateOptions(current.form) +
    "</select>" +
    btn(translate("Copy transcription prompt"), "copyPrompt") +
    "</div><section>" +
    input("title", translate("Title"), d.title) +
    area("description", translate("Description"), d.description) +
    "<div class=grid>" +
    input("base", translate("Default portions"), d.base || 1, "number") +
    "<label>" +
    translate("Authored in") +
    " <select id=language>" +
    languageOptions(
      d.language ||
        state.languages.find((l) => l.code === state.language)?.name,
    ) +
    "</select></label>" +
    "<div id=folderPicker><textarea hidden id=category>" +
    esc(d.category) +
    "</textarea><div id=placements></div></div><div>" +
    input("tags", translate("Tags"), d.tags) +
    "<div id=tagOptions role=listbox></div></div>" +
    '</div></section><div id=layout class="' +
    (localStorage.split === "yes" ? "split" : "") +
    '"><section id="ingredientPanel" class="ingredientPanel"><h2></h2>' +
    '<datalist id=ingredientNames></datalist><ul class="ingredients" tabindex="-1" id="ingredients"></ul>' +
    btn(translate("+ Add ingredient"), "addIngredient") +
    "<p><small>" +
    translate("Leave quantity blank to use the amounts in the steps.") +
    "</small></p><h3>" +
    translate("Total required") +
    "</h3><div id=total></div></section><section><div id=recipeSections></div></section></div><div id=commentsLayout><section><h2>" +
    translate("Cooking comments") +
    "</h2>" +
    formatBar("comments") +
    area("comments", translate("Visible while cooking"), d.comments) +
    "</section><section><h2>" +
    translate("Editing comments") +
    "</h2>" +
    formatBar("editorial") +
    area("editorial", translate("Maintainers only"), d.editorial) +
    "</section></div><details><summary>" +
    translate("Photo, links and translations") +
    "</summary>" +
    input("image", translate("Photo"), "", "file") +
    input("caption", translate("Caption"), d.caption) +
    input("links", translate("Related recipe IDs, comma separated"), d.links) +
    formatBar("translations") +
    area("translations", translate("Manual translations"), d.translations) +
    formatBar("extras") +
    area("extras", translate("Additional sections"), d.extras) +
    '</details><div id=issues></div><div class="row bar"><button id=undoRecipe data-action="undo">' +
    translate("↶ Undo") +
    '</button><button id=redoRecipe data-action="redo">' +
    translate("↷ Redo") +
    "</button><span id=status></span>" +
    btn(translate("Check"), "validate") +
    btn(translate("Save draft"), "saveDraft") +
    btn(translate("Publish"), "publish", true) +
    btn(translate("Export"), "exportDraft") +
    btn(translate("Exit editor"), "exitEditor") +
    '</div><dialog id="exitDialog" aria-labelledby="exitTitle"><h2 id="exitTitle">' +
    translate("Save as a draft?") +
    "</h2><p></p><div class=row>" +
    btn(translate("Yes, save draft"), "keepDraft", true) +
    btn(translate("No, discard and delete draft"), "discardDraft") +
    btn(translate("Cancel"), "cancelExit") +
    "</div></dialog>";
  drawPlacements();
  setupTags();
  templateHint();
  drawSections(d);
  el("form").dataset.selected = val("form");
  el("form").onchange = async () => {
    if (
      sectionData().some((f) => f.value.trim()) &&
      !(await ask(
        translate(
          "Changing template clears the current section text. Continue?",
        ),
      ))
    ) {
      el("form").value = el("form").dataset.selected;
      return;
    }
    el("form").dataset.selected = val("form");
    templateHint();
    drawSections();
    app.oninput();
  };
  drawIngredients(d);
  function preview() {
    syncIngredients();
    const preview = calculate(documentData());
    el("total").innerHTML = preview.list + esc(preview.issues.join(", "));
    app.querySelectorAll("textarea:not([hidden])").forEach(paintText);
    previews();
  }
  preview();
  recordEdit();
  if (copy) {
    dirty = true;
    el("title").focus();
  }
  app.oninput = (event) => {
    if (event?.target === el("form") || event?.target?.closest(".imageDrop"))
      return;
    if (event?.target === el("image"))
      currentCover = el("image").files[0] || null;
    preview();
    recordEdit(event);
    offerAmount(event);
    suggestIngredients(event);
    dirty = true;
    el("status").textContent = "";
    clearTimeout(autosave);
    autosave = setTimeout(() => save(false), 4000);
  };
  app.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      e.preventDefault();
      save(false);
    }
    if (e.target.matches(".sectionField textarea") && e.key === "Tab")
      complete(e);
  };
}
function suggestIngredients(event) {
  app.querySelector(".ingredientHints")?.remove();
  const field = event?.target;
  if (
    !field?.matches(".autoList[data-instructions=true] textarea") ||
    event.isComposing ||
    field.selectionStart !== field.selectionEnd
  )
    return;
  const prefix = field.value
    .slice(0, field.selectionStart)
    .match(/[\p{L}-]{2,}$/u)?.[0];
  if (!prefix) return;
  const matches = (state.ingredients || [])
    .flatMap(ingredientLabels)
    .filter(
      (n) =>
        n.length > prefix.length &&
        n.toLowerCase().startsWith(prefix.toLowerCase()),
    )
    .slice(0, 4);
  if (!matches.length) return;
  const hints = document.createElement("div");
  hints.className = "ingredientHints";
  for (const label of matches) {
    const button = document.createElement("button");
    button.className = "ingredientHint";
    button.textContent = label;
    button.onmousedown = (e) => e.preventDefault();
    button.onclick = () => {
      field.focus();
      field.setRangeText(
        label.slice(prefix.length),
        field.selectionStart,
        field.selectionEnd,
        "end",
      );
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    hints.append(button);
  }
  field.closest(".writer").after(hints);
}
function complete(e) {
  const t = e.target,
    prefix = t.value.slice(0, t.selectionStart).split(/\s/).pop().toLowerCase();
  if (!prefix) return;
  const hint = t.closest("li")?.querySelector(".ingredientHint");
  if (hint) {
    e.preventDefault();
    hint.click();
    return;
  }
  for (const item of [
    ...ingredientData(),
    ...(state.ingredients || []).flatMap((x) =>
      ingredientLabels(x).map((name) => ({ name, unit: x.unit })),
    ),
  ]) {
    const { name, n, unit: u, alias } = item,
      word = alias || name;
    if (word && word.toLowerCase().startsWith(prefix)) {
      e.preventDefault();
      document.execCommand(
        "insertText",
        false,
        prefix === word.toLowerCase()
          ? " **(" + (n || "") + " " + (u || "") + ")** "
          : word.slice(prefix.length),
      );
      return;
    }
  }
}
function validate() {
  const problems = [
    "title",
    "ingredients",
    "base",
    ...sectionData().flatMap((f, i) =>
      isInstruction(f) ? ["section" + i] : [],
    ),
  ].filter((k) =>
    k === "base"
      ? !(+val(k) > 0)
      : k === "ingredients"
        ? !calculate(documentData()).items.length
        : !val(k).trim(),
  );
  if (calculate(documentData()).issues.length) problems.push("ingredients");
  for (const k of [
    "title",
    "ingredients",
    "base",
    ...sectionData().flatMap((f, i) =>
      isInstruction(f) ? ["section" + i] : [],
    ),
  ])
    el(k).classList.toggle("warn", problems.includes(k));
  el("issues").innerHTML =
    problems.map((k) => btn(translate("Check ") + k, "focus:" + k)).join("") ||
    translate("Checks passed");
  return problems.length === 0;
}
async function save(publish) {
  if (uploads) {
    el("status").textContent = translate(
      "Wait for the image to finish uploading",
    );
    return;
  }
  if (!editing) return;
  if (document.querySelector("dialog.confirmation[open]")) {
    if (dirty) autosave = setTimeout(() => save(false), 1000);
    return;
  }
  if (saving) {
    if (dirty) autosave = setTimeout(() => save(false), 1000);
    return;
  }
  if (
    publish &&
    !validate() &&
    !(await ask(translate("Save with formatting warnings?")))
  )
    return;
  clearTimeout(autosave);
  saving = true;
  dirty = false;
  try {
    const cover = currentCover;
    const changes = {
      id: current.id || "",
      version: current.version || 0,
      ...(current.copyFrom
        ? { copyFrom: current.copyFrom, copyVersion: current.copyVersion }
        : {}),
      form: val("form"),
      private: yes("private"),
      publish: publish ? "yes" : "no",
      data: JSON.stringify(documentData()),
    };
    if (cover !== savedCover) {
      if (current.image && !savedCover && !originalCover) {
        const response = await fetch("/photo/" + current.id + "/");
        if (!response.ok || response.redirected)
          throw Error(translate("Cannot load original photo"));
        originalCover = await response.blob();
      }
      if (cover || originalCover) changes.image = cover || originalCover;
      else changes.removeImage = "yes";
    }
    current = await post("save", changes);
    state.rows = state.rows.filter(
      (x) =>
        x.id !== current.id && !(publish && x.draft && x.id === changes.id),
    );
    if (!(state.hideOwn && current.private && current.owner === state.uid)) {
      state.tagNames = [
        ...new Set([...(state.tagNames || []), ...tagList(current.data.tags)]),
      ].sort((a, b) => a.localeCompare(b));
      state.rows.unshift(current);
    }
    if (page?.name === "edit") {
      page.args = [current.id];
      replacePage();
    }
    savedCover = cover;
    el("status").textContent = dirty ? "" : translate("Saved");
  } catch (e) {
    dirty = true;
    el("status").textContent = translate(e.message);
    throw e;
  } finally {
    saving = false;
  }
  if (publish && !dirty) await read(current.id);
}

let cachedTerms, unitPattern;
function ingredientLabels(entry) {
  return entry ? [entry.name, ...entry.aliases] : [];
}
function lookupIngredient(name) {
  const key = name?.trim().toLowerCase();
  return (
    (key &&
      state.ingredients?.find((x) =>
        ingredientLabels(x).some((label) => label.toLowerCase() === key),
      )) ||
    null
  );
}
function literal(text) {
  return text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
}

const unitForms = new Map();
function unitSource() {
  const terms = state?.terms;
  if (terms !== cachedTerms || !unitPattern) {
    cachedTerms = terms;
    unitForms.clear();
    const patterns = [];
    for (const entry of terms || []) {
      if (entry.pattern) {
        // Old imports predate server-side restrictions. Only allow simple unit alternatives.
        if (
          entry.term.length <= 60 &&
          entry.term.split("|").length <= 12 &&
          (entry.term.match(/\?/g) || []).length <= 6 &&
          entry.term
            .split("|")
            .every((part) => /^(?:\p{L}\??|[ -])+$/u.test(part))
        )
          patterns.push("(?:" + entry.term + ")");
        continue;
      }
      for (const form of [entry.term, entry.plural].filter(Boolean)) {
        patterns.push(literal(form));
        if (entry.plural) unitForms.set(form.toLowerCase(), entry);
      }
    }
    unitPattern = patterns.length ? "(?:" + patterns.join("|") + ")" : "(?!)";
  }
  return unitPattern;
}
function unitForm(unit, n = 1) {
  if (!unit) return "";
  unitSource();
  const entry = unitForms.get(unit.toLowerCase());
  if (!entry) return unit;
  return n > 1 ? entry.plural : entry.term;
}
function allocationPattern(extra = []) {
  const names = [
    ...(state.ingredients || []).flatMap(ingredientLabels),
    ...extra,
  ].filter((n) => typeof n === "string" && n && n.length <= 80);
  const terms = [...new Set(names)]
    .sort((a, b) => b.length - a.length)
    .map(literal);
  const prefix = terms.length
    ? "(?<![\\p{L}-])(?:" + terms.join("|") + ")|"
    : "";

  return new RegExp(
    "(" +
      prefix +
      "[\\p{L}-]+)\\s*(?:\\*\\*)?\\(\\s*(\\d+(?:[.,]\\d+)?)\\s*(" +
      unitSource() +
      "|[a-z]*)\\s*\\)(?:\\*\\*)?",
    "giu",
  );
}
function parseIngredientLine(line) {
  const value = line
    .trim()
    .replace(/^(?:[-*•▪]|\d+[.)])\s+/, "")
    .replaceAll("**", "");
  const tail = value.match(
    new RegExp(
      "^(.+?)\\s*\\(\\s*(\\d+(?:[.,]\\d+)?)\\s*(" +
        unitSource() +
        "|[\\p{L}µ]*)\\s*\\)$",
      "iu",
    ),
  );
  if (tail)
    return {
      name: tail[1].trim(),
      n: tail[2].replace(",", "."),
      unit: tail[3],
    };
  const head = value.match(
    new RegExp(
      "^(\\d+(?:[.,]\\d+)?)(?:\\s*(" + unitSource() + ")\\s+|\\s+)(.+)$",
      "iu",
    ),
  );
  return head
    ? {
        name: head[3].trim(),
        n: head[1].replace(",", "."),
        unit: head[2] || "",
      }
    : { name: value };
}
function highlightAllocations(text) {
  return text.replace(allocationPattern(), (full, word) =>
    full.includes("**")
      ? full
      : word + " **" + full.slice(word.length).trim() + "**",
  );
}
function guidedFrames(steps, language) {
  const frames = [],
    sentences = [];
  const segmenter =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(language || "en", { granularity: "sentence" })
      : null;
  function flush() {
    for (
      let i = 0;
      i < Math.max(1, sentences.length - 1) && sentences.length;
      i++
    ) {
      frames.push({
        index: sentences[i].index,
        text: sentences
          .slice(i, i + 2)
          .map((s) => s.text)
          .join(" "),
      });
    }
    sentences.length = 0;
  }
  for (const step of steps) {
    if (/\[timer:|!\[photo\]|\*\*|__|\+\+|~~|https?:\/\//i.test(step.text)) {
      flush();
      frames.push(step);
      continue;
    }
    const parts = segmenter
      ? Array.from(segmenter.segment(step.text), (x) => x.segment)
      : step.text.split(/(?<=[.!?])\s+/);
    for (const part of parts)
      if (part.trim()) sentences.push({ index: step.index, text: part.trim() });
  }
  flush();
  return frames;
}
function duration(text) {
  const match = text
    .trim()
    .match(
      /^(\d{1,6})(?::([0-5]\d))?\s*(h|hours?|stunden?|std|min|minutes?|minuten?|s|sec|seconds?|sekunden?|sek)$/i,
    );
  if (!match) return 0;
  const [, whole, part, unit] = match;
  const factor = /^(h|st)/i.test(unit) ? 3600 : /^m/i.test(unit) ? 60 : 1;
  if (part !== undefined && factor === 1) return 0;
  return +whole * factor + (Number(part || 0) * factor) / 60;
}
function timerLabel(seconds) {
  const n = Math.abs(seconds);
  return (
    (seconds < 0 ? "−" : "") +
    Math.floor(n / 60) +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
function isInstruction(r) {
  return r.type === "instructions";
}
function ordered(rows) {
  return rows.filter(isInstruction).sort((a, b) => a.order - b.order);
}
function cookingRows(rows) {
  if (rows.some(isInstruction)) return rows;
  let order = 0;
  return rows.map((r) =>
    r.type === "list" ? { ...r, type: "instructions", order: ++order } : r,
  );
}
function parseIngredients(raw) {
  if (!raw) return [];
  if (raw.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Fall through to the legacy line-based format.
    }
  }
  return lines(raw).map((line) => {
    const [name, n, unit, policy, group, alias] = line
      .split("|")
      .map((v) => v.trim());
    return { name, n, unit, policy, group, alias };
  });
}
function calculate(d, portions = +d.base || 1, choices = {}) {
  const base = +d.base || 1,
    items = [],
    steps = [],
    issues = [],
    aliases = new Map();
  function add(
    name,
    n,
    unit = "",
    policy = "",
    group = "",
    alias = "",
    labels,
  ) {
    const entry = lookupIngredient(name);
    unit = unitForm(unit || entry?.unit || "");
    policy = policy || entry?.policy || "";
    if (!n && entry && !labels) name = entry.name;
    const variants = Array.isArray(labels)
      ? labels.filter((x) => typeof x === "string")
      : ingredientLabels(entry);
    const item = {
      name,
      n,
      unit,
      policy: policy || (/^eggs?$/i.test(name) ? "whole" : "exact"),
      group,
      used: 0,
      allocated: false,
    };
    items.push(item);
    for (const key of [...variants, alias, name, name.split(" (")[0]])
      if (key) aliases.set(key.toLowerCase(), item);
    return item;
  }
  for (const [rowIndex, item] of parseIngredients(d.ingredients).entries()) {
    if (
      !item.name ||
      (item.n && (!Number.isFinite(Number(item.n)) || Number(item.n) < 0))
    )
      issues.push(item.name || translate("Missing ingredient name"));
    else
      add(
        item.name,
        item.n,
        item.unit,
        item.policy,
        item.group,
        item.alias,
        item.labels,
      ).rowIndex = rowIndex;
  }
  const active = Object.values(choices).filter((x) => x > 0).length;
  const rounded = (item, n) => {
    if (item.policy === "whole" && Math.abs(n - Math.round(n)) > 1e-8)
      issues.push(item.name);
    return item.policy === "up" ? Math.ceil(n - 1e-9) : +n.toFixed(5);
  };
  const pattern = allocationPattern(aliases.keys());
  for (const [index, line] of lines(d.steps).entries()) {
    const match = line.match(/^\[(?!timer:)([^\]]+)\]\s*/i);
    const key = match?.[1],
      amount =
        key && key !== "multiple" ? (choices[key] ?? portions) : portions;
    if (key === "multiple" && active < 2) continue;
    const text = line
      .slice(match?.[0].length || 0)
      .replace(pattern, (full, word, n, unit) => {
        const item = aliases.get(word.toLowerCase()) || add(word, "", unit);
        item.allocated = true;
        if (!amount) return "";
        if (!item.unit) item.unit = unitForm(unit);
        if (unit && item.unit.toLowerCase() !== unitForm(unit).toLowerCase())
          issues.push(translate("Units for ") + word);
        const scaled = rounded(
          item,
          +n.replace(",", ".") * (item.policy === "fixed" ? 1 : amount / base),
        );
        item.used += scaled;
        return (
          word +
          " **(" +
          scaled +
          (item.unit ? " " + unitForm(item.unit, scaled) : "") +
          ")**"
        );
      });
    if (amount)
      steps.push({
        index,
        text: (key && key !== "multiple" ? key + " · " : "") + text,
      });
  }
  const totals = new Map();
  for (const item of items) {
    if (
      item.allocated &&
      item.n &&
      Number(item.n) > 0 &&
      !lines(d.variations).length &&
      Math.abs(
        item.used -
          rounded(
            item,
            +item.n * (item.policy === "fixed" ? 1 : portions / base),
          ),
      ) > 0.00001
    )
      issues.push(item.name + translate(" allocation mismatch"));
    const n = item.allocated
      ? item.used
      : rounded(
          item,
          Number(item.n || 0) * (item.policy === "fixed" ? 1 : portions / base),
        );
    if (!n && item.allocated) continue;
    const name = item.name;
    const k = name + "|" + item.unit;
    totals.set(k, { name, unit: item.unit, n: (totals.get(k)?.n || 0) + n });
  }
  const list =
    "<ul>" +
    [...totals.values()]
      .map(
        (x) =>
          "<li>" +
          esc(x.name) +
          " <b>" +
          esc(x.n ? +x.n.toFixed(4) : "") +
          " " +
          esc(unitForm(x.unit, +x.n.toFixed(4))) +
          "</b></li>",
      )
      .join("") +
    "</ul>";
  return { items, list, steps, issues };
}
function renderListManager() {
  app.innerHTML =
    "<div class=row><h1 class=pushRight>" +
    translate("Manage lists") +
    "</h1>" +
    btn(translate("Add new"), "newList", true) +
    "</div><div id=listRows></div>";
  for (const [key, title] of listEntries()) {
    const row = document.createElement("div");
    row.className = "row listRow";
    const open = document.createElement("button");
    open.textContent = title + " (" + (state.lists?.[key]?.length || 0) + ")";
    open.onclick = () => library(false, false, key);
    row.append(open);
    for (const [op, label] of [
      ["copy_list", "Copy"],
      ["rename_list", "Rename"],
      ["delete_list", "Delete"],
    ]) {
      if (op !== "copy_list" && key === "favorites") continue;
      const button = document.createElement("button");
      button.textContent = translate(label);
      button.onclick = () => listDialog(op, key, title);
      row.append(button);
    }
    el("listRows").append(row);
  }
}
async function listDialog(op, key = "", title = "") {
  const update = async (name) => {
    await pendingMembership;
    const result = await post(op, { list: key, name });
    Object.assign(state, {
      lists: result.lists,
      listNames: result.listNames,
      featuredList: result.featuredList,
    });
    if (el("homeContent")) renderHome();
    if (el("featuredList")) fillFeatured(val("featuredList"));
    renderNavigation();
    if (el("listRows")) renderListManager();
    if (el("marksChoices")) renderMarks();
    feedback("Changes saved");
  };
  if (op === "delete_list") {
    if (
      await ask(
        translate("Delete this list? Recipes will be kept.") + " " + title,
      )
    ) {
      try {
        await update("");
      } catch (error) {
        showError(error.message);
      }
    }
    return;
  }
  const heading = {
    create_list: "New list",
    copy_list: "Copy list",
    rename_list: "Rename list",
  }[op];
  formDialog(
    heading,
    (op === "copy_list" ? "<p>" + esc(title) + "</p>" : "") +
      input("listName", translate("Name"), op === "rename_list" ? title : ""),
    "Save",
    () => update(val("listName")),
  );
  el("listName").maxLength = 80;
  el("listName").required = true;
}
function renderMarks() {
  const panel = el("marksChoices");
  panel.replaceChildren();
  for (const [key] of listEntries()) {
    if (key === "favorites") continue;
    const button = document.createElement("button");
    button.id = "mark-" + key;
    panel.append(button);
  }
  membershipButtons();
}
let pendingMembership = null;
function membershipButtons(id = current.id, panel = null) {
  for (const [key, label] of listEntries()) {
    const button = panel
      ? panel.querySelector('[data-list="' + key + '"]')
      : el("mark-" + key);
    if (!button) continue;
    const marked = state.lists?.[key]?.includes(id) ?? false;
    button.setAttribute("aria-pressed", String(marked));
    button.textContent = panel
      ? (marked ? "✓ " : "") + label
      : (key === "favorites" ? (marked ? "★ " : "☆ ") : marked ? "✓ " : "") +
        (key === "favorites" ? translate("Favorite") : label);
    button.disabled = !!pendingMembership;
    button.onclick = async () => {
      if (pendingMembership) return;
      const lists = (state.lists ??= {});
      pendingMembership = post("membership", {
        id,
        list: key,
        enabled: marked ? "no" : "yes",
      })
        .then(() => {
          const ids = new Set(lists[key]);
          if (marked) ids.delete(id);
          else ids.add(id);
          lists[key] = [...ids];
          if (el("homeContent")) renderHome();
          feedback("Changes saved");
        })
        .catch((error) => showError(error.message))
        .finally(() => {
          pendingMembership = null;
          if (el("mark-favorites")) membershipButtons();
          const treePanel = el("treeLists");
          if (treePanel)
            membershipButtons(Number(treePanel.dataset.recipe), treePanel);
        });
      membershipButtons(id, panel);
      await pendingMembership;
    };
  }
}
function readerMenu(key, label, items) {
  return (
    '<div class=manageMenu><button class=manageToggle aria-expanded="false" aria-label="' +
    esc(translate(label)) +
    '" aria-controls="' +
    key +
    'Choices">' +
    (key === "marks" ? "▾" : translate(label) + " ▾") +
    '</button><div class=manageOptions id="' +
    key +
    'Choices" hidden>' +
    items +
    "</div></div>"
  );
}
async function read(id) {
  if (!(await navigate("read", id))) return;
  current = find(id);
  if (!current) return library();
  step = 0;
  const d = current.data;
  app.innerHTML =
    "<small>" +
    categoryText(d) +
    " · " +
    esc(d.language) +
    "" +
    translate(" (authored in)") +
    "</small><h1>" +
    esc(d.title) +
    "</h1>" +
    (d.description
      ? "<p class=recipeDescription>" + esc(d.description) + "</p>"
      : "") +
    '<div class="row readerActions">' +
    btn(translate("Layout"), "toggleLayout") +
    btn(translate("Keep awake"), "awake") +
    '<button id=cookingToggle class=primary data-action="cook">' +
    translate("Start cooking") +
    "</button>" +
    readerMenu(
      "more",
      "More",
      (state.staff
        ? btn(translate("Edit"), "edit:" + id) +
          btn(translate("Copy"), "copyRecipe") +
          btn(translate("History"), "historyList")
        : "") + btn(translate("Export"), "exportRecipe"),
    ) +
    (current.draft
      ? ""
      : '<div class=starGroup><button id="mark-favorites"></button>' +
        readerMenu("marks", "Lists", "") +
        "</div>") +
    "</div><div class=row id=options>" +
    input("portions", translate("Portions"), d.base || 1, "number") +
    '</div><div id=layout class="' +
    (localStorage.split === "yes" ? "split" : "") +
    '"><section id="ingredientPanel" class="ingredientPanel"><h2>' +
    esc(
      withIngredients(sections(d)).find((f) => f.type === "ingredients").name,
    ) +
    "</h2><div id=amounts></div></section><section>" +
    (current.image
      ? '<img src="/photo/' + id + '/"><small>' + esc(d.caption) + "</small>"
      : "") +
    (sections(d).length
      ? '<div id="renderedSections"></div><pre>'
      : (d.notes
          ? "<h2>" +
            translate("Cooking notes") +
            "</h2><ul>" +
            lines(d.notes)
              .map((x) => "<li>" + fmt(x) + "</li>")
              .join("") +
            "</ul>"
          : "") +
        "<h2>" +
        translate("Preparation") +
        "</h2><ol id=instructions></ol><pre>") +
    fmt(d.comments) +
    "\n" +
    fmt(d.extras) +
    "\n" +
    fmt(d.translations) +
    "</pre>" +
    String(d.links || "")
      .split(",")
      .map((x) =>
        find(+x) ? btn(find(+x).data.title, "read:" + Number(x)) : "",
      )
      .join("") +
    "</section></div><div id=guided hidden></div>";
  app
    .querySelectorAll(".readerActions .manageMenu")
    .forEach((menu) => bindHeaderMenu(menu, null));
  if (!current.draft) renderMarks();
  if (page.portions) el("portions").value = page.portions;
  el("options").oninput = () => {
    page.portions = val("portions");
    replacePage();
    update();
  };
  update();
  if (page.frame != null) guide(page.frame);
}
let plan;
function update() {
  const d = current.data;
  plan = calculate(d, +val("portions"));
  plan.frames = guidedFrames(plan.steps, state.language);
  if (+val("portions") <= 0) plan.issues.push(translate("Portions"));
  el("amounts").innerHTML = plan.issues.length
    ? translate("Choose compatible portions or units for ") +
      esc(plan.issues.join(", "))
    : plan.list;
  if (el("renderedSections")) {
    const panel = el("ingredientPanel");
    el("renderedSections").innerHTML = renderSections(d);
    placeIngredients(panel);
  } else
    el("instructions").innerHTML = plan.issues.length
      ? ""
      : plan.steps.map((s) => "<li>" + stepText(s) + "</li>").join("");
  if (!el("guided").hidden) guide(step);
}
function stepText(s) {
  let buttons = "",
    ordinal = 0;
  const text = s.text.replace(/\[timer:([^\]\n]+)\]/gi, (token, label) => {
    const seconds = duration(label);
    if (!seconds) return token;
    buttons +=
      " " +
      btn("◷ " + label, "timer:" + s.index + ":" + seconds + ":" + ordinal++);
    return label;
  });
  return fmt(text) + buttons;
}
function guide(i) {
  const g = el("guided");
  const exit = i < 0 || !plan.frames.length || plan.issues.length;
  el("cookingToggle").textContent = translate(
    exit ? "Start cooking" : "Exit cooking view",
  );
  if (exit) {
    if (i < 0 && savedCooking()?.id === current.id)
      localStorage.removeItem(cookingKey());
    delete page.frame;
    replacePage();
    g.hidden = true;
    el("layout").hidden = false;
    return;
  }
  step = Math.min(i, plan.frames.length - 1);
  if (!current.draft)
    localStorage.setItem(
      cookingKey(),
      JSON.stringify({
        id: current.id,
        version: current.version,
        step,
        total: plan.frames.length,
        portions: val("portions"),
      }),
    );
  page.frame = step;
  replacePage();
  g.hidden = false;
  el("layout").hidden = true;
  g.innerHTML =
    "<section>" +
    translate("Step ") +
    "" +
    (step + 1) +
    translate(" of ") +
    plan.frames.length +
    "<p class=step>" +
    stepText(plan.frames[step]) +
    "</p>" +
    fmt(current.data.comments) +
    '</section><div class="row bar">' +
    btn("←", "previousStep") +
    btn(translate("All steps"), "endGuide") +
    btn(
      step === plan.frames.length - 1 ? translate("Finish") : "→",
      step === plan.frames.length - 1 ? "endGuide" : "nextStep",
      true,
    ) +
    "</div>";
  let start;
  g.ontouchstart = (e) => (start = e.touches[0].clientX);
  g.ontouchend = (e) => {
    const delta = start - e.changedTouches[0].clientX;
    if (Math.abs(delta) > 60) guide(Math.max(0, step + Math.sign(delta)));
  };
}
async function awake(b) {
  if (lock && !lock.released) {
    await lock.release();
    return;
  }
  lock = await navigator.wakeLock.request("screen");
  b.textContent = translate("Awake ✓");
  lock.onrelease = () => (b.textContent = translate("Keep awake"));
}
let audio,
  timers = [],
  clockDelta = 0;
function expiryOptions(selected, inherit = false) {
  const choices = { keep: "Continue below zero", remove: "Remove at zero" };
  if (inherit) choices.default = "Use my preference";
  return (
    "<label>" +
    translate("When time runs out") +
    '<select id="timerExpiry">' +
    (inherit ? ["default", "keep", "remove"] : ["keep", "remove"])
      .map(
        (key) =>
          '<option value="' +
          key +
          '" ' +
          (selected === key ? "selected" : "") +
          ">" +
          translate(choices[key]) +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function timer(index, seconds, slot) {
  const recipe = current.id;
  const key = recipe + "-" + index + (slot ? "-" + slot : "");
  const meta = state.overrides._timers;
  formDialog(
    "Start timer",
    "<p>" +
      timerLabel(seconds) +
      "</p>" +
      input(
        "timerOffset",
        translate("Adjustment in seconds · blank uses your default") +
          " (" +
          state.offset +
          " s)",
        state.overrides[key] ?? "",
        "number",
      ) +
      expiryOptions(meta?.modes?.[key] || "default", true),
    "Start timer",
    async () => {
      if (window.AudioContext && localStorage.sound !== "off") {
        try {
          audio ??= new AudioContext();
          audio.resume().catch(() => {});
        } catch {
          audio = null;
        }
      }
      restoreTimers(
        await post("start_timer", {
          recipe,
          step: index,
          slot,
          seconds,
          offset: val("timerOffset"),
          expiry: val("timerExpiry"),
        }),
      );
      feedback("Timer started");
    },
  );
}
function restoreTimers(result) {
  state.overrides = result.overrides;
  clockDelta = result.now - Date.now();
  timers = result.running.map((t) => ({
    ...t,
    end: t.started + 1000 * t.seconds,
    done: t.started + 1000 * t.seconds <= result.now,
  }));
  el("clock").replaceChildren();
  for (const t of timers) {
    const row = document.createElement("div");
    const title = find(t.recipe)?.data.title || translate("Timer");
    const span = document.createElement("strong");
    const stop = document.createElement("button");
    stop.textContent = translate("Stop");
    stop.onclick = async () =>
      restoreTimers(await post("stop_timer", { id: t.id }));
    row.append(
      title +
        " · " +
        translate("Step ") +
        (t.step + 1) +
        " · " +
        (t.slot + 1) +
        "  ",
      span,
      " ",
      stop,
    );
    el("clock").append(row);
    t.display = span;
  }
  tickTimers();
}
function tickTimers() {
  const now = Date.now() + clockDelta;
  timers = timers.filter((t) => {
    const seconds = Math.ceil((t.end - now) / 1000);
    if (seconds <= 0 && !t.done) {
      t.done = true;
      if (audio && localStorage.sound !== "off") {
        const osc = audio.createOscillator();
        osc.connect(audio.destination);
        osc.start();
        osc.stop(audio.currentTime + 0.5);
      }
    }
    if (seconds <= 0 && !t.keep) {
      t.display.parentElement.remove();
      return false;
    }
    t.display.textContent = timerLabel(seconds);
    return true;
  });
}
setInterval(tickTimers, 500);
async function preferences() {
  if (!(await navigate("preferences"))) return;
  renderPreferences(state.offset, localStorage.sound !== "off");
}
function fillFeatured(selected) {
  const field = el("featuredList");
  field.replaceChildren(new Option(translate("None"), ""));
  for (const [key, label] of listEntries().slice(1))
    field.add(new Option(label, key));
  field.value = selected;
}
function renderPreferences(
  offset,
  sound,
  expiry = state.overrides._timers?.expiry || "keep",
  name = state.displayName || "",
  featured = state.featuredList ?? "to-try",
) {
  app.innerHTML =
    "<h1>" +
    translate("Preferences") +
    "</h1><section>" +
    "<label class=prefRow>" +
    "<span>" +
    translate("Display name") +
    "<br><small>" +
    translate("Optional. Also shown on your recipes.") +
    "</small></span><input id=displayName maxlength=80></label><label class=prefRow>" +
    translate("Featured list") +
    "<select id=featuredList></select></label><label class=prefRow>" +
    translate("Interface language") +
    ' <select id="interfaceLanguage">' +
    languageOptions(state.language, true) +
    "</select></label>" +
    "<label class=prefRow>" +
    translate("Color scheme") +
    '<select id="schemeChoice"><option value="botanical">' +
    translate("Botanical") +
    '</option><option value="alpine">' +
    translate("Alpine Blue") +
    '</option><option value="cornflower">' +
    translate("Cornflower") +
    "</option></select></label><label class=prefRow>" +
    translate("Appearance") +
    '<select id="appearanceChoice"><option value="auto">' +
    translate("Automatic") +
    '</option><option value="light">' +
    translate("Light") +
    '</option><option value="dark">' +
    translate("Dark") +
    "</option></select></label>" +
    (state.staff
      ? "<div class=visibilityPrefs>" +
        (state.review
          ? check(
              "showOthers",
              translate("Show hidden recipes of other users"),
              state.showOthers,
            )
          : "") +
        check(
          "hideOwn",
          translate("Hide my own hidden recipes"),
          state.hideOwn,
        ) +
        "</div>"
      : "") +
    input(
      "offset",
      translate("Personal timer adjustment in seconds"),
      offset,
      "number",
    ) +
    expiryOptions(expiry) +
    check("sound", translate("Timer sound"), sound) +
    btn(translate("Save"), "savePrefs", true) +
    "</section>";
  window.applyAppearance();
  for (const key of ["showOthers", "hideOwn"]) {
    if (!el(key)) continue;
    el(key).disabled = !!pendingVisibility;
    el(key).onchange = () => {
      pendingVisibility = changeVisibility(key);
    };
  }
  for (const [id, key] of [
    ["schemeChoice", "scheme"],
    ["appearanceChoice", "theme"],
  ]) {
    el(id).onchange = () => {
      localStorage[key] = val(id);
      window.applyAppearance();
      feedback("Changes saved");
    };
  }
  el("displayName").value = name;
  fillFeatured(featured);
  el("interfaceLanguage").onchange = (e) => changeLanguage(e.target.value);
}
let pendingVisibility;
async function changeVisibility(setting) {
  const keys = ["showOthers", "hideOwn"];
  for (const key of keys) if (el(key)) el(key).disabled = true;
  try {
    if (
      setting === "showOthers" &&
      el(setting).checked &&
      !(await ask(
        translate(
          "Show hidden recipes of other users? You might spoil a surprise.",
        ),
      ))
    )
      return;
    const loaded = await post("visibility", { setting, enabled: yes(setting) });
    for (const key of [
      ...keys,
      "rows",
      "review",
      "lists",
      "listNames",
      "featuredList",
    ])
      state[key] = loaded[key];
    current = null;
    results = [];

    el("headerQuery").value = "";
    document.querySelectorAll(".menuSearch input").forEach((field) => {
      field.value = "";
    });
    restoreTimers(loaded);
    feedback("Changes saved");
  } catch (error) {
    showError(error.message);
  } finally {
    pendingVisibility = null;
    for (const key of keys)
      if (el(key)) {
        el(key).disabled = false;
        el(key).checked = !!state[key];
      }
  }
}
let languageSave = Promise.resolve();
function applyLanguage(language) {
  state.language = language;
  german = language === "de";
  document.documentElement.lang = language;
  refreshTypes();
  renderNavigation();

  if (el("interfaceLanguage")) {
    redraw(() =>
      renderPreferences(
        val("offset"),
        el("sound").checked,
        val("timerExpiry"),
        val("displayName"),
        val("featuredList"),
      ),
    );
    el("interfaceLanguage").focus({ preventScroll: true });
  }
}
function changeLanguage(language) {
  applyLanguage(language);
  languageSave = languageSave
    .then(() => post("language", { language }))
    .catch(async (error) => {
      showError(error.message);
      if (state.language === language) {
        const saved = await post("load");
        if (state.language === language) applyLanguage(saved.language);
      }
    });
}
let pendingPreferences = null;
function preferencesChanged() {
  return (
    !!el("interfaceLanguage") &&
    (val("featuredList") !== (state.featuredList ?? "to-try") ||
      val("displayName") !== (state.displayName || "") ||
      val("offset") !== String(state.offset) ||
      val("timerExpiry") !== (state.overrides._timers?.expiry || "keep") ||
      el("sound").checked !== (localStorage.sound !== "off"))
  );
}
async function leavePreferences() {
  if (pendingVisibility) await pendingVisibility;
  if (pendingPreferences && !(await pendingPreferences)) return false;
  if (!preferencesChanged()) return true;
  const choice = await askChoice(
    translate("You have unsaved preferences. Save before leaving?"),
    "Save",
    true,
  );
  if (choice === "discard") {
    renderPreferences(state.offset, localStorage.sound !== "off");
    return true;
  }
  return choice === "yes" && (await savePrefs()) && !preferencesChanged();
}
async function signOut() {
  if (el("interfaceLanguage") && !(await leavePreferences())) return;
  await post("logout");
  location.reload();
}
document.addEventListener("keydown", (event) => {
  if (
    !el("interfaceLanguage") ||
    !(event.ctrlKey || event.metaKey) ||
    event.key.toLowerCase() !== "s" ||
    event.altKey ||
    event.shiftKey
  )
    return;
  event.preventDefault();
  if (!event.repeat && !document.querySelector("dialog[open]")) savePrefs();
});
function savePrefs() {
  pendingPreferences ??= persistPreferences()
    .then(() => true)
    .catch((error) => {
      showError(error.message);
      return false;
    })
    .finally(() => {
      pendingPreferences = null;
    });
  return pendingPreferences;
}
async function persistPreferences() {
  const sound = yes("sound") === "yes" ? "on" : "off";
  const field = el("offset");
  if (field.validity.badInput)
    throw Error("Check timer duration and adjustment (±86400 seconds).");
  const raw = field.value;
  const offset = +raw;
  const name = val("displayName"),
    featuredList = val("featuredList");
  const result = await post("timer", {
    offset,
    expiry: val("timerExpiry"),
    displayName: name.trim(),
    featuredList,
  });
  state.displayName = name.trim();
  showIdentity();
  state.featuredList = featuredList;
  if (el("displayName") && val("displayName") === name)
    el("displayName").value = state.displayName;
  if (el("offset") === field && field.value === raw)
    field.value = String(offset);
  state.offset = offset;
  state.overrides = result.overrides;
  localStorage.sound = sound;
  feedback("Changes saved");
}
async function historyList() {
  if (
    (!editing && page.name !== "read") ||
    !state.staff ||
    !current.id ||
    el("revisionView")
  )
    return;
  const view = page;
  const { versions } = await post("history", { id: current.id });
  if (page !== view || el("revisionView")) return;
  if (dirty && !current.draft) versions.unshift(current.data);
  const docs = [editing ? documentData() : current.data, ...versions];
  const dialog = document.createElement("dialog");
  dialog.id = "revisionView";
  dialog.setAttribute("aria-labelledby", "revisionHeading");
  dialog.innerHTML =
    "<div class=row><h1 id=revisionHeading>" +
    translate("History") +
    "</h1><button autofocus>" +
    translate("Close") +
    "</button></div><div class=revisionGrid><aside></aside><section></section></div>";
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  const list = dialog.querySelector("aside"),
    preview = dialog.querySelector("section");
  function select(index) {
    const d = docs[index];
    [...list.querySelectorAll("button")].forEach((item, i) =>
      item.setAttribute("aria-pressed", String(index === i)),
    );
    const rows = sections(d);
    preview.innerHTML =
      "<h2>" +
      esc(d.title || translate("Untitled draft")) +
      "</h2><small>" +
      categoryText(d) +
      " · " +
      esc(d.tags) +
      " · " +
      translate("Portions") +
      " " +
      esc(d.base || 1) +
      "</small><p>" +
      esc(d.description) +
      "</p>" +
      "<h3>" +
      translate("Ingredients") +
      "</h3>" +
      calculate(d).list +
      (rows.length
        ? rows
            .filter((r) => r.type !== "ingredients")
            .map(
              (r) =>
                "<h3>" +
                esc(r.name) +
                "</h3><pre>" +
                fmt(r.value || "") +
                "</pre>",
            )
            .join("")
        : "<pre>" + fmt(d.notes) + "\n" + fmt(d.steps) + "</pre>") +
      [
        ["Cooking comments", d.comments],
        ["Editing comments", d.editorial],
        ["Additional sections", d.extras],
        ["Manual translations", d.translations],
        ["Caption", d.caption],
        ["Related recipe IDs, comma separated", d.links],
      ]
        .filter(([, v]) => v)
        .map(
          ([label, v]) =>
            "<h3>" + translate(label) + "</h3><pre>" + fmt(v) + "</pre>",
        )
        .join("");
    if (index) {
      const use = document.createElement("button");
      use.textContent = translate("Use in editor");
      use.onclick = async () => {
        dialog.close();
        if (!editing) await edit(current.id);
        if (editing) restoreRevision(d);
      };
      preview.prepend(use);
    }
    preview.scrollTop = 0;
  }
  docs.forEach((d, i) => {
    const item = document.createElement("button");
    item.textContent = i
      ? translate("Version") + " " + (docs.length - i)
      : translate(editing ? "Current editor" : "Current version");
    item.title = d.title || "";
    item.onclick = () => select(i);
    list.append(item);
  });
  if (!versions.length) list.append(translate("No earlier revisions"));
  document.body.append(dialog);
  select(0);
  dialog.showModal();
}
function restoreRevision(doc) {
  for (const k of fields) el(k).value = doc[k] || "";
  drawPlacements();
  drawIngredients(doc);
  drawSections(doc);
  el("title").dispatchEvent(new Event("input", { bubbles: true }));
}

function snippet(text) {
  const plain = (text || "").trim().replace(/\s+/g, " ");
  if (!plain) return "";
  const part = plain
    .split(/(?<=[.!?])\s+/)
    .slice(0, 3)
    .join(" ")
    .slice(0, 220);
  return (
    "<p class=snippet>" +
    esc(part) +
    (part.length < plain.length ? "…" : "") +
    "</p>"
  );
}
function displayPath(path) {
  return path
    .split("/")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("/");
}
function categoryText(data) {
  return esc(
    lines(data.category).map(displayPath).join(" · ") ||
      translate("Uncategorized"),
  );
}
function templateHint() {
  const select = el("form");
  select.title = select.selectedOptions[0]?.title || "";
  let hint = el("templateHint");
  if (!hint) {
    hint = document.createElement("small");
    hint.id = "templateHint";
    select.after(hint);
  }
  hint.textContent = select.title;
  hint.hidden = !select.title;
}
function drawPlacements() {
  const chosen = new Set(lines(val("category")).map((v) => v.trim()));
  const box = el("placements");
  const placementPaths = [...new Set([...(state.categories || []), ...chosen])];
  box.innerHTML =
    "<strong>" +
    translate("Categories") +
    "</strong><div>" +
    placementPaths
      .map((path, i) =>
        check("placement" + i, displayPath(path), chosen.has(path)),
      )
      .join("") +
    "</div><small>" +
    translate("No selection means Uncategorized.") +
    "</small>";
  box.querySelectorAll("input").forEach(
    (field, i) =>
      (field.oninput = () => {
        const path = placementPaths[i];
        if (field.checked) chosen.add(path);
        else chosen.delete(path);
        el("category").value = [...chosen].join("\n");
      }),
  );
}
function tagList(text) {
  return (text || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}
function setupTags() {
  const field = el("tags"),
    list = el("tagOptions");
  field.autocomplete = "off";
  field.setAttribute("role", "combobox");
  field.setAttribute("aria-controls", list.id);
  field.setAttribute("aria-autocomplete", "list");
  let matches = [],
    index = 0;
  function close() {
    matches = [];
    list.replaceChildren();
    field.setAttribute("aria-expanded", "false");
    field.removeAttribute("aria-activedescendant");
  }
  function highlight() {
    [...list.children].forEach((item, i) =>
      item.setAttribute("aria-selected", String(i === index)),
    );
    field.setAttribute("aria-activedescendant", "tagOption" + index);
    list.children[index]?.scrollIntoView?.({ block: "nearest" });
  }
  function accept(i) {
    field.value =
      [
        ...tagList(field.value.slice(0, field.value.lastIndexOf(",") + 1)),
        matches[i],
      ].join(", ") + ", ";
    close();
    field.focus();
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  close();
  field.oninput = () => {
    close();
    const parts = field.value
        .toLowerCase()
        .split(",")
        .map((x) => x.trim()),
      prefix = parts.pop();
    if (!prefix) return;
    matches = (state.tagNames || []).filter(
      (t) =>
        t.toLowerCase().startsWith(prefix) && !parts.includes(t.toLowerCase()),
    );
    if (!matches.length) return;
    index = 0;
    field.setAttribute("aria-expanded", "true");
    matches.forEach((v, i) => {
      const item = document.createElement("button");
      item.id = "tagOption" + i;
      item.type = "button";
      item.tabIndex = -1;
      item.setAttribute("role", "option");
      item.textContent = v;
      item.onmousedown = (e) => e.preventDefault();
      item.onclick = () => accept(i);
      list.append(item);
    });
    highlight();
  };
  field.onblur = () => setTimeout(close, 180);
  field.onkeydown = (e) => {
    if (!matches.length || e.isComposing) return;
    if (!["ArrowUp", "ArrowDown", "Enter", "Escape"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "Escape") return close();
    if (e.key === "Enter") return accept(index);
    index =
      (index + (e.key === "ArrowUp" ? -1 : 1) + matches.length) %
      matches.length;
    highlight();
  };
}
async function catalogChange(
  op,
  old,
  name,
  choices = [],
  kind = "category",
  source,
) {
  const view = page;
  await post("catalog", {
    op,
    old,
    name,
    kind,
    ...(source ? { source } : {}),
    choices: JSON.stringify(choices),
  });
  const loaded = await post("load");
  if (view !== page) return;
  state = loaded;
  if (op === "move" || op === "assign") {
    const expanded = (page.expanded || []).map((path) =>
      op === "move" && inFolder(path, old)
        ? name + path.slice(old.length)
        : path,
    );
    const parts = (op === "move" ? name : old).split("/");
    page.expanded = [
      ...new Set([
        ...expanded,
        ...parts.map((_, i) => parts.slice(0, i + 1).join("/")),
      ]),
    ];
    replacePage();
  }
  if (kind === "category" && op === "add" && old) {
    page.expanded = [...new Set([...(page.expanded || []), old])];
    replacePage();
  }
  if (view.name === "read") {
    if (!find(view.args[0])) return library();
    return redraw(() => read(view.args[0]));
  }
  if (view.name === "library") {
    drawTree(false);
    if (el("resultCount")) return search();
    renderHome();
    return;
  }
  await redraw(kind === "tags" ? tagDictionary : categories);
}
function decision(row, choice = "keep") {
  return { id: row.id, version: row.version, choice };
}
async function tagDictionary() {
  if (!state.manager || !(await navigate("tagDictionary"))) return;
  app.innerHTML =
    "<h1>" +
    translate("Tags") +
    "</h1><section><div class=row>" +
    input("newTag", translate("New tag")) +
    "<button class=primary id=addTag>" +
    translate("Add") +
    "</button></div><div id=tagRows></div></section>";
  el("addTag").onclick = () =>
    catalogChange("add", "", val("newTag"), [], "tags");
  (state.tagNames || []).forEach((tag, i) => {
    const rows = state.rows.filter((x) =>
      tagList(x.data.tags).some((t) => t.toLowerCase() === tag.toLowerCase()),
    );
    const line = document.createElement("div");
    line.className = "row tagLine";
    line.innerHTML =
      input("tag" + i, tag + " · " + rows.length, tag) +
      "<button>" +
      translate("Rename or merge") +
      "</button><button>" +
      translate("Remove") +
      "</button>";
    const change = async (op) => {
      const name = op === "rename" ? val("tag" + i).trim() : "";
      if (op === "rename" && !name) return;
      if (
        await ask(
          (name ? tag + " → " + name : translate("Remove") + " " + tag) +
            "\n" +
            translate("Affected recipes and drafts") +
            ": " +
            rows.length +
            "\n" +
            rows
              .slice(0, 10)
              .map((r) => r.data.title)
              .join("\n"),
        )
      )
        await catalogChange(
          op,
          tag,
          name,
          rows.map((r) => decision(r)),
          "tags",
        );
    };
    const buttons = line.querySelectorAll("button");
    buttons[0].onclick = () => change("rename");
    buttons[1].onclick = () => change("remove");
    el("tagRows").append(line);
  });
}
function recipeDecision(row, remaining, canKeep) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirmation";
    dialog.setAttribute("aria-labelledby", "removeTitle");
    dialog.innerHTML =
      "<form method=dialog><h2 id=removeTitle>" +
      esc(row.data.title) +
      "</h2><p>" +
      translate(
        canKeep
          ? "Keep the recipe outside these categories or delete it everywhere?"
          : "Delete this uncategorized recipe everywhere?",
      ) +
      "</p>" +
      (remaining
        ? check(
            "applyRest",
            translate("Apply to all remaining") + " (" + remaining + ")",
            false,
          )
        : "") +
      "<div class=row><button value=cancel autofocus>" +
      translate("Cancel") +
      "</button>" +
      (canKeep
        ? "<button value=keep>" +
          translate("Remove from category") +
          "</button>"
        : "") +
      "<button value=delete>" +
      translate("Delete everywhere") +
      "</button></div></form>";
    dialog.onclose = () => {
      const all = !!el("applyRest")?.checked;
      dialog.remove();
      resolve({ choice: dialog.returnValue, all });
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
async function removeRecipes(rows, path, subtree) {
  if (
    subtree &&
    !(await ask(
      translate("Delete this category and all subcategories?") +
        "\n" +
        path +
        "\n" +
        translate("Recipes") +
        ": " +
        rows.length,
    ))
  )
    return;
  let rest;
  const choices = [];
  for (const row of rows) {
    const result =
      rest ||
      (await recipeDecision(row, rows.length - choices.length - 1, !!path));
    if (!["delete", "keep"].includes(result.choice)) return;
    if (result.all) rest = result;
    choices.push(decision(row, result.choice));
  }
  await catalogChange(subtree ? "remove" : "detach", path, "", choices);
}

async function categories() {
  if (!state.manager || !(await navigate("categories"))) return;
  app.innerHTML =
    "<h1>" +
    translate("Categories") +
    "</h1><section><div class=row>" +
    input("newFolder", translate("New category")) +
    "<label>" +
    translate("Parent category") +
    '<select id=parentFolder><option value="">' +
    translate("Top level") +
    "</option></select></label><button class=primary id=addFolder>" +
    translate("Add") +
    "</button></div><p>" +
    translate(
      "Select recipes in a folder, then drag or add them to another category.",
    ) +
    "</p><div id=folders></div></section>";
  el("addFolder").onclick = () =>
    catalogChange("add", val("parentFolder"), val("newFolder"));
  drawTree(true);
}
function withTree(list) {
  const content = document.createElement("div");
  content.append(...app.childNodes);
  app.innerHTML =
    '<div class="cookbook browseTree"><section id=folders></section></div>';
  app.firstChild.append(content);
  drawTree(false, list);
}
function treeIcon(folder) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "treeIcon");
  svg.innerHTML = folder
    ? '<path d="M2 6Q2 4 4 4H10L13 7H20Q22 7 22 9V18Q22 20 20 20H4Q2 20 2 18Z"/>'
    : '<path d="M5 2H14L19 7V22H5ZM14 2V8H19M8 12H16M8 16H15"/>';
  return svg;
}
function bindDescription(button, text) {
  function close() {
    el("recipeTip")?.remove();
  }
  button.onpointerenter = (e) => {
    if (e.pointerType !== "mouse") return;
    close();
    const tip = document.createElement("div");
    tip.id = "recipeTip";
    tip.innerHTML = snippet(text);
    button.append(tip);
    const r = button.getBoundingClientRect(),
      width = tip.offsetWidth;
    tip.style.left =
      Math.max(
        6,
        r.right + width + 12 < innerWidth ? r.right + 8 : r.left - width - 8,
      ) + "px";
    tip.style.top =
      Math.max(6, Math.min(innerHeight - tip.offsetHeight - 6, r.top)) + "px";
  };
  button.addEventListener("pointerleave", close);
  button.addEventListener("pointerdown", close);
}
function drawTree(manage, list = null) {
  const compare = new Intl.Collator(state.language || "en", {
    numeric: true,
    sensitivity: "base",
  }).compare;
  const ids = list ? new Set(state.lists?.[list]) : null;
  const root = el("folders"),
    recipes = state.rows
      .filter((x) => !x.draft && (!ids || ids.has(x.id)))
      .sort((a, b) => compare(a.data.title, b.data.title));
  const needed = new Set();
  if (list)
    for (const recipe of recipes) {
      const assigned = lines(recipe.data.category)
        .map((v) => v.trim())
        .filter(Boolean);
      if (!assigned.length) needed.add("");
      for (const path of assigned) {
        const parts = path.split("/");
        while (parts.length) {
          needed.add(parts.join("/"));
          parts.pop();
        }
      }
    }
  const paths = [...(list ? needed : state.categories || [])].sort((a, b) =>
    compare(displayPath(a), displayPath(b)),
  );
  const folders = new Map(),
    selection = new Set();
  let draggingRecipe = false,
    moving = null,
    source = null,
    anchor = null;
  root.innerHTML = "<h2>" + translate("Categories") + "</h2>";
  if (root.closest(".browseTree")) {
    const toggle = document.createElement("button");
    toggle.className = "treeToggle";
    toggle.textContent = translate("Categories");
    toggle.setAttribute("aria-expanded", "false");
    toggle.onclick = () =>
      toggle.setAttribute(
        "aria-expanded",
        String(root.classList.toggle("showFolders")),
      );
    root.classList.remove("showFolders");
    root.prepend(toggle);
  }
  const toolbar = document.createElement("div");
  if (manage) {
    toolbar.className = "row treeTools";
    toolbar.innerHTML =
      '<span role=status></span><select id=destination aria-label="' +
      translate("Category") +
      '"></select><button>' +
      translate("Add to category") +
      "</button><button>" +
      translate("Delete selected") +
      "</button>";
    root.append(toolbar);
    const top = document.createElement("div");
    top.id = "topDrop";
    top.textContent = translate("Move to top level");
    top.hidden = true;
    toolbar.append(top);
    top.ondragover = (e) => {
      if (moving) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }
    };
    top.ondrop = (e) => {
      e.preventDefault();
      if (moving) dropFolder("");
    };
    for (const path of paths) {
      el("parentFolder").add(new Option(displayPath(path), path));
      el("destination").add(new Option(displayPath(path), path));
    }
    toolbar.querySelectorAll("button")[0].onclick = () =>
      assign(val("destination"));
    toolbar.querySelectorAll("button")[1].onclick = () =>
      removeRecipes([...selection], source, false);
    app.onkeydown = (e) => {
      if (
        e.key !== "Delete" ||
        e.repeat ||
        !selection.size ||
        e.target.closest("input:not([type=checkbox]),textarea,select") ||
        document.querySelector("dialog[open]")
      )
        return;
      e.preventDefault();
      removeRecipes([...selection], source, false);
    };
    refresh();
  }
  function refresh() {
    for (const button of root.querySelectorAll(".treeRecipe")) {
      const on =
        source === button.dataset.path &&
        selection.has(find(+button.dataset.recipe));
      button.setAttribute("aria-pressed", String(on));
      button.parentElement.querySelector("input").checked = on;
    }
    toolbar.firstChild.textContent =
      translate("Selected") + " · " + selection.size;
    const buttons = toolbar.querySelectorAll("button");
    buttons[0].disabled = !selection.size || !paths.length;
    buttons[1].disabled = !selection.size;
  }
  function stopMoving() {
    draggingRecipe = false;
    moving = null;
    el("topDrop").hidden = true;
    root
      .querySelectorAll(".dropHere")
      .forEach((node) => node.classList.remove("dropHere"));
  }
  function dropFolder(path) {
    const from = moving;
    stopMoving();
    return moveFolder(from, path, from.split("/").pop());
  }
  async function dropRecipes(path) {
    if (!draggingRecipe) return;
    stopMoving();
    if (source === path || !selection.size) return;
    const rows = [...selection].map((row) => decision(row));
    const from = source;
    const { action } = await treeDialog(
      translate("Recipes") + " · " + rows.length,
      "<p>" +
        esc(from || translate("Uncategorized")) +
        " → " +
        esc(path) +
        "</p><button value=add>" +
        translate("Add to category") +
        "</button>" +
        (from ? "<button value=move>" + translate("Move") + "</button>" : ""),
    );
    if (action === "add" || action === "move")
      await catalogChange(
        "assign",
        path,
        "",
        rows,
        "category",
        action === "move" ? from : undefined,
      );
  }
  function assign(path) {
    if (path && selection.size)
      return catalogChange(
        "assign",
        path,
        "",
        [...selection].map((x) => decision(x)),
      );
  }
  const branchOrder = (list ? paths : [...paths, ""]).sort((a, b) => {
    const left = (a || translate("Uncategorized")).split("/");
    const right = (b || translate("Uncategorized")).split("/");
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      const order = compare(left[i], right[i]);
      if (order) return order;
    }
    return left.length - right.length;
  });
  for (const path of branchOrder) {
    const folder = document.createElement("details"),
      summary = document.createElement("summary");
    const parent = path.slice(0, Math.max(0, path.lastIndexOf("/")));
    const members = recipes.filter((x) =>
      path
        ? lines(x.data.category)
            .map((v) => v.trim())
            .includes(path)
        : !lines(x.data.category).map((v) => v.trim()).length,
    );
    const label = path ? path.split("/").pop() : translate("Uncategorized");
    summary.append(treeIcon(true), displayPath(label) + " · " + members.length);
    folder.dataset.path = path;
    folder.append(summary);
    ((parent && folders.get(parent)) || root).append(folder);
    folders.set(path, folder);
    folder.open = page?.expanded?.includes(path) ?? false;
    folder.ontoggle = () => {
      if (root.isConnected) {
        page.expanded = [...folders].filter(([, v]) => v.open).map(([k]) => k);
        replacePage();
      }
    };
    summary.ondblclick = (e) => {
      e.preventDefault();
      folder.open = true;
    };
    summary.onclick = (e) => {
      if (e.detail === 2) {
        e.preventDefault();
        folder.open = true;
      }
    };
    const remove = () =>
      removeRecipes(
        recipes.filter((x) =>
          lines(x.data.category)
            .map((v) => v.trim())
            .some((p) => p === path || p.startsWith(path + "/")),
        ),
        path,
        true,
      );
    if (state.staff && !list)
      bindTreeMenu(summary, (anchor) => folderMenu(path, remove, anchor));
    if (manage && path) {
      summary.draggable = true;
      summary.ondragstart = (e) => {
        moving = path;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", path);
        el("topDrop").hidden = false;
      };
      summary.ondragend = stopMoving;
      folder.ondragleave = (e) => {
        if (!folder.contains(e.relatedTarget))
          summary.classList.remove("dropHere");
      };
      folder.ondragover = (e) => {
        e.stopPropagation();
        if (moving) {
          if (!inFolder(path, moving)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            summary.classList.add("dropHere");
          }
          return;
        }
        if (draggingRecipe) {
          summary.classList.add("dropHere");
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      };
      folder.ondrop = (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (moving) return dropFolder(path);
        return dropRecipes(path);
      };
      const tools = document.createElement("div");
      tools.className = "row";
      const add = document.createElement("button");
      add.textContent = translate("Add subcategory");
      add.onclick = () => {
        el("parentFolder").value = path;
        el("newFolder").focus();
      };
      const del = document.createElement("button");
      del.textContent = translate("Delete category");
      del.onclick = remove;
      const rename = document.createElement("button");
      rename.textContent = translate("Rename or move");
      rename.onclick = () => editFolder(path);
      tools.append(add, rename, del);
      folder.append(tools);
    }
    members.forEach((row, i) => {
      const line = document.createElement("div"),
        button = document.createElement("button");
      line.className = "treeLine";
      button.className = "treeRecipe";
      if (page.name === "read" && page.args[0] === row.id)
        button.setAttribute("aria-current", "page");
      button.dataset.recipe = row.id;
      button.dataset.path = path;
      button.append(treeIcon(false), row.data.title);
      if (row.data.description?.trim())
        bindDescription(button, row.data.description);
      if (manage) {
        const box = document.createElement("input");
        box.type = "checkbox";
        box.setAttribute("aria-label", row.data.title);
        function select(e, toggle) {
          if (source !== path) {
            selection.clear();
            anchor = null;
            source = path;
          }
          if (!toggle && !e.shiftKey) selection.clear();
          if (e.shiftKey && anchor !== null) {
            for (const x of members.slice(
              Math.min(i, anchor),
              Math.max(i, anchor) + 1,
            ))
              selection.add(x);
          } else {
            if (toggle && selection.has(row)) selection.delete(row);
            else selection.add(row);
            anchor = i;
          }
          refresh();
        }
        box.onclick = (e) => select(e, true);
        button.onclick = (e) => select(e, e.ctrlKey || e.metaKey);
        button.ondblclick = () => read(row.id);
        button.draggable = true;
        button.ondragstart = (e) => {
          if (source !== path || !selection.has(row)) select(e, false);
          draggingRecipe = true;
          e.dataTransfer.effectAllowed = "copy";
          e.dataTransfer.setData("text/plain", String(row.id));
        };
        button.ondragend = stopMoving;
        line.append(box);
      } else {
        button.onclick = (e) => {
          if (!e.detail || window.matchMedia("(pointer: coarse)").matches)
            read(row.id);
        };
        button.ondblclick = () => {
          if (page.name === "library" || page.name === "read") read(row.id);
        };
      }
      if (!list)
        bindTreeMenu(button, (anchor) => treeRecipeMenu(row, path, anchor));
      line.append(button);
      folder.append(line);
    });
  }
}

function treeDialog(title, body, anchor) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = anchor ? "treeDialog treeContext" : "treeDialog";
    const listeners = new AbortController();
    dialog.setAttribute("aria-labelledby", "treeTitle");
    dialog.innerHTML =
      "<form method=dialog><h2 id=treeTitle>" +
      esc(title) +
      "</h2>" +
      body +
      "<button value=cancel formnovalidate>" +
      translate("Cancel") +
      "</button></form>";
    dialog.onclose = () => {
      listeners.abort();
      const result = {
        action: dialog.returnValue,
        name: val("treeName").trim(),
        parent: val("treeParent"),
      };
      dialog.remove();
      resolve(result);
    };
    document.body.append(dialog);
    if (anchor) positionTreeMenu(dialog, anchor, listeners.signal);
    else dialog.showModal();
    dialog.querySelector("input")?.select();
  });
}
function bindTreeLists(menu, id) {
  const trigger = menu.querySelector('button[value="Lists"]');
  trigger.type = "button";
  trigger.setAttribute("aria-controls", "treeLists");
  trigger.setAttribute("aria-expanded", "false");
  trigger.textContent += " ▸";
  const panel = document.createElement("div");
  panel.id = "treeLists";
  panel.dataset.recipe = id;
  panel.hidden = true;
  menu.append(panel);
  const back = document.createElement("button");
  back.textContent = "← " + translate("Back");
  back.className = "treeListBack";
  panel.append(back);
  for (const [key] of listEntries()) {
    const button = document.createElement("button");
    button.dataset.list = key;
    panel.append(button);
  }
  membershipButtons(id, panel);
  function close() {
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    menu.classList.remove("listDrill");
  }
  function open() {
    if (!panel.hidden) return;
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    const rect = menu.getBoundingClientRect(),
      start = trigger.getBoundingClientRect();
    const width = panel.offsetWidth;
    const right = rect.right + width <= innerWidth - 8;
    if (innerWidth <= 600 || (!right && rect.left < width + 8)) {
      menu.classList.add("listDrill");
      menu.style.left =
        Math.max(8, Math.min(rect.left, innerWidth - menu.offsetWidth - 8)) +
        "px";
      menu.style.top =
        Math.max(8, Math.min(rect.top, innerHeight - menu.offsetHeight - 8)) +
        "px";
    } else {
      panel.style.left =
        (right ? rect.right - 6 : rect.left - width + 6) + "px";
      panel.style.top =
        Math.max(
          8,
          Math.min(start.top - 5, innerHeight - panel.offsetHeight - 8),
        ) + "px";
    }
  }
  back.onclick = () => {
    close();
    trigger.focus();
  };
  trigger.onpointerenter = (e) => {
    if (e.pointerType === "mouse") open();
  };
  trigger.onclick = () => {
    open();
    panel.querySelector("[data-list]").focus();
  };
  menu.onpointerleave = (e) => {
    if (
      e.pointerType === "mouse" &&
      !panel.contains(document.activeElement) &&
      !menu.classList.contains("listDrill")
    )
      close();
  };
  menu.querySelector("form").onpointerover = (e) => {
    if (e.target.closest("button") && e.target !== trigger) close();
  };
  menu.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" && e.target === trigger) {
      e.preventDefault();
      trigger.click();
    } else if (!panel.hidden && ["ArrowLeft", "Escape"].includes(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      back.click();
    }
  });
}
function positionTreeMenu(menu, { button, x, y, recipeId }, signal) {
  if (recipeId) bindTreeLists(menu, recipeId);
  const rect = button.getBoundingClientRect();
  menu.show();
  const width = menu.offsetWidth,
    height = menu.offsetHeight;
  const left = x ?? rect.left + 12,
    top = y ?? rect.bottom;
  menu.style.left =
    Math.max(8, Math.min(innerWidth - width - 8, left + 3)) + "px";
  menu.style.top =
    Math.max(
      8,
      Math.min(
        innerHeight - height - 8,
        top + height + 8 <= innerHeight ? top : (y ?? rect.top) - height,
      ),
    ) + "px";
  const dismiss = () => {
    if (menu.open) menu.close("cancel");
  };
  const outside = (e) => {
    if (!menu.contains(e.target)) dismiss();
  };
  document.addEventListener("pointerdown", outside, { capture: true, signal });
  document.addEventListener("focusin", outside, { signal });
  document.addEventListener("scroll", outside, { capture: true, signal });
  window.addEventListener("resize", dismiss, { signal });
  menu.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      dismiss();
      button.focus({ preventScroll: true });
      return;
    }
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const panel = menu.querySelector("#treeLists");
    const items =
      panel &&
      !panel.hidden &&
      (panel.contains(e.target) || menu.classList.contains("listDrill"))
        ? [...panel.querySelectorAll("[data-list]")]
        : [...menu.querySelectorAll("form button")];
    const index = items.indexOf(document.activeElement);
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? items.length - 1
          : (index + items.length + (e.key === "ArrowUp" ? -1 : 1)) %
            items.length;
    items[next].focus({ preventScroll: true });
    items[next].scrollIntoView?.({ block: "nearest" });
  };
  menu.querySelector("button").focus({ preventScroll: true });
}
function treeActions(title, actions, anchor) {
  return treeDialog(
    title,
    actions
      .map(
        (a) =>
          '<button value="' + esc(a) + '">' + esc(translate(a)) + "</button>",
      )
      .join(""),
    anchor,
  );
}
async function folderMenu(path, remove, anchor) {
  const { action } = await treeActions(
    displayPath(path) || translate("Uncategorized"),
    [
      "New recipe",
      ...(state.manager ? ["Add top-level category"] : []),
      ...(state.manager && path
        ? ["Add subcategory", "Rename", "Move", "Delete"]
        : []),
    ],
    anchor,
  );
  if (action === "New recipe" && state.staff) return edit(undefined, path);
  if (state.manager && action === "Add top-level category") {
    const result = await treeDialog(
      translate(action),
      input("treeName", translate("New category")) +
        "<button value=save class=primary>" +
        translate("Add") +
        "</button>",
    );
    if (result.action === "save") return catalogChange("add", "", result.name);
    return;
  }
  if (!state.manager || !path) return;
  if (action === "Delete") return remove();
  if (action === "Add subcategory") {
    const result = await treeDialog(
      translate(action) + " · " + displayPath(path),
      input("treeName", translate("New category")) +
        "<button class=primary value=save>" +
        translate("Add") +
        "</button>",
    );
    if (result.action === "save")
      return catalogChange("add", path, result.name);
  }
  if (action === "Rename" || action === "Move") return editFolder(path, action);
}
async function treeRecipeMenu(row, path, anchor) {
  const actions = [
    "Open",
    ...(state.staff ? ["Edit", "Copy recipe"] : []),
    "Lists",
    ...(state.manager ? ["Rename", "Delete"] : []),
  ];
  const { action } = await treeActions(row.data.title, actions, {
    ...anchor,
    recipeId: row.id,
  });
  if (action === "Open") return read(row.id);
  if (action === "Edit" && state.staff) return edit(row.id);
  if (action === "Copy recipe" && state.staff) return copyRecipe(row);
  if (!state.manager) return;
  if (action === "Delete") return removeRecipes([row], path, false);
  if (action === "Rename") {
    const { action: save, name } = await treeDialog(
      translate("Rename"),
      input("treeName", translate("Title"), row.data.title) +
        "<button class=primary value=save>" +
        translate("Save") +
        "</button>",
    );
    if (save === "save" && name !== row.data.title)
      await catalogChange("title", "", name, [decision(row)]);
  }
}
function bindTreeMenu(button, showMenu) {
  let timer,
    origin,
    held = false;
  function cancel() {
    clearTimeout(timer);
    origin = null;
  }
  function open(point) {
    cancel();
    if (!button.isConnected || document.querySelector("dialog[open]")) return;
    showMenu({ button, x: point?.[0], y: point?.[1] });
  }
  button.setAttribute("aria-haspopup", "dialog");
  // A synthetic click on release would otherwise hit the newly opened dialog.
  button.addEventListener(
    "touchend",
    (e) => {
      if (held && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
  button.oncontextmenu = (e) => {
    if (origin) held = true;
    e.preventDefault();
    open(origin || (e.clientX || e.clientY ? [e.clientX, e.clientY] : null));
  };
  button.onkeydown = (e) => {
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      open();
    }
  };
  button.onpointerdown = (e) => {
    held = false;
    cancel();
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    origin = [e.clientX, e.clientY];
    timer = setTimeout(() => {
      held = true;
      open(origin);
    }, 550);
  };
  button.onpointermove = (e) => {
    if (origin && Math.hypot(e.clientX - origin[0], e.clientY - origin[1]) > 10)
      cancel();
  };
  button.onpointerup = button.onpointercancel = button.onpointerleave = cancel;
  button.addEventListener(
    "click",
    (e) => {
      if ((held && e.detail) || document.querySelector("dialog[open]")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        held = false;
      }
    },
    true,
  );
}
function inFolder(path, folder) {
  return path === folder || path.startsWith(folder + "/");
}
async function moveFolder(path, parent, label) {
  const target = (parent ? parent + "/" : "") + displayPath(label);
  if (!label || label.includes("/") || inFolder(parent, path)) {
    showError(translate("Invalid category name or parent"));
    return;
  }
  if (target === path) return;
  const affected = state.rows.filter((row) =>
    lines(row.data.category).some((p) => inFolder(p.trim(), path)),
  );
  await catalogChange(
    "move",
    path,
    target,
    affected.map((row) => decision(row)),
  );
}
async function editFolder(path, action = "Rename or move") {
  const parent = path.split("/").slice(0, -1).join("/");
  const result = await treeDialog(
    translate(action) + " · " + displayPath(path),
    (action === "Move"
      ? ""
      : input(
          "treeName",
          translate("Category"),
          displayPath(path.split("/").pop()),
        )) +
      (action === "Rename"
        ? ""
        : "<label>" +
          translate("Parent category") +
          '<select id=treeParent><option value="">' +
          translate("Top level") +
          "</option>" +
          state.categories
            .filter((p) => !inFolder(p, path))
            .map(
              (p) =>
                '<option value="' +
                esc(p) +
                '" ' +
                (p === parent ? "selected" : "") +
                ">" +
                esc(displayPath(p)) +
                "</option>",
            )
            .join("") +
          "</select></label>") +
      "<button class=primary value=save>" +
      translate("Save") +
      "</button>",
  );
  if (result.action === "save")
    await moveFolder(
      path,
      action === "Rename" ? parent : result.parent,
      action === "Move" ? path.split("/").pop() : result.name,
    );
}

startApp();
