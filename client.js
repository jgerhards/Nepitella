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
  '" onclick="' +
  esc(fn) +
  '">' +
  esc(label) +
  "</button>";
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
const fmt = (s) =>
  esc(s)
    .replace(/\\\*\*/g, "&#42;&#42;")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(
      /https?:\/\/[^\s<]+/g,
      (u) =>
        '<a rel="noopener noreferrer" target="_blank" href="' +
        u +
        '">' +
        u +
        "</a>",
    )
    .replace(
      /!\[photo\]\(([0-9a-f-]{36})\)/g,
      '<img class="inlinePhoto" alt="Pasted recipe photo" src="/inline/$1/">',
    );
let state,
  current,
  dirty = false,
  editing = false,
  saving = false,
  autosave,
  step = 0,
  reviewing = false,
  lock;
async function post(action, fields = {}) {
  const form = new FormData();
  form.set("action", action);
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const res = await fetch("/api/", {
    method: "POST",
    headers: {
      "X-CSRFToken": document.querySelector("[name=csrfmiddlewaretoken]").value,
    },
    body: form,
  });
  if (res.redirected) {
    location.reload();
    throw Error("Sign in again");
  }
  if (!res.ok)
    throw Error(
      [400, 409].includes(res.status)
        ? await res.text()
        : "Request failed (" + res.status + ")",
    );
  return res.json();
}
let errorTimeout;
function showError(message) {
  clearTimeout(errorTimeout);
  el("alert").textContent = message;
  errorTimeout = setTimeout(() => (el("alert").textContent = ""), 3800);
}
window.onunhandledrejection = (e) => showError(e.reason.message);
window.onbeforeunload = (e) => {
  if (dirty || saving || uploads) e.preventDefault();
};
function leave() {
  if (uploads || saving || (dirty && !confirm("Discard unsaved changes?")))
    return false;
  clearTimeout(autosave);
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
async function library(drafts = false) {
  if (!leave()) return;
  if (reviewing) {
    await post("review", { show: "no" });
    reviewing = false;
  }
  state = await post("load");
  el("nav").innerHTML =
    btn("Recipes", "library()") +
    (state.staff
      ? btn("Drafts", "library(true)") +
        btn("Templates", "templates()") +
        (state.manager ? btn("Accounts", "accounts()") : "") +
        btn("+ New recipe", "edit()", true)
      : "") +
    btn("Preferences", "preferences()");
  app.innerHTML =
    (state.review
      ? btn("Show hidden recipes", "hiddenRecipes()") +
        "<div id=hiddenRows></div>"
      : "") +
    '<div class=row><h1 style="margin-right:auto">' +
    (drafts ? "Drafts" : "My cookbook") +
    "</h1>" +
    btn("Export results", "download(results)") +
    '</div><input id=query placeholder="Search title, ingredients, tags or instructions…"><details><summary>Advanced search</summary><div class=grid>' +
    ["title", "tags", "category"].map((k) => input(k, k)).join("") +
    input("after", "Added from", "", "date") +
    input("before", "Added through", "", "date") +
    "</div></details>" +
    (drafts ? check("mine", "Only my drafts", true) : "") +
    "<div class=grid id=cards></div>";
  app.oninput = () => search(drafts);
  search(drafts);
}
let results = [];
function search(drafts) {
  results = state.rows.filter(
    (x) =>
      x.draft === drafts &&
      (!drafts || !el("mine").checked || x.owner === state.uid) &&
      (!val("after") || x.date >= val("after")) &&
      (!val("before") || x.date <= val("before")) &&
      ["query", "title", "tags", "category"].every((k) =>
        (k === "query" ? Object.values(x.data).join(" ") : x.data[k] || "")
          .toLowerCase()
          .includes(val(k).toLowerCase()),
      ),
  );
  el("cards").innerHTML =
    results
      .map(
        (x) =>
          '<article onclick="read(' +
          x.id +
          ')">' +
          (x.image ? '<img src="/photo/' + x.id + '/">' : "") +
          "<small>" +
          esc(x.data.category) +
          " · " +
          x.date.split("-").reverse().join("-") +
          "</small><h2>" +
          esc(x.data.title || "Untitled draft") +
          "</h2>" +
          esc(x.data.tags) +
          (x.private ? " · Private" : "") +
          "</article>",
      )
      .join("") ||
    "<section><h2>" +
      (state.rows.length ? "No matches" : "Your cookbook is empty") +
      "</h2>" +
      (state.staff ? btn("Write a recipe", "edit()", true) : "") +
      "</section>";
}
function templates() {
  if (!leave()) return;
  app.innerHTML =
    "<h1>Templates</h1><section>" + templatePanel() + "</section>";
  openTemplate("");
}
function accounts() {
  if (!state.manager || !leave()) return;
  app.innerHTML =
    "<h1>Accounts</h1><section>" +
    state.accounts
      .map(
        (a) =>
          "<p class=row><strong>" +
          esc(a.username) +
          "</strong> · " +
          (a.is_staff ? "Maintainer" : "Visitor") +
          " · " +
          (a.is_active ? "Active" : "Inactive") +
          btn("View", "account(" + a.id + ",true)") +
          (a.is_superuser || a.id === state.uid
            ? ""
            : btn("Edit", "account(" + a.id + ")")) +
          "</p>",
      )
      .join("") +
    btn("Create account", "account()", true) +
    "<div id=account></div></section>";
}
async function hiddenRecipes() {
  if (!confirm("Show hidden recipes? You might spoil a surprise.")) return;
  await post("review", { show: "yes" });
  reviewing = true;
  state = await post("load");
  el("hiddenRows").innerHTML = state.rows
    .filter((x) => x.private)
    .map((x) => btn(x.data.title || "Draft", "read(" + x.id + ")"))
    .join("");
}
function account(id, readOnly = false) {
  const a = state.accounts.find((x) => x.id === id) || {};
  el("account").innerHTML =
    "<fieldset " +
    (readOnly ? "disabled" : "") +
    "><legend>" +
    (readOnly ? "Account settings" : id ? "Edit account" : "New account") +
    "</legend>" +
    (id
      ? esc(a.username)
      : input("username", "Username") +
        input("password", "Temporary password", "", "password")) +
    "<select id=role><option>visitor</option><option " +
    (a.is_staff ? "selected" : "") +
    ">maintainer</option></select>" +
    check("active", "Active", a.is_active ?? true) +
    check(
      "manager",
      "Manage accounts and permissions",
      a.is_superuser || a.preferences__manager,
    ) +
    check(
      "review",
      "Review hidden recipes",
      a.is_superuser || a.preferences__review,
    ) +
    "</fieldset>" +
    (readOnly ? "" : btn("Save", "saveAccount(" + (id || 0) + ")", true)) +
    btn(readOnly ? "Close" : "Cancel", "el('account').replaceChildren()");
  el("account").scrollIntoView?.({ block: "nearest" });
}
async function saveAccount(id) {
  await post("account", {
    id: id || "",
    username: val("username"),
    password: val("password"),
    role: val("role"),
    active: yes("active"),
    manager: yes("manager"),
    review: yes("review"),
  });
  state = await post("load");
  accounts();
}
const classic = [
  {
    name: "Cooking notes",
    type: "bullets",
    description: "Equipment and oven settings",
  },
  {
    name: "Preparation",
    type: "list",
    description:
      "One step per line. Use Tab twice to complete an ingredient and amount.",
  },
];
const types = {
  text: "Free text",
  bullets: "Bullet points",
  list: "Numbered list",
  images: "Images",
};
function schema(id) {
  const raw = state.formats.find((f) => f.id == id)?.fields;
  if (!raw) return classic;
  if (raw.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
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
        '<option value="' +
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
    '<div class=row><select aria-label="Select template" id=templateChoice onchange="openTemplate(this.value)"><option value="">New template</option>' +
    templateOptions() +
    "</select>" +
    btn("+ New template", 'openTemplate("")') +
    "</div><div id=templateEditor></div>"
  );
}
function openTemplate(id) {
  const f = state.formats.find((x) => x.id == id);
  el("templateChoice").value = id;
  el("templateEditor").innerHTML =
    input("name", "Template name", f?.name) +
    '<div id=templateRows></div><div class=row style="margin-top:16px">' +
    btn("+ Add field", "addField()") +
    btn(f ? "Save new version" : "Create template", "saveFormat()", true) +
    (f ? btn("Copy transcription prompt", "copyPrompt(" + f.id + ")") : "") +
    "</div>";
  schema(id).forEach(addField);
}
let dragged;
function addField(field = { name: "", type: "text", description: "" }) {
  const row = document.createElement("div");
  row.className = "templateRow";
  row.innerHTML =
    '<span class=handle title="Drag to reorder" draggable=true>⠿</span><label>Name<input value="' +
    esc(field.name) +
    '"></label><label>Type<select>' +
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
    "</select></label><label>Description<textarea>" +
    esc(field.description) +
    '</textarea></label><div class=row><button title="Move up">↑</button><button title="Move down">↓</button><button title="Remove field">Remove</button></div>';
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
async function saveFormat() {
  const rows = [...el("templateRows").children].map((row) => ({
    name: row.querySelector("input").value.trim(),
    type: row.querySelector("select").value,
    description: row.querySelector("textarea").value,
  }));
  const saved = await post("format", {
    id: val("templateChoice"),
    name: val("name"),
    fields: JSON.stringify(rows),
  });
  state = await post("load");
  templates();
  openTemplate(saved.id);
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
  const row = document.createElement("li");
  row.dataset.group = item.group || "";
  row.innerHTML =
    '<div class="ingredient"><input aria-label="Ingredient name" placeholder="Ingredient" value="' +
    esc(item.name) +
    '"><input aria-label="Quantity" placeholder="Qty" inputmode="decimal" value="' +
    esc(item.n) +
    '"><input aria-label="Unit" placeholder="Unit" value="' +
    esc(item.unit) +
    '"><select aria-label="Rounding" title="Rounding"><option value="">Automatic</option><option value="exact">Exact</option><option value="whole">Whole only</option><option value="up">Round up</option><option value="fixed">Fixed</option></select><details><summary>Alias</summary><input aria-label="Alias in steps" placeholder="Short name in steps" value="' +
    esc(item.alias) +
    '"></details><button title="Remove ingredient" aria-label="Remove ingredient">×</button></div>';
  row.querySelector("select").value = item.policy || "";
  row.querySelector("button").onclick = () => {
    row.remove();
    if (!el("ingredients").children.length) addIngredient();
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
}
function drawIngredients(d) {
  const list = el("ingredients");
  list.replaceChildren(...parseIngredients(d.ingredients).map(ingredientItem));
  if (!list.children.length) list.append(ingredientItem());
  list.dataset.legacy = d.variations || "";
}
function ingredientData() {
  return [...el("ingredients").children]
    .map((row) => {
      const [name, n, unit, alias] = [...row.querySelectorAll("input")].map(
        (input) => input.value.trim(),
      );
      return {
        name,
        n: n.replace(",", "."),
        unit,
        alias,
        policy: row.querySelector("select").value,
        group: row.dataset.group,
      };
    })
    .filter((item) => item.name || item.n || item.unit || item.alias);
}
function listItem(value) {
  const item = document.createElement("li");
  const t = document.createElement("textarea");
  t.rows = 1;
  t.value = value;
  t.setAttribute("aria-label", "List item");
  item.append(t);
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
  t.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      split(["", ""]);
    } else if (
      e.key === "Backspace" &&
      t.selectionEnd === 0 &&
      item.previousElementSibling
    ) {
      e.preventDefault();
      const prev = item.previousElementSibling.querySelector("textarea");
      const caret = prev.value.length;
      prev.value += t.value;
      item.remove();
      prev.focus();
      prev.setSelectionRange(caret, caret);
      prev.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };
  t.onpaste = (e) => {
    const text = e.clipboardData.getData("text/plain");
    if (text.includes("\n") && !e.clipboardData.files.length) {
      e.preventDefault();
      split(text.replaceAll("\r", "").split("\n"));
    }
  };
  return item;
}
function drawList(key, row) {
  const source = el(key);
  source.hidden = true;
  const list = document.createElement(row.type === "list" ? "ol" : "ul");
  list.className = "autoList";
  list.append(...source.value.split("\n").map(listItem));
  list.oninput = () =>
    (source.value = [...list.querySelectorAll("textarea")]
      .map((t) => t.value)
      .join("\n"));
  list.onclick = (e) => {
    if (e.target === list) list.lastElementChild.firstChild.focus();
    else if (e.target.tagName === "LI") e.target.firstChild.focus();
  };
  source.parentElement.after(list);
  source.parentElement.onclick = (e) => {
    e.preventDefault();
    list.firstElementChild.firstChild.focus();
  };
}
function writingTarget(key) {
  const source = el(key);
  const list = source.closest(".sectionField").querySelector(".autoList");
  return list
    ? list.active?.isConnected
      ? list.active
      : list.firstElementChild.firstChild
    : source;
}
function imageField(row, key) {
  return (
    "<div class=sectionField><h2>" +
    esc(row.name) +
    "</h2><small>Images · " +
    esc(row.description) +
    '</small><input type=hidden id="' +
    key +
    '" value="' +
    esc(row.value) +
    '"><div class=imageDrop tabindex=0 data-key="' +
    key +
    '">Click here and paste a photo or choose files<input type=file multiple accept="image/png,image/jpeg,image/webp" aria-label="Choose images"></div><div class=gallery id="' +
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
    figure.innerHTML = fmt(marker) + "<button>Remove</button>";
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
    el("status").textContent = "Adding image…";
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
  const previous = sections(d);
  const rows = previous.length ? previous : schema(val("form"));
  let hasNotes = false,
    hasSteps = false;
  el("recipeSections").innerHTML = rows
    .map((row, i) => {
      if (row.type === "images") return imageField(row, "section" + i);
      const numbered = row.type === "list";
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
        esc(row.name) +
        "</h2><small>" +
        esc(types[row.type]) +
        "</small><div class=row>" +
        btn(
          "↶ Undo",
          "writingTarget('" + key + "').focus();document.execCommand('undo')",
        ) +
        btn(
          "↷ Redo",
          "writingTarget('" + key + "').focus();document.execCommand('redo')",
        ) +
        btn("Bold", "bold('" + key + "')") +
        "</div>" +
        area(key, row.description, row.value ?? fallback) +
        "</div>"
      );
    })
    .join("");
  el("recipeSections").rows = rows;
  rows.forEach((row, i) => {
    const key = "section" + i;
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
    } else if (row.type === "list" || row.type === "bullets")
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
  el("status").textContent = "Adding image…";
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
  let index = 0;
  return sections(d)
    .map((row) => {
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
      const first = index;
      index += lines(row.value).length;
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
async function copyPrompt(id) {
  const f = state.formats.find((x) => x.id === id);
  await navigator.clipboard.writeText(
    "Transcribe the supplied recipe in its original language. Preserve quantities, timings and temperatures. Flag uncertainties. Include title, portions, ingredients and these sections:\n" +
      schema(id)
        .map((f) => f.name + " (" + types[f.type] + "): " + f.description)
        .join("\n") +
      "\nUse one step per line, ingredient **(250 g)** per allocation. Repeated mentions need no quantity. Use **bold** and leave *literal* unchanged.",
  );
}
const fields = [
  "title",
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
    steps: rows
      .filter((r) => r.type === "list")
      .map((r) => r.value)
      .join("\n"),
  };
}
function toggleLayout() {
  el("layout").classList.toggle("split");
  localStorage.split = el("layout").classList.contains("split") ? "yes" : "no";
}
function edit(id) {
  if (!leave()) return;
  editing = true;
  current = find(id) || { data: {} };
  const d = current.data;
  app.innerHTML =
    "<h1>" +
    (id ? "Edit recipe" : "New recipe") +
    "</h1><div class=row>" +
    btn("Layout", "toggleLayout()") +
    check("private", "Private", current.private) +
    '<select id=form><option value="">Classic</option>' +
    state.formats
      .filter((f) => f.current || f.id === current.form)
      .map(
        (f) =>
          '<option value="' +
          f.id +
          '" ' +
          (f.id === current.form ? "selected" : "") +
          ">" +
          esc(f.name) +
          "</option>",
      )
      .join("") +
    "</select></div><section>" +
    input("title", "Title", d.title) +
    "<div class=grid>" +
    input("base", "Default portions", d.base || 1, "number") +
    input("language", "Authored in", d.language || "English") +
    input("category", "Categories · Cakes / Chocolate", d.category) +
    input("tags", "Tags", d.tags) +
    '</div></section><div id=layout class="' +
    (localStorage.split === "yes" ? "split" : "") +
    '"><section><h2>Ingredients</h2>' +
    '<ul class="ingredients" tabindex="-1" id="ingredients"></ul>' +
    btn("+ Add ingredient", "addIngredient()") +
    "<p><small>Leave quantity blank to use the amounts in the steps.</small></p><h3>Total required</h3><div id=total></div></section><section><div id=recipeSections></div></section></div><div id=commentsLayout><section><h2>Cooking comments</h2>" +
    area("comments", "Visible while cooking", d.comments) +
    "</section><section><h2>Editing comments</h2>" +
    area("editorial", "Maintainers only", d.editorial) +
    "</section></div><details><summary>Photo, links and translations</summary>" +
    input("image", "Photo", "", "file") +
    input("caption", "Caption", d.caption) +
    input("links", "Related recipe IDs, comma separated", d.links) +
    area("translations", "Manual translations", d.translations) +
    area("extras", "Additional sections", d.extras) +
    '</details><div id=issues></div><div class="row bar"><span id=status></span>' +
    btn("Check", "validate()") +
    btn("Save draft", "save(false)") +
    btn("Publish", "save(true)", true) +
    btn("Export", "download(documentData())") +
    "</div>";
  drawSections(d);
  let selected = val("form");
  el("form").onchange = () => {
    if (
      sectionData().some((f) => f.value.trim()) &&
      !confirm("Changing template clears the current section text. Continue?")
    ) {
      el("form").value = selected;
      return;
    }
    selected = val("form");
    drawSections();
    app.oninput();
  };
  drawIngredients(d);
  function preview() {
    const preview = calculate(documentData());
    el("total").innerHTML = preview.list + esc(preview.issues.join(", "));
    previews();
  }
  preview();
  app.oninput = () => {
    preview();
    dirty = true;
    clearTimeout(autosave);
    autosave = setTimeout(() => save(false), 4000);
  };
  app.onkeydown = (e) => {
    if (e.ctrlKey && e.key === "s") {
      e.preventDefault();
      save(false);
    }
    if (e.target.matches(".sectionField textarea") && e.key === "Tab")
      complete(e);
  };
}
function bold(id) {
  const t = writingTarget(id);
  t.focus();
  document.execCommand(
    "insertText",
    false,
    "**" + t.value.slice(t.selectionStart, t.selectionEnd) + "**",
  );
}
function complete(e) {
  const t = e.target,
    prefix = t.value.slice(0, t.selectionStart).split(/\s/).pop().toLowerCase();
  if (!prefix) return;
  for (const item of ingredientData()) {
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
      f.type === "list" ? ["section" + i] : [],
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
      f.type === "list" ? ["section" + i] : [],
    ),
  ])
    el(k).classList.toggle("warn", problems.includes(k));
  el("issues").innerHTML =
    problems
      .map((k) =>
        btn(
          "Check " + k,
          (k.startsWith("section") ? "writingTarget" : "el") +
            "('" +
            k +
            "').focus()",
        ),
      )
      .join("") || "Checks passed";
  return problems.length === 0;
}
async function save(publish) {
  if (uploads) {
    el("status").textContent = "Wait for the image to finish uploading";
    return;
  }
  if (saving || !editing) return;
  if (publish && !validate() && !confirm("Save with formatting warnings?"))
    return;
  clearTimeout(autosave);
  saving = true;
  dirty = false;
  try {
    const files = el("image").files;
    current = await post("save", {
      id: current.id || "",
      version: current.version || 0,
      form: val("form"),
      private: yes("private"),
      publish: publish ? "yes" : "no",
      data: JSON.stringify(documentData()),
      ...(files.length ? { image: files[0] } : {}),
    });
    el("image").value = "";
    el("status").textContent = "Saved";
  } catch (e) {
    dirty = true;
    el("status").textContent = e.message;
    throw e;
  } finally {
    saving = false;
  }
  if (publish && !dirty) library();
}

function parseIngredients(raw) {
  if (!raw) return [];
  if (raw.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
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
  function add(name, n, unit = "", policy = "", group = "", alias = "") {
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
    for (const key of [alias, name, name.split(" (")[0]])
      if (key) aliases.set(key.toLowerCase(), item);
    return item;
  }
  for (const item of parseIngredients(d.ingredients)) {
    if (
      !item.name ||
      (item.n && (!Number.isFinite(Number(item.n)) || Number(item.n) < 0))
    )
      issues.push(item.name || "Missing ingredient name");
    else add(item.name, item.n, item.unit, item.policy, item.group, item.alias);
  }
  const active = Object.values(choices).filter((x) => x > 0).length;
  const rounded = (item, n) => {
    if (item.policy === "whole" && Math.abs(n - Math.round(n)) > 1e-8)
      issues.push(item.name);
    return item.policy === "up" ? Math.ceil(n - 1e-9) : +n.toFixed(5);
  };
  for (const [index, line] of lines(d.steps).entries()) {
    const match = line.match(/^\[([^\]]+)\]\s*/);
    const key = match?.[1],
      amount =
        key && key !== "multiple" ? (choices[key] ?? portions) : portions;
    if (key === "multiple" && active < 2) continue;
    const text = line
      .slice(match?.[0].length || 0)
      .replace(
        /([\p{L}-]+)\s*(?:\*\*)?\((\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)\)(?:\*\*)?/gu,
        (full, word, n, unit) => {
          const item = aliases.get(word.toLowerCase()) || add(word, "", unit);
          item.allocated = true;
          if (!amount) return "";
          if (!item.unit) item.unit = unit;
          if (unit && item.unit !== unit) issues.push("Units for " + word);
          const scaled = rounded(
            item,
            +n.replace(",", ".") *
              (item.policy === "fixed" ? 1 : amount / base),
          );
          item.used += scaled;
          return (
            word + " **(" + scaled + (item.unit ? " " + item.unit : "") + ")**"
          );
        },
      );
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
      issues.push(item.name + " allocation mismatch");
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
  const list = [...totals.values()]
    .map(
      (x) =>
        "<p>" +
        esc(x.name) +
        " <b>" +
        esc(x.n ? +x.n.toFixed(4) : "") +
        " " +
        esc(x.unit) +
        "</b></p>",
    )
    .join("");
  return { items, list, steps, issues };
}
function read(id) {
  if (!leave()) return;
  current = find(id);
  step = 0;
  const d = current.data;
  app.innerHTML =
    "<small>" +
    esc(d.category) +
    " · " +
    esc(d.language) +
    " (authored in)</small><h1>" +
    esc(d.title) +
    "</h1><div class=row>" +
    (state.staff
      ? btn("Edit", "edit(" + id + ")") + btn("History", "historyList()")
      : "") +
    btn("Layout", "toggleLayout()") +
    btn("Keep awake", "awake(this)") +
    btn("Start cooking", "guide(0)", true) +
    btn("Export", "download(current)") +
    "</div><div id=history></div><div class=row id=options>" +
    input("portions", "Portions", d.base || 1, "number") +
    '</div><div id=layout class="' +
    (localStorage.split === "yes" ? "split" : "") +
    '"><section><h2>Ingredients</h2><div id=amounts></div></section><section>' +
    (current.image
      ? '<img src="/photo/' + id + '/"><small>' + esc(d.caption) + "</small>"
      : "") +
    (sections(d).length
      ? '<div id="renderedSections"></div><pre>'
      : (d.notes
          ? "<h2>Cooking notes</h2><ul>" +
            lines(d.notes)
              .map((x) => "<li>" + fmt(x) + "</li>")
              .join("") +
            "</ul>"
          : "") + "<h2>Preparation</h2><ol id=instructions></ol><pre>") +
    fmt(d.comments) +
    "\n" +
    fmt(d.extras) +
    "\n" +
    fmt(d.translations) +
    "</pre>" +
    String(d.links || "")
      .split(",")
      .map((x) =>
        find(+x) ? btn(find(+x).data.title, "read(" + Number(x) + ")") : "",
      )
      .join("") +
    "</section></div><div id=guided hidden></div>";
  el("options").oninput = update;
  update();
}
let plan;
function update() {
  const d = current.data;
  plan = calculate(d, +val("portions"));
  if (+val("portions") <= 0) plan.issues.push("Portions");
  el("amounts").innerHTML = plan.issues.length
    ? "Choose compatible portions or units for " + esc(plan.issues.join(", "))
    : plan.list;
  if (el("renderedSections"))
    el("renderedSections").innerHTML = renderSections(d);
  else
    el("instructions").innerHTML = plan.issues.length
      ? ""
      : plan.steps.map((s) => "<li>" + stepText(s) + "</li>").join("");
  if (!el("guided").hidden) guide(step);
}
function stepText(s) {
  const m = s.text.match(/(\d+)\s*(minutes?|min|seconds?|sec)\b/i);
  return (
    fmt(s.text) +
    (m
      ? " " +
        btn(
          "◷ " + m[0],
          "timer(" +
            s.index +
            "," +
            Number(m[1]) * (/^m/i.test(m[2]) ? 60 : 1) +
            ")",
        )
      : "")
  );
}
function guide(i) {
  const g = el("guided");
  if (i < 0 || !plan.steps.length || plan.issues.length) {
    g.hidden = true;
    el("layout").hidden = false;
    return;
  }
  step = Math.min(i, plan.steps.length - 1);
  g.hidden = false;
  el("layout").hidden = true;
  g.innerHTML =
    "<section>Step " +
    (step + 1) +
    " of " +
    plan.steps.length +
    "<p class=step>" +
    stepText(plan.steps[step]) +
    "</p>" +
    fmt(current.data.comments) +
    '</section><div class="row bar">' +
    btn("←", "guide(Math.max(0,step-1))") +
    btn("All steps", "guide(-1)") +
    btn(
      step === plan.steps.length - 1 ? "Finish" : "→",
      step === plan.steps.length - 1 ? "guide(-1)" : "guide(step+1)",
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
  b.textContent = "Awake ✓";
  lock.onrelease = () => (b.textContent = "Keep awake");
}
let timers = JSON.parse(localStorage.timers || "[]"),
  audio;
function timer(index, seconds) {
  const key = current.id + "-" + index;
  const override = prompt(
    "Personal adjustment in seconds for this step. Blank uses your default (" +
      state.offset +
      " s).",
    state.overrides[key] ?? "",
  );
  if (override === null) return;
  if (override === "") delete state.overrides[key];
  else state.overrides[key] = Number(override) || 0;
  post("timer", {
    offset: state.offset,
    overrides: JSON.stringify(state.overrides),
  });
  audio ??= new AudioContext();
  audio.resume();
  timers.push({
    name: current.data.title + " · " + (index + 1),
    end:
      Date.now() +
      1000 * Math.max(1, seconds + (state.overrides[key] ?? state.offset)),
  });
  localStorage.timers = JSON.stringify(timers);
}
setInterval(() => {
  el("clock").innerHTML = timers
    .map((t, i) => {
      const seconds = Math.ceil((t.end - Date.now()) / 1000);
      if (seconds <= 0 && !t.done) {
        t.done = true;
        if (audio && localStorage.sound !== "off") {
          const osc = audio.createOscillator();
          osc.connect(audio.destination);
          osc.start();
          osc.stop(audio.currentTime + 0.5);
        }
      }
      return (
        esc(t.name) +
        " " +
        (seconds > 0
          ? Math.floor(seconds / 60) +
            ":" +
            String(seconds % 60).padStart(2, "0")
          : "Done") +
        btn(
          "×",
          "timers.splice(" +
            i +
            ",1);localStorage.timers=JSON.stringify(timers)",
        )
      );
    })
    .join(" ");
}, 500);
function preferences() {
  if (!leave()) return;
  app.innerHTML =
    "<h1>Preferences</h1><section>" +
    input(
      "offset",
      "Personal timer adjustment in seconds",
      state.offset,
      "number",
    ) +
    check("sound", "Timer sound", localStorage.sound !== "off") +
    btn("Save", "savePrefs()", true) +
    "</section>";
}
async function savePrefs() {
  localStorage.sound = yes("sound") === "yes" ? "on" : "off";
  await post("timer", {
    offset: +val("offset"),
    overrides: JSON.stringify(state.overrides),
  });
  library();
}
let historyData;
async function historyList() {
  historyData = (await post("history", { id: current.id })).versions;
  el("history").innerHTML =
    historyData
      .map((x, i) =>
        btn("Edit earlier version " + (i + 1), "restore(" + i + ")"),
      )
      .join("") || "No earlier revisions";
}
function restore(i) {
  edit(current.id);
  for (const k of fields) el(k).value = historyData[i][k] || "";
  drawIngredients(historyData[i]);
  drawSections(historyData[i]);
  el("title").dispatchEvent(new Event("input", { bubbles: true }));
}
library();
