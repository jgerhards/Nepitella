const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { JSDOM } = require("jsdom");
const appearance = readFileSync("appearance.js", "utf8");
const source =
  appearance +
  "\n" +
  readFileSync("demo.js", "utf8") +
  "\n" +
  readFileSync("client.js", "utf8").replace(/startApp\(\);\s*$/, "");
const waitFor = async (condition) => {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("Expected view did not appear after navigation");
};
function editor(t) {
  const dom = new JSDOM(
    "<div id=app></div><small id=signedIn data-username=reader></small><nav id=nav></nav><form id=globalSearch><input id=headerQuery><button></button></form><div id=accountMenu></div><div id=alert></div><div id=clock></div>",
    {
      runScripts: "outside-only",
      pretendToBeVisual: true,
      url: "https://example.test",
    },
  );
  t.after(() => dom.window.close());
  const w = dom.window;
  w.system = new w.EventTarget();
  w.matchMedia = (query) =>
    query.includes("prefers-color-scheme") ? w.system : { matches: false };
  w.translate = (text) => text;
  w.HTMLDialogElement.prototype.show = w.HTMLDialogElement.prototype.showModal =
    function () {
      this.open = true;
    };
  w.HTMLDialogElement.prototype.close = function (value) {
    this.returnValue = value;
    this.open = false;
    this.onclose();
  };
  w.fixture = {
    rows: [],
    lists: { favorites: [], "to-try": [] },
    language: "en",
    languages: [],
    manager: true,
    staff: true,
    terms: [],
    ingredients: [
      {
        name: "Brown sugar",
        aliases: ["Sugar", "Sweet+"],
        unit: "g",
        policy: "up",
      },
    ],
    formats: [
      {
        id: 1,
        current: true,
        name: "Basic",
        fields: JSON.stringify([
          { name: "Food", type: "ingredients" },
          { name: "Steps", type: "instructions", order: 1 },
        ]),
      },
    ],
    running: [],
    overrides: {},
    offset: 0,
    now: Date.now(),
  };
  w.eval(
    source +
      ";state=window.fixture;post=(...args)=>window.request(...args);window.api={backups,savePrefs,guide,historyList,copyRecipe,save,categories,tagDictionary,showPrompt,saveFormat,copyPrompt,startApp,read,templates,management,preferences,edit,library,dictionary,changeTerm,ingredientItem,ingredientDictionary,resetDemo,calculate,documentData};",
  );
  w.request = async () => w.fixture;
  return w;
}
test("Browser history restores filters and dictionary routes without header arrows", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.library();
  assert.equal(d.querySelector("#navBack,#navForward"), null);
  assert.ok(d.querySelector(".manageOptions .dictOptions"));
  d.querySelector("#query").value = "soup";
  d.querySelector("#app").oninput();
  await w.api.ingredientDictionary();
  w.history.back();
  await waitFor(() => d.querySelector("#query"));
  assert.equal(d.querySelector("#query").value, "soup");
  w.history.forward();
  await waitFor(() => d.querySelector("#entryName"));
});
test("Aliases use literal matching, suggest names and apply overridable defaults", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.edit();
  const [name, , unit] = d.querySelectorAll(".ingredient input");
  assert.equal(d.querySelectorAll("#ingredientNames option").length, 3);
  name.value = "Sugar";
  name.dispatchEvent(new w.Event("input", { bubbles: true }));
  assert.equal(unit.value, "g");
  assert.equal(d.querySelector(".ingredient select").value, "up");
  unit.value = "kg";
  unit.dispatchEvent(new w.Event("input", { bubbles: true }));
  name.value = "Brown sugar";
  name.dispatchEvent(new w.Event("input", { bubbles: true }));
  assert.equal(unit.value, "kg");
  const step = d.querySelector("ol textarea");
  step.focus();
  step.value = "Mix Br";
  step.dispatchEvent(new w.Event("input", { bubbles: true }));
  d.querySelector(".ingredientHint").click();
  assert.equal(step.value, "Mix Brown sugar");
  const result = w.api.calculate(
    { steps: "Mix Brown sugar (1) and Sweet+ (2)" },
    1.5,
  );
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].unit, "g");
  assert.equal(result.items[0].used, 5);
});
test("Preference shortcut saves in place and failed navigation saves keep edits", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.preferences();
  const offset = d.querySelector("#offset");
  offset.value = "15";
  let writes = 0;
  w.request = async () => {
    writes++;
    return w.fixture;
  };
  offset.dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true }),
  );
  await waitFor(() => d.querySelector("#alert.saved"));
  assert.equal(writes, 1);
  offset.value = "20";
  w.request = async () => {
    throw Error("failed");
  };
  const move = w.api.management();
  d.querySelector("dialog").close("yes");
  await move;
  assert.equal(d.querySelector("#offset").value, "20");
});
test("Reset needs two distinct approvals and exact lowercase text", async (t) => {
  const w = editor(t),
    d = w.document,
    requests = [];
  w.fixture.canReset = true;
  w.request = async (action, body) => {
    requests.push(body.stage);
    return { token: "test" };
  };
  const reset = w.api.resetDemo();
  assert.match(d.querySelector("dialog").textContent, /local backups/);
  assert.equal(requests.length, 0);
  d.querySelector("dialog").close("yes");
  await waitFor(() => requests.length === 1 && d.querySelector("dialog"));
  assert.match(
    d.querySelector("dialog").textContent,
    /Backups will also be lost/,
  );
  d.querySelector("dialog").close("yes");
  await reset;
  d.querySelector("#resetWord").value = "RESET";
  await d.querySelector("dialog form").onsubmit({ preventDefault() {} });
  assert.deepEqual(requests, ["first", "second"]);
});
test("Phone menu opens on tap and drills into dictionaries with a Back control", async (t) => {
  const w = editor(t),
    d = w.document;
  w.innerWidth = 375;
  await w.api.library();
  const menu = d.querySelector("[aria-controls=manageChoices]"),
    panel = d.querySelector("#manageChoices"),
    trigger = d.querySelector(".dictToggle"),
    sub = d.querySelector(".dictOptions");
  assert.ok(panel.hidden);
  menu.onpointerdown({ pointerType: "touch" });
  menu.click();
  assert.ok(panel.querySelector(".mobileOverview"));
  assert.equal(menu.getAttribute("aria-expanded"), "true");
  trigger.click();
  assert.ok(panel.classList.contains("drill"));
  assert.ok(!sub.hidden);
  assert.match(sub.textContent, /Amounts.*Ingredients/);
  sub.querySelector(".dictBack").click();
  assert.ok(sub.hidden && !panel.hidden);
  trigger.click();
  d.body.dispatchEvent(new w.Event("pointerdown", { bubbles: true }));
  assert.ok(panel.hidden && sub.hidden);
});
test("Dictionaries prefer the right side, flip near the edge and close with Escape", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.library();
  const group = d.querySelector(".dictGroup"),
    dict = d.querySelector(".dictOptions");
  Object.defineProperty(dict, "offsetWidth", { value: 200 });
  d.querySelector("[aria-controls=manageChoices]").dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
  );
  for (const [left, toLeft] of [
    [220, false],
    [790, true],
  ]) {
    group.getBoundingClientRect = () => ({ left, right: left + 180, top: 100 });
    group.onpointerenter({ pointerType: "mouse" });
    assert.equal(dict.classList.contains("toLeft"), toLeft);
    assert.ok(!dict.hidden);
    dict.dispatchEvent(
      new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    assert.ok(dict.hidden);
  }
});
test("Single-button menus expose scoped actions, keyboard controls and no draft creation", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.library();
  const actions = (key) =>
    Array.from(
      d.querySelectorAll("#" + key + "Choices>button"),
      (x) => x.textContent,
    );
  assert.deepEqual(actions("drafts"), ["View all"]);
  for (const name of ["templates", "recipes"])
    assert.deepEqual(actions(name), ["View all", "Create new"]);
  assert.equal(d.querySelectorAll("#nav .manageMenu>button").length, 5);
  const toggle = d.querySelector("[aria-controls=manageChoices]");
  toggle.dispatchEvent(
    new w.KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    }),
  );
  assert.equal(d.activeElement.textContent, "Categories");
  assert.doesNotMatch(
    d.querySelector("#manageChoices").textContent,
    /Management overview/,
  );
  d.activeElement.dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  assert.ok(d.querySelector("#manageChoices").hidden);
  assert.equal(d.activeElement, toggle);
  d.querySelector("#draftsChoices input").value = "Cake";
  d.querySelector("#draftsChoices form button").click();
  await waitFor(() => d.querySelector("#mine"));
  assert.equal(d.activeElement, d.querySelector("#query"));
  assert.equal(d.querySelector("#mine").checked, false);
  assert.equal(d.querySelector("#query").value, "Cake");
  assert.doesNotMatch(d.querySelector("#app").textContent, /New recipe/);
  d.querySelector("#templatesChoices input").value = "Basic";
  d.querySelector("#templatesChoices form button").click();
  await waitFor(() => d.querySelector("#fieldText"));
  assert.match(d.querySelector("#cards").textContent, /Basic/);
  d.querySelector("#templatesChoices > button:last-child").click();
  await waitFor(() => d.querySelector("#templateEditor"));
  assert.equal(d.querySelector("#templateChoice").value, "");
});
test("Header search includes permitted drafts, recipes and current templates and restores advanced filters", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.rows = [false, true].map((draft, i) => ({
    draft,
    id: i + 1,
    owner: 7,
    date: "2026-02-01",
    data: { title: draft ? "Cake draft" : "Cake", tags: "bake" },
  }));
  w.fixture.formats[0].name = "Cake format";
  w.fixture.formats.push({
    ...w.fixture.formats[0],
    id: 2,
    current: false,
    name: "Retired cake",
  });
  await w.api.library();
  d.querySelector("#headerQuery").value = "CAKE";
  d.querySelector("#globalSearch").onsubmit({ preventDefault() {} });
  await waitFor(() => d.querySelector("#searchType"));
  const output = () => d.querySelector("#cards").textContent;
  assert.match(
    output(),
    /Recipes.*Cake.*Drafts.*Cake draft.*Templates.*Cake format/,
  );
  d.querySelector("#searchType").value = "templates";
  d.querySelector("#app").oninput();
  assert.ok(d.querySelector("#tags").closest("label").hidden);
  d.querySelector("#fieldText").value = "absent";
  d.querySelector("#app").oninput();
  assert.match(output(), /No matches/);
  d.querySelector("#fieldText").value = "Steps";
  d.querySelector("#app").oninput();
  assert.match(output(), /Cake format/);
  d.querySelector("#searchType").value = "all";
  d.querySelector("#app").oninput();
  assert.doesNotMatch(output(), /Retired/);
  d.querySelector("#advanced").open = true;
  d.querySelector("#searchType").value = "drafts";
  d.querySelector("#app").oninput();
  assert.match(output(), /Cake draft/);
  assert.doesNotMatch(output(), /Templates|Recipes/);
  await w.api.preferences();
  w.history.back();
  await waitFor(() => d.querySelector("#searchType"));
  assert.equal(d.querySelector("#searchType").value, "drafts");
  assert.equal(d.querySelector("#headerQuery").value, "CAKE");
  w.fixture.staff = false;
  await w.api.library(false, false, "all", "cake");
  assert.doesNotMatch(output(), /Drafts|Templates|Cake draft|Cake format/);
  assert.equal(d.querySelector("#recipesChoices").children.length, 2);
  assert.equal(d.querySelector("#draftsChoices"), null);
});
test("Theme changes persist in Preferences and preserve other form edits", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.library();
  assert.equal(d.querySelector("#themeButton"), null);
  await w.api.preferences();
  d.querySelector("#offset").value = "12";
  const choice = d.querySelector("#appearanceChoice");
  const scheme = d.querySelector("#schemeChoice");
  assert.equal(choice.value, "auto");
  assert.equal(scheme.value, "botanical");
  assert.equal(
    d.querySelector("#accountMenu [aria-current]").getAttribute("aria-label"),
    "Settings",
  );
  const gear = d.querySelector("#accountMenu [aria-current]");
  gear.click();
  assert.equal(gear.getAttribute("aria-expanded"), "true");
  assert.match(
    readFileSync("app.css", "utf8"),
    /header #accountMenu \.manageToggle\[aria-current=page\]\{color:white;background:var\(--action\)/,
  );
  scheme.value = "alpine";
  scheme.onchange();
  assert.ok(d.body.classList.contains("alpine"));
  assert.equal(w.localStorage.scheme, "alpine");
  w.system.matches = true;
  w.system.dispatchEvent(new w.Event("change"));
  assert.ok(d.body.classList.contains("dark"));
  choice.value = "dark";
  choice.onchange();
  assert.ok(d.body.classList.contains("dark"));
  assert.equal(w.localStorage.theme, "dark");
  w.system.matches = false;
  w.system.dispatchEvent(new w.Event("change"));
  assert.ok(d.body.classList.contains("dark"));
  scheme.value = "botanical";
  scheme.onchange();
  assert.ok(!d.body.classList.contains("alpine"));
  assert.equal(choice.value, "dark");
  choice.value = "light";
  choice.onchange();
  assert.ok(!d.body.classList.contains("dark"));
  assert.equal(d.querySelector("#offset").value, "12");
});

test("Only Preferences controls visibility and list creation is scoped", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.review = true;
  await w.api.library();
  assert.match(d.querySelector("#app").textContent, /New recipe/);
  assert.equal(d.querySelector("#showOthers,#hideOwn"), null);
  await w.api.library(false, false, "templates");
  assert.match(d.querySelector("#app").textContent, /New template/);
  await w.api.preferences();
  assert.equal(d.querySelectorAll(".prefRow select").length, 4);
  const calls = [];
  w.request = async (action, fields) => {
    calls.push([action, fields.setting, fields.enabled]);
    if (fields.setting === "hideOwn") throw new Error("Denied");
    return { ...w.fixture, showOthers: fields.enabled === "yes" };
  };
  const toggle = d.querySelector("#showOthers");
  toggle.click();
  assert.match(
    d.querySelector("dialog.confirmation p")?.textContent || "",
    /spoil a surprise/,
  );
  assert.deepEqual(calls, []);
  d.querySelector("dialog").close("cancel");
  await waitFor(() => !toggle.disabled);
  assert.equal(toggle.checked, false);
  assert.deepEqual(calls, []);
  toggle.click();
  d.querySelector("dialog").close("yes");
  await waitFor(() => !d.querySelector("#hideOwn").disabled);
  assert.ok(toggle.checked);
  toggle.click();
  assert.equal(d.querySelector("dialog"), null);
  await waitFor(() => !toggle.disabled);
  assert.equal(toggle.checked, false);
  d.querySelector("#hideOwn").click();
  await waitFor(() => !d.querySelector("#hideOwn").disabled);
  assert.equal(d.querySelector("#hideOwn").checked, false);
  assert.deepEqual(calls, [
    ["visibility", "showOthers", "yes"],
    ["visibility", "showOthers", "no"],
    ["visibility", "hideOwn", "yes"],
  ]);
});

test("Filled buttons keep white text in both themes, including dialog confirmations", () => {
  const css = readFileSync("app.css", "utf8");
  const dom = new JSDOM(
    "<style>" +
      css +
      "</style><button class=active></button><dialog open><div class=row><button></button><button class=primary></button></div></dialog>",
  );
  const w = dom.window;
  for (const theme of [
    "",
    "dark",
    "alpine",
    "alpine dark",
    "cornflower",
    "cornflower dark",
  ]) {
    w.document.body.className = theme;
    for (const button of w.document.querySelectorAll(".active,.primary")) {
      const style = w.getComputedStyle(button);
      assert.equal(style.color, "rgb(255, 255, 255)");
      const color = w
        .getComputedStyle(w.document.body)
        .getPropertyValue("--action")
        .trim();
      assert.match(color, /^#[0-9a-f]{6}$/i);
      const luminance = color
        .slice(1)
        .match(/../g)
        .reduce((sum, hex, i) => {
          const v = parseInt(hex, 16) / 255;
          return (
            sum +
            [0.2126, 0.7152, 0.0722][i] *
              (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
      assert.ok(1.05 / (luminance + 0.05) >= 4.5);
    }
  }
  w.close();
});

test("Management precedes Recipes only for authorized maintainers", async (t) => {
  const w = editor(t);
  for (const [staff, manager, manageLanguages, visible] of [
    [true, true, false, true],
    [true, false, true, true],
    [true, false, false, false],
    [false, true, true, false],
  ]) {
    Object.assign(w.fixture, { staff, manager, manageLanguages });
    await w.api.library();
    const menus = Array.from(
      w.document.querySelectorAll("#nav .manageMenu>button"),
      (b) => b.getAttribute("aria-controls"),
    );
    assert.equal(menus.includes("manageChoices"), visible);
    assert.equal(menus[0], visible ? "manageChoices" : "recipesChoices");
    assert.equal(menus.indexOf("recipesChoices"), visible ? 1 : 0);
  }
});

test("Stored appearance loads before navigation and follows browser changes", (t) => {
  const w = editor(t);
  w.localStorage.theme = "dark";
  w.localStorage.scheme = "alpine";
  w.dispatchEvent(new w.Event("storage"));
  assert.ok(w.document.body.matches(".dark.alpine"));
  w.localStorage.theme = "invalid";
  w.localStorage.scheme = "unknown";
  w.dispatchEvent(new w.Event("storage"));
  assert.ok(!w.document.body.matches(".dark,.alpine"));
  w.system.matches = true;
  w.system.dispatchEvent(new w.Event("change"));
  assert.ok(w.document.body.matches(".dark"));
});

test("Both dictionaries sort independently without discarding input", async (t) => {
  const w = editor(t),
    d = w.document;
  const rows = [
    { id: 2, term: "Zed" },
    { id: 3, term: "Alpha" },
    { id: 1, term: "milk" },
  ];
  w.fixture.terms = rows;
  w.fixture.ingredients = rows.map(({ id, term }) => ({
    id,
    name: term,
    aliases: [],
  }));
  for (const [view, input] of [
    ["dictionary", "term"],
    ["ingredientDictionary", "entryName"],
  ]) {
    await w.api[view]();
    const order = d.querySelector("#dictionarySort");
    assert.equal(order.value, "az");
    d.getElementById(input).value = "unsaved";
    for (const [mode, expected] of [
      ["az", "Alpha milk Zed"],
      ["za", "Zed milk Alpha"],
      ["new", "Alpha Zed milk"],
      ["old", "milk Zed Alpha"],
    ]) {
      order.value = mode;
      order.onchange();
      assert.equal(
        Array.from(
          d.querySelectorAll("#dictionaryRows strong"),
          (x) => x.textContent,
        ).join(" "),
        expected,
      );
      assert.equal(d.getElementById(input).value, "unsaved");
    }
  }
  await w.api.dictionary();
  assert.equal(d.querySelector("#dictionarySort").value, "old");
});
test("Edit a unit pair and exclude optional fields for patterns", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.terms = [
    { id: 4, term: "cup", plural: "cups", translatable: true },
  ];
  await w.api.dictionary(4);
  assert.equal(d.querySelector("#plural").value, "cups");
  assert.ok(d.querySelector("#translatable").checked);
  d.querySelector("#pattern").click();
  assert.ok(d.querySelector("#plural").disabled);
  assert.ok(d.querySelector("#translatable").disabled);
  d.querySelector("#pattern").click();
  let args;
  w.request = async (action, fields) => {
    args = [action, fields.id, fields.term, fields.plural, fields.translatable];
    return w.fixture;
  };
  await w.api.changeTerm(4);
  assert.deepEqual(args, ["amount_term", 4, "cup", "cups", "yes"]);
});

test("Ingredient rows use the quantity for pasted and edited units", (t) => {
  const w = editor(t);
  w.fixture.terms = [{ term: "cup", plural: "cups" }];
  const row = w.api.ingredientItem({ name: "Milk", n: "2", unit: "cup" });
  const [, quantity, unit] = row.querySelectorAll("input");
  assert.equal(unit.value, "cups");
  quantity.value = "1";
  quantity.oninput();
  assert.equal(unit.value, "cup");
  unit.value = "cups";
  unit.onchange();
  assert.equal(unit.value, "cup");
});

test("Management groups compact controls and reloads the Preferences path", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.uid = 5;
  w.fixture.manageLanguages = true;
  await w.api.management();
  assert.equal(w.location.pathname, "/management/");
  assert.deepEqual(
    Array.from(d.querySelectorAll(".managementLinks .row"), (row) =>
      Array.from(
        row.querySelectorAll("button"),
        (button) => button.textContent,
      ),
    ),
    [
      ["Categories", "Accounts", "Languages"],
      ["Amounts", "Ingredients", "Tags"],
    ],
  );
  await w.api.preferences();
  assert.equal(w.location.pathname, "/preferences/");
  const length = w.history.length;
  await w.api.startApp();
  assert.ok(d.querySelector("#appearanceChoice"));
  assert.equal(w.history.length, length);
  w.history.back();
  await waitFor(() => d.querySelector(".managementLinks"));
  assert.equal(w.location.pathname, "/management/");
});
test("Direct routes use fresh permissions and recover from missing recipes", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.uid = 6;
  w.fixture.rows = [
    {
      id: 7,
      date: "2026-01-01",
      data: { title: "Bread", base: 2, steps: "Mix" },
    },
  ];
  for (const [path, selector] of [
    ["/management/dictionaries/amounts/", "#term"],
    ["/management/dictionaries/ingredients/", "#entryName"],
    ["/templates/1/edit/", "#templateChoice"],
    ["/recipes/7/", "#portions"],
    ["/drafts/", "#mine"],
  ]) {
    w.history.replaceState(null, "", path);
    await w.api.startApp();
    assert.ok(d.querySelector(selector), path);
    assert.equal(w.location.pathname, path);
  }
  w.fixture.staff = false;
  for (const path of [
    "/recipes/77/",
    "/management/",
    "/templates/",
    "/drafts/",
    "/recipes/7/edit/",
  ]) {
    w.history.replaceState(null, "", path);
    await w.api.startApp();
    assert.equal(w.location.pathname, "/recipes/");
    assert.ok(d.querySelector("#query"));
  }
});
test("Search survives a reload in the same history entry without leaking into links", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.uid = 4;
  await w.api.library(false, false, "all", "lemon");
  d.querySelector("#category").value = "Dessert";
  d.querySelector("#app").oninput();
  assert.equal(w.location.pathname, "/search/");
  assert.equal(w.location.search, "");
  await w.api.startApp();
  assert.equal(d.querySelector("#headerQuery").value, "lemon");
  assert.equal(d.querySelector("#category").value, "Dessert");
  w.fixture.uid = 9;
  await w.api.startApp();
  assert.equal(d.querySelector("#headerQuery").value, "");
  assert.equal(d.querySelector("#category").value, "");
});

test("Prompt is generated from current fields and saves in place on Yes", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.templates(1);
  const rows = d.querySelector("#templateRows");
  d.querySelector("#templateDescription").value = "Weeknight";
  rows.querySelector("textarea").value = "List all herbs";
  w.api.showPrompt();
  const draft = d.querySelector("#promptDraft");
  assert.match(
    draft.value,
    /Nepitella[\s\S]+Food[\s\S]+List all herbs[\s\S]+FORMATTING[\s\S]+timer:/,
  );
  draft.value = "Only this recipe template";
  let sent;
  w.request = async (action, fields) => {
    assert.equal(action, "format");
    sent = fields;
    return { id: 2 };
  };
  const button = (label) =>
    Array.from(d.querySelectorAll(".promptDialog button")).find(
      (b) => b.textContent === label,
    );
  button("Exit").click();
  assert.equal(d.querySelector("dialog.confirmation button").textContent, "No");
  d.querySelector("dialog.confirmation").close("yes");
  await waitFor(() => !d.querySelector("#promptDraft"));
  assert.equal(JSON.parse(sent.fields)[0].prompt, draft.value);
  assert.equal(sent.description, "Weeknight");
  assert.equal(rows, d.querySelector("#templateRows"));
  assert.equal(w.location.pathname, "/templates/2/edit/");
  w.api.showPrompt();
  assert.equal(d.querySelector("#promptDraft").value, draft.value);
  d.querySelector("#promptDraft").value = "discard";
  button("Exit").click();
  d.querySelector("dialog.confirmation").close("cancel");
  await waitFor(() => !d.querySelector("#promptDraft"));
  w.api.showPrompt();
  assert.equal(d.querySelector("#promptDraft").value, draft.value);
  button("Exit").click();
  assert.equal(d.querySelector("dialog"), null);
});
test("Prompt save errors preserve edits and retry can restore automatic generation", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.templates(1);
  w.api.showPrompt();
  const draft = d.querySelector("#promptDraft");
  draft.value = "retry me";
  w.request = async () => {
    throw new Error("Conflict");
  };
  const save = d.querySelector(".promptDialog .primary");
  await save.onclick();
  assert.equal(
    d.querySelector(".promptDialog [role=status]").textContent,
    "Conflict",
  );
  assert.equal(draft.value, "retry me");
  w.request = async () => ({ id: 2 });
  await save.onclick();
  w.api.showPrompt();
  d.querySelector("#promptDraft").value = "";
  w.request = async () => ({ id: 3 });
  await d.querySelector(".promptDialog .primary").onclick();
  w.api.showPrompt();
  assert.match(d.querySelector("#promptDraft").value, /FORMATTING/);
});
test("Descriptions, category picker and keyboard tag completion", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.tagNames = ["Cake", "Carrot"];
  w.fixture.categories = ["Quick", "Fruit"];
  w.fixture.formats[0].description = "Fast prep";
  await w.api.edit();
  assert.equal(d.querySelector("#form").title, "Fast prep");
  d.querySelector("#description").value = "Lunch";
  d.querySelector("#placement0").click();
  d.querySelector("#placement1").click();
  assert.equal(w.api.documentData().category, "Quick\nFruit");
  assert.equal(w.api.documentData().description, "Lunch");
  const field = d.querySelector("#tags");
  field.value = "Sweet, ca";
  field.dispatchEvent(new w.Event("input", { bubbles: true }));
  assert.equal(d.querySelectorAll("#tagOptions button").length, 2);
  for (const key of ["ArrowDown", "Enter"])
    field.dispatchEvent(new w.KeyboardEvent("keydown", { key, bubbles: true }));
  assert.equal(field.value, "Sweet, Carrot, ");
});
test("Descriptions are escaped, shortened and searchable in advanced search", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.rows = [
    {
      id: 1,
      date: "2026-01-02",
      data: {
        title: "Pie",
        description: "<img> Sweet. Flaky. Golden. Secret.",
      },
    },
  ];
  await w.api.library(false, false, "all", "Secret");
  assert.match(d.querySelector("article").textContent, /Sweet/);
  assert.equal(d.querySelector("article img"), null);
  assert.doesNotMatch(d.querySelector("article").textContent, /Secret/);
  d.querySelector("#description").value = "savory";
  d.querySelector("#app").oninput();
  assert.equal(d.querySelector("article"), null);
});
test("Category tree supports ranges, cancellation and applying a decision to remaining recipes", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.categories = ["Pies", "Pies/Sweet", "Quick"];
  w.fixture.rows = [1, 2, 3, 4].map((id) => ({
    id,
    version: 3,
    date: "2026-01-01",
    data: { title: "Pie " + id, category: id === 4 ? "" : "Pies/Sweet" },
  }));
  await w.api.library(false, true);
  assert.equal(d.querySelectorAll("#folders details details").length, 1);
  assert.equal(d.querySelectorAll('details[data-path=""] button').length, 1);
  await w.api.categories();
  const buttons = d.querySelectorAll(".treeRecipe");
  buttons[0].click();
  buttons[2].dispatchEvent(new w.MouseEvent("click", { shiftKey: true }));
  const remove = d.querySelectorAll(".treeTools button")[1];
  const posts = [];
  w.request = async (a, data) => {
    if (a === "catalog") posts.push(data);
    return w.fixture;
  };
  remove.click();
  d.querySelector("dialog").close("delete");
  await waitFor(() => d.querySelector("dialog"));
  d.querySelector("dialog").close("cancel");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(posts.length, 0);
  remove.click();
  d.querySelector("#applyRest").checked = true;
  d.querySelector("dialog").close("keep");
  await waitFor(() => posts.length);
  assert.deepEqual(
    JSON.parse(posts[0].choices).map((r) => r.choice),
    ["keep", "keep", "keep"],
  );
  assert.equal(posts[0].old, "Pies/Sweet");
});
test("Tag dictionary previews affected recipes and cancellation does not mutate", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.tagNames = ["Easy"];
  w.fixture.rows = [
    { id: 1, version: 1, data: { title: "Pear", tags: "easy" } },
  ];
  await w.api.tagDictionary();
  d.querySelector(".tagLine button").click();
  assert.match(d.querySelector("dialog").textContent, /Pear/);
  d.querySelector("dialog").close("cancel");
});

test("Control selection and dragging add placements without dropping the originals", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.categories = ["Sweet", "Quick"];
  w.fixture.rows = [1, 2, 3].map((id) => ({
    id,
    version: 1,
    data: { title: "Pie " + id, category: "Sweet" },
  }));
  await w.api.categories();
  const buttons = d.querySelectorAll(".treeRecipe");
  buttons[0].click();
  buttons[2].dispatchEvent(new w.MouseEvent("click", { ctrlKey: true }));
  const posts = [];
  w.request = async (a, data) => {
    if (a === "catalog") posts.push(data);
    return w.fixture;
  };
  buttons[0].ondragstart({ dataTransfer: { setData() {} } });
  d.querySelector('details[data-path="Quick"]').dispatchEvent(
    new w.Event("drop"),
  );
  assert.equal(posts.length, 0);
  d.querySelector("dialog").close("add");
  await waitFor(() => posts.length);
  assert.equal(posts[0].source, undefined);
  assert.equal(posts[0].op, "assign");
  assert.equal(posts[0].old, "Quick");
  assert.deepEqual(
    JSON.parse(posts[0].choices).map((r) => r.id),
    [1, 3],
  );
  await waitFor(() => !buttons[0].isConnected);
});
async function treeFixture(t) {
  const w = editor(t),
    d = w.document;
  w.fixture.categories = ["Food", "Fruit", "Fruit/Pears"];
  w.fixture.rows = [
    {
      id: 7,
      version: 3,
      date: "2026-01-01",
      data: { title: "Pear", category: "Fruit/Pears" },
    },
  ];
  await w.api.categories();
  const requests = [];
  w.request = async (a, data) => {
    if (a === "catalog") requests.push(data);
    return w.fixture;
  };
  return { w, d, requests, button: d.querySelector(".treeRecipe") };
}
test("Folder drag and rename move the entire branch, excluding descendants as parents", async (t) => {
  const { d, requests } = await treeFixture(t);
  const fruit = d.querySelector('details[data-path="Fruit"]');
  const summary = fruit.querySelector("summary");
  assert.equal(
    d.querySelector('details[data-path=""] summary').draggable,
    false,
  );
  summary.ondragstart({ dataTransfer: { setData() {} } });
  await d
    .querySelector('details[data-path="Food"]')
    .ondrop({ stopPropagation() {}, preventDefault() {} });
  assert.equal(requests[0].name, "Food/Fruit");
  assert.equal(requests[0].op, "move");
  assert.equal(JSON.parse(requests[0].choices)[0].id, 7);
  const fresh = d.querySelector('details[data-path="Fruit"]');
  fresh.querySelectorAll("button")[1].click();
  assert.deepEqual(
    Array.from(d.querySelectorAll("#treeParent option"), (x) => x.value),
    ["", "Food"],
  );
  d.querySelector("#treeName").value = "Produce";
  d.querySelector("dialog").close("save");
  await waitFor(() => requests.length === 2);
  assert.equal(requests[1].name, "Produce");
});
test("Recipe context actions rename and retain the standard delete decision", async (t) => {
  const { w, d, requests, button } = await treeFixture(t);
  button.dispatchEvent(new w.MouseEvent("contextmenu"));
  assert.deepEqual(
    Array.from(d.querySelectorAll("dialog form button"), (b) => b.value),
    ["Open", "Edit", "Copy recipe", "Lists", "Rename", "Delete", "cancel"],
  );
  d.querySelector("dialog").close("Rename");
  await waitFor(() => d.querySelector("#treeName"));
  d.querySelector("#treeName").value = "Pie";
  d.querySelector("dialog").close("save");
  await waitFor(() => !button.isConnected);
  assert.equal(requests[0].op, "title");
  assert.equal(requests[0].name, "Pie");
  d.querySelector(".treeRecipe").dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "F10", shiftKey: true }),
  );
  d.querySelector("dialog").close("Delete");
  await waitFor(() => d.querySelector("dialog [value=keep]"));
  d.querySelector("dialog").close("cancel");
  assert.equal(requests.length, 1);
});
test("Touch scroll cancels the long press and visitors only get Open and Lists", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.staff = false;
  w.fixture.manager = false;
  await w.api.library(false, true);
  const button = d.querySelector(".treeRecipe"),
    touch = { pointerType: "touch", clientX: 0, clientY: 0 };
  button.onpointerdown(touch);
  button.onpointermove({ ...touch, clientY: 25 });
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(d.querySelector("dialog"), null);
  button.onpointerdown(touch);
  await waitFor(() => d.querySelector("dialog"));
  const release = new w.Event("touchend", { cancelable: true });
  button.dispatchEvent(release);
  assert.equal(release.defaultPrevented, true);
  assert.deepEqual(
    Array.from(d.querySelectorAll("dialog form button"), (b) => b.value),
    ["Open", "Lists", "cancel"],
  );
  d.querySelector("dialog").close("cancel");
});
test("Category popup adds children, renames in place and moves without renaming", async (t) => {
  const { w, d, requests } = await treeFixture(t);
  for (const [action, field, value, op, name] of [
    ["Add subcategory", "treeName", "Summer", "add", "Summer"],
    ["Rename", "treeName", "Apples", "move", "Fruit/Apples"],
    ["Move", "treeParent", "Food", "move", "Food/Pears"],
  ]) {
    const item = d.querySelector('details[data-path="Fruit/Pears"] summary');
    const open = item.parentElement.open;
    item.dispatchEvent(new w.MouseEvent("contextmenu"));
    assert.equal(item.parentElement.open, open);
    assert.deepEqual(
      [...d.querySelectorAll("dialog button")].map((b) => b.value),
      [
        "New recipe",
        "Add top-level category",
        "Add subcategory",
        "Rename",
        "Move",
        "Delete",
        "cancel",
      ],
    );
    d.querySelector("dialog").close(action);
    await waitFor(() => d.getElementById(field));
    assert.equal(d.querySelectorAll("#treeName,#treeParent").length, 1);
    d.getElementById(field).value = value;
    d.querySelector("dialog").close("save");
    await waitFor(() => !item.isConnected);
    const sent = requests.at(-1);
    assert.equal(sent.op, op);
    assert.equal(sent.old, "Fruit/Pears");
    assert.equal(sent.name, name);
  }
});
test("Landing folder actions respect manager scope and preserve deletion prompts", async (t) => {
  const { w, d, requests } = await treeFixture(t);
  await w.api.library(false, true);
  const folder = () => d.querySelector('details[data-path="Fruit"] summary');
  d.querySelector('details[data-path=""] summary').dispatchEvent(
    new w.MouseEvent("contextmenu"),
  );
  assert.deepEqual(
    [...d.querySelectorAll("dialog button")].map((b) => b.value),
    ["New recipe", "Add top-level category", "cancel"],
  );
  d.querySelector("dialog").close("cancel");
  folder().dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "F10", shiftKey: true }),
  );
  d.querySelector("dialog").close("Delete");
  await waitFor(() => d.querySelector("dialog.confirmation"));
  d.querySelector("dialog").close("yes");
  await waitFor(() => d.querySelector("dialog [value=keep]"));
  d.querySelector("dialog").close("cancel");
  assert.equal(requests.length, 0);
  w.fixture.manager = false;
  w.fixture.staff = false;
  await w.api.library(false, true);
  assert.equal(folder().oncontextmenu, null);
});
test("Long pressing a category leaves it closed and suppresses release taps", async (t) => {
  const { d, w, requests } = await treeFixture(t);
  const item = d.querySelector('details[data-path="Fruit"] summary');
  item.onpointerdown({ pointerType: "touch", clientX: 5, clientY: 8 });
  await waitFor(() => d.querySelector("dialog.treeDialog"));
  const end = new w.Event("touchend", { cancelable: true });
  item.dispatchEvent(end);
  assert.equal(end.defaultPrevented, true);
  d.querySelector("dialog").close("cancel");
  item.dispatchEvent(
    new w.MouseEvent("click", { detail: 1, cancelable: true }),
  );
  assert.equal(item.parentElement.open, false);
  assert.equal(requests.length, 0);
});

test("New recipe from a nested category preselects only the chosen folder in either tree", async (t) => {
  for (const manage of [true, false]) {
    const { d, w, requests } = await treeFixture(t);
    if (!manage) {
      w.fixture.manager = false;
      await w.api.library(false, true);
    }
    const item = d.querySelector('details[data-path="Fruit/Pears"] summary');
    item.dispatchEvent(
      new w.MouseEvent("contextmenu", { clientX: 120, clientY: 100 }),
    );
    const menu = d.querySelector(".treeContext");
    assert.equal(menu.style.left, "123px");
    assert.equal(menu.style.top, "100px");
    if (!manage)
      assert.deepEqual(
        [...menu.querySelectorAll("button")].map((b) => b.value),
        ["New recipe", "cancel"],
      );
    menu.close("New recipe");
    await waitFor(() => d.querySelector("#placements"));
    assert.equal(w.api.documentData().category, "Fruit/Pears");
    assert.equal(w.location.pathname, "/recipes/new/");
    assert.equal(d.querySelectorAll("#placements :checked").length, 1);
    assert.equal(requests.length, 0);
    d.querySelector("#placements :checked").click();
    assert.equal(w.api.documentData().category, "");
  }
});
test("Recipe menu fits the viewport and dismisses on outside press or Escape", async (t) => {
  const { w, d, button } = await treeFixture(t);
  button.dispatchEvent(
    new w.MouseEvent("contextmenu", {
      clientX: w.innerWidth,
      clientY: w.innerHeight,
    }),
  );
  const menu = d.querySelector(".treeContext");
  assert.ok(parseInt(menu.style.left) < w.innerWidth);
  menu.dispatchEvent(new w.KeyboardEvent("keydown", { key: "ArrowDown" }));
  assert.equal(d.activeElement.value, "Edit");
  menu.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
  assert.equal(d.querySelector("dialog"), null);
  button.dispatchEvent(new w.MouseEvent("contextmenu"));
  d.body.dispatchEvent(new w.Event("pointerdown"));
  assert.equal(d.querySelector("dialog"), null);
});
test("Copy from tree opens a separate untitled recipe with the same content and privacy", async (t) => {
  const { w, d, button } = await treeFixture(t);
  const original = w.fixture.rows[0];
  original.private = true;
  original.form = 1;
  Object.assign(original.data, {
    description: "Winter",
    base: "2",
    tags: "Fruit",
    comments: "Hot",
    editorial: "Keep",
    ingredients: JSON.stringify([{ name: "Pear", n: "3", unit: "g" }]),
    steps: "Wash pears",
  });
  const snapshot = JSON.stringify(original);
  button.dispatchEvent(new w.MouseEvent("contextmenu"));
  d.querySelector("dialog").close("Copy recipe");
  await waitFor(() => d.querySelector("#title"));
  assert.equal(d.activeElement.id, "title");
  assert.equal(w.location.pathname, "/recipes/new/");
  const data = w.api.documentData();
  assert.equal(data.title, "");
  for (const key of [
    "description",
    "tags",
    "category",
    "comments",
    "editorial",
    "base",
  ])
    assert.equal(data[key], original.data[key]);
  assert.equal(JSON.parse(data.ingredients)[0].name, "Pear");
  assert.ok(d.querySelector("#private").checked);
  assert.equal(d.querySelector("#form").value, "1");
  assert.equal(JSON.stringify(original), snapshot);
  let payload;
  w.request = async (a, x) => {
    assert.equal(a, "save");
    payload = x;
    return { id: 8, draft: true, data: JSON.parse(x.data) };
  };
  await w.api.save(false);
  assert.equal(payload.id, "");
  assert.equal(payload.copyFrom, 7);
  assert.equal(payload.copyVersion, 3);
  assert.equal(original.data.title, "Pear");
});
test("Copy is available in the reader but not the editor", async (t) => {
  const { w, d } = await treeFixture(t);
  await w.api.read(7);
  assert.ok(d.querySelector('button[data-action="copyRecipe"]'));
  assert.equal(d.querySelector("#folders"), null);
  await w.api.copyRecipe(w.fixture.rows[0]);
  assert.equal(d.querySelector("#title").value, "");
  assert.equal(d.querySelector('button[data-action*="copyRecipe"]'), null);
  assert.equal(d.querySelector("#folders"), null);
});
test("Search displays a localized edit timestamp only when known", async (t) => {
  const { w, d } = await treeFixture(t);
  const stamp = "2026-03-22T11:25:00Z";
  w.fixture.rows[0].edited = stamp;
  await w.api.library(false, false, "all", "Pear");
  assert.equal(d.querySelector(".editStamp time").dateTime, stamp);
  assert.match(d.querySelector(".editStamp").textContent, /Last edited.*2026/);
  w.fixture.rows[0].edited = null;
  d.querySelector("#app").oninput();
  assert.equal(d.querySelector(".editStamp"), null);
});
test("Sort by name, creation and last edit in each direction across search paths", async (t) => {
  const w = editor(t),
    d = w.document;
  const format = w.fixture.formats[0];
  const dates = ["2026-01-01", "2026-02-01", "2026-03-01"];
  const rows = ["Pear", "Apple", "Berry"].map((title, i) => ({
    id: i + 1,
    date: dates[i],
    edited: [dates[1], dates[0], null][i],
    data: { title, tags: "test" },
  }));
  const orders = {
    "date-desc": "Berry,Apple,Pear",
    "date-asc": "Pear,Apple,Berry",
    "title-asc": "Apple,Berry,Pear",
    "title-desc": "Pear,Berry,Apple",
    "edited-asc": "Apple,Pear,Berry",
    "edited-desc": "Pear,Apple,Berry",
  };
  for (const [draft, mode] of [
    [false, "browse"],
    [false, "search"],
    [false, "all"],
    [true, "search"],
    [false, "templates"],
  ]) {
    w.fixture.rows = rows.map((r) => ({ ...r, draft }));
    w.fixture.formats =
      mode === "templates"
        ? rows.map((r) => ({
            ...format,
            id: r.id,
            name: r.data.title,
            created: r.date,
            edited: r.edited,
          }))
        : [];
    await w.api.library(draft, false, mode);
    for (const [order, expected] of Object.entries(orders)) {
      const select = d.querySelector("#resultSort");
      select.value = order;
      select.dispatchEvent(new w.Event("input", { bubbles: true }));
      assert.equal(
        [...d.querySelectorAll("#cards .grid h2")]
          .map((x) => x.textContent)
          .join(","),
        expected,
        mode + " " + order,
      );
    }
    assert.equal(w.history.state.filters.resultSort, "edited-desc");
    assert.deepEqual(
      w.fixture.rows.map((r) => r.id),
      [1, 2, 3],
    );
  }
});
test("Recipe drops ask for a decision, cancellation sends nothing, moving includes source", async (t) => {
  const { w, d, requests } = await treeFixture(t);
  const drop = () => {
    d.querySelector(".treeRecipe").ondragstart({
      dataTransfer: { setData() {} },
    });
    d.querySelector('details[data-path="Food"]').dispatchEvent(
      new w.Event("drop"),
    );
  };
  drop();
  d.querySelector("dialog").close("cancel");
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(requests.length, 0);
  drop();
  d.querySelector("dialog").close("move");
  await waitFor(() => requests.length);
  assert.equal(requests[0].source, "Fruit/Pears");
  assert.equal(requests[0].old, "Food");
  assert.equal(requests[0].op, "assign");
});
test("Recipe list tree keeps filters and opens recipes without enabling drag", async (t) => {
  const { w, d } = await treeFixture(t);
  await w.api.library();
  const button = d.querySelector("#folders .treeRecipe");
  assert.equal(button.draggable, false);
  d.querySelector("#query").value = "No match";
  d.querySelector("#app").oninput();
  assert.equal(d.querySelector("#cards article"), null);
  button.ondblclick();
  await waitFor(() => d.querySelector("#portions"));
  assert.equal(w.location.pathname, "/recipes/7/");
  assert.equal(d.querySelector("#folders"), null);
  w.history.back();
  await waitFor(() => d.querySelector("#query"));
  assert.equal(d.querySelector("#query").value, "No match");
});

test("Reader toggles cooking and editor history previews without overwriting", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.rows[0].data.steps = "Mix well.";
  await w.api.read(7);
  assert.ok(d.querySelector('[data-action="historyList"]'));
  w.api.guide(0);
  assert.equal(
    d.querySelector("#cookingToggle").textContent,
    "Exit cooking view",
  );
  w.api.guide(-1);
  assert.equal(d.querySelector("#cookingToggle").textContent, "Start cooking");
  await w.api.edit(7);
  assert.ok(d.querySelector('[data-action="historyList"]'));
  w.request = async () => ({
    versions: [{ title: "Old <img>", steps: "Bake." }],
  });
  await w.api.historyList();
  const list = d.querySelectorAll("#revisionView aside button");
  assert.equal(list.length, 2);
  list[1].click();
  assert.match(d.querySelector("#revisionView section").textContent, /Bake/);
  assert.equal(d.querySelector("#revisionView img"), null);
  assert.equal(d.querySelector("#title").value, "Pear");
  d.querySelector("#revisionView section button").click();
  assert.equal(d.querySelector("#title").value, "Old <img>");
  assert.equal(d.querySelector("#revisionView"), null);
});

test("Reader history opens the selected revision in the editor for maintainers only", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.staff = false;
  await w.api.read(7);
  assert.equal(d.querySelector('[data-action="historyList"]'), null);
  w.fixture.staff = true;
  await w.api.read(7);
  w.request = async () => ({ versions: [{ title: "Prior" }] });
  await w.api.historyList();
  d.querySelector("#revisionView aside button:last-child").click();
  d.querySelector("#revisionView section button").click();
  await waitFor(() => d.querySelector("#title")?.value === "Prior");
  assert.equal(w.location.pathname, "/recipes/7/edit/");
});
test("Home personalizes latest visible recipes and resumes cooking", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.offset = 0;
  await w.api.library();
  await w.api.preferences();
  assert.equal(d.querySelector("#signedIn bdi").textContent, "reader");
  d.querySelector("#displayName").value = " Alex ";
  await w.api.savePrefs();
  assert.equal(d.querySelector("#signedIn bdi").textContent, "Alex");
  w.fixture.rows[0].data.steps = "Mix. Bake. Serve.";
  w.fixture.rows.push(
    {
      id: 9,
      date: "2026-03-01",
      author: "Sam",
      image: true,
      data: { title: "Apple", description: "Tart." },
    },
    { id: 10, draft: true, data: { title: "Secret" } },
  );
  await w.api.read(7);
  d.querySelector("#portions").value = "3";
  d.querySelector("#options").oninput();
  w.api.guide(1);
  await w.api.library(false, true);
  assert.match(d.querySelector("#homeContent h1").textContent, /Alex/);
  assert.match(
    d.querySelector(".homeEntry").textContent,
    /Apple.*Tart.*By Sam/,
  );
  assert.doesNotMatch(d.querySelector("#homeContent").textContent, /Secret/);
  const checkColumns = () => {
    const lists = d.querySelector(".homeLinks").parentElement;
    const cooking = d.querySelector(".resumeCard").parentElement;
    assert.notEqual(lists, cooking);
    assert.ok(lists.querySelector(".latest"));
    assert.ok(cooking.querySelector(".updates"));
  };
  checkColumns();
  await d.querySelector("#resumeCooking").onclick();
  assert.equal(d.querySelector("#portions").value, "3");
  assert.match(d.querySelector("#guided").textContent, /Step 2/);
  w.fixture.rows[0].version++;
  await w.api.library(false, true);
  assert.equal(d.querySelector("#resumeCooking"), null);
  checkColumns();
  w.fixture.rows = [];
  await w.api.library(false, true);
  assert.doesNotMatch(d.querySelector("#homeContent").textContent, /Pear/);
});
test("Tree orders recipes before child folders and previews descriptions on hover", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.rows.push(
    { id: 4, data: { title: "Zest", category: "Fruit" } },
    { id: 5, data: { title: "Apple", category: "Fruit", description: "Tart" } },
  );
  await w.api.categories();
  const folder = d.querySelector('[data-path="Fruit"]');
  const first = folder.querySelector(".treeRecipe");
  assert.equal(first.textContent, "Apple");
  assert.ok(
    first.compareDocumentPosition(folder.querySelector("details")) &
      w.Node.DOCUMENT_POSITION_FOLLOWING,
  );
  assert.ok(first.querySelector("svg"));
  first.onpointerenter({ pointerType: "mouse" });
  assert.match(d.querySelector("#recipeTip").textContent, /Tart/);
  first.dispatchEvent(new w.Event("pointerleave"));
  assert.equal(d.querySelector("#recipeTip"), null);
  first.click();
  first.dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "Delete", bubbles: true }),
  );
  assert.ok(d.querySelector("dialog [value=keep]"));
});
test("Top-level action creates a root and Cornflower supports dark appearance", async (t) => {
  const { w, d, requests } = await treeFixture(t);
  d.querySelector("summary").dispatchEvent(new w.MouseEvent("contextmenu"));
  d.querySelector("dialog").close("Add top-level category");
  await waitFor(() => d.querySelector("#treeName"));
  d.querySelector("#treeName").value = "Meals";
  d.querySelector("dialog").close("save");
  await waitFor(() => requests.length);
  assert.equal(requests[0].old, "");
  await w.api.preferences();
  const choice = d.querySelector("#schemeChoice");
  choice.value = "cornflower";
  choice.onchange();
  assert.ok(d.body.classList.contains("cornflower"));
});

test("Personal lists are independent, searchable, reloadable and recover from failed writes", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.staff = false;
  w.fixture.rows.push({ id: 9, date: "2026-03-01", data: { title: "Apple" } });
  await w.api.library(false, true);
  assert.deepEqual(
    [...d.querySelectorAll(".homeLinks a")].map((a) => a.pathname),
    ["/lists/favorites/", "/lists/to-try/"],
  );
  await w.api.read(7);
  const mark = (key) => d.querySelector("#mark-" + key);
  assert.deepEqual(
    [...d.querySelectorAll("#moreChoices button")].map((b) => b.textContent),
    ["Export"],
  );
  let fail = true;
  w.request = async (action, data) => {
    if (action === "load") return w.fixture;
    assert.equal(action, "membership");
    assert.equal(data.id, 7);
    if (fail) throw Error("Denied");
    return { ok: true };
  };
  await mark("favorites").onclick();
  assert.equal(mark("favorites").getAttribute("aria-pressed"), "false");
  assert.match(d.querySelector("#alert").textContent, /Denied/);
  fail = false;
  await mark("favorites").onclick();
  d.querySelector("[aria-controls=marksChoices]").click();
  assert.equal(d.querySelector("#marksChoices").hidden, false);
  await mark("to-try").onclick();
  assert.equal(mark("to-try").getAttribute("aria-pressed"), "true");
  await mark("favorites").onclick();
  assert.equal(mark("favorites").getAttribute("aria-pressed"), "false");
  d.querySelector("[aria-controls=listsChoices]").parentElement.onpointerenter({
    pointerType: "mouse",
  });
  assert.equal(d.querySelector("#listsChoices").hidden, false);
  d.querySelector("#listsChoices .dictToggle").click();
  d.querySelector("#viewLists button:last-child").click();
  await waitFor(() => d.querySelector("#cards"));
  assert.equal(w.location.pathname, "/lists/to-try/");
  assert.match(d.querySelector("#cards").textContent, /Pear/);
  assert.doesNotMatch(d.querySelector("#cards").textContent, /Apple/);
  d.querySelector("#query").value = "apple";
  d.querySelector("#query").dispatchEvent(
    new w.Event("input", { bubbles: true }),
  );
  assert.equal(d.querySelector("#cards").textContent.includes("Pear"), false);
  w.history.replaceState(null, "", "/lists/favorites/");
  await w.api.startApp();
  assert.equal(d.querySelector("h1").textContent, "Favorites");
  assert.doesNotMatch(d.querySelector("#cards").textContent, /Pear/);
  await w.api.read(7);
  await mark("to-try").onclick();
  assert.equal(mark("to-try").getAttribute("aria-pressed"), "false");
});
test("Settings menu offers security settings and reader actions support keyboard dismissal", async (t) => {
  const { w, d } = await treeFixture(t);
  await w.api.library();
  const gear = d.querySelector("[aria-controls=accountChoices]");
  gear.click();
  assert.deepEqual(
    [...d.querySelectorAll("#accountChoices button")].map((b) => b.textContent),
    [
      "Preferences",
      "Change password",
      "Set up authenticator",
      "Active sessions",
      "Sign out",
    ],
  );
  d.querySelector("#accountChoices button:nth-child(2)").click();
  assert.ok(d.querySelector("dialog[open] #securityNew"));
  d.querySelector("dialog").close();
  await w.api.read(7);
  const more = d.querySelector("[aria-controls=moreChoices]");
  more.dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
  );
  assert.deepEqual(
    [...d.querySelectorAll("#moreChoices button")].map((b) => b.textContent),
    ["Edit", "Copy", "History", "Export"],
  );
  assert.equal(d.activeElement.textContent, "Edit");
  d.activeElement.dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  assert.equal(d.activeElement, more);
  assert.ok(d.querySelector("#moreChoices").hidden);
  w.fixture.rows[0].draft = true;
  await w.api.read(7);
  assert.equal(d.querySelector(".starGroup"), null);
});
test("Publishing a working draft opens the published parent in the reader", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.rows[0].draft = true;
  w.fixture.rows[0].form = 1;
  await w.api.edit(7);
  w.request = async (action, data) => {
    assert.equal(action, "save");
    assert.equal(data.publish, "yes");
    return { id: 12, draft: false, data: JSON.parse(data.data) };
  };
  const saved = w.api.save(true);
  d.querySelector("dialog.confirmation")?.close("yes");
  await saved;
  assert.equal(w.location.pathname, "/recipes/12/");
  assert.ok(d.querySelector("#cookingToggle"));
  assert.equal(
    w.fixture.rows.some((r) => r.id === 7),
    false,
  );
});

test("Manage lists supports validation, copies, renaming and confirmed deletion", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.lists = { favorites: [7], "to-try": [] };
  await w.api.library(false, false, "listManager");
  assert.equal(w.location.pathname, "/lists/manage/");
  assert.equal(d.querySelectorAll(".listRow").length, 2);
  const calls = [];
  w.request = async (action, data) => {
    if (action === "load") return w.fixture;
    calls.push([action, data.list, data.name]);
    if (data.name === "Favorites")
      throw Error("This list name is already in use.");
    const empty = action === "delete_list";
    return {
      listNames: empty ? {} : { "list-8": data.name },
      lists: {
        "to-try": [],
        favorites: [],
        ...(empty ? {} : { "list-8": [7] }),
      },
    };
  };
  const submit = async (name) => {
    d.querySelector("#listName").value = name;
    d.querySelector("dialog form").requestSubmit();
    await waitFor(
      () =>
        !d.querySelector("dialog") ||
        d.querySelector("dialog [role=alert]")?.textContent,
    );
  };
  d.querySelector("#listsChoices>button:nth-child(2)").click();
  await submit("Favorites");
  assert.match(d.querySelector("dialog [role=alert]").textContent, /in use/);
  await submit("Lunch");
  assert.equal(calls.at(-1)[0], "create_list");
  d.querySelector(".listRow button:nth-child(2)").click();
  await submit("Weekend");
  assert.deepEqual(calls.at(-1), ["copy_list", "favorites", "Weekend"]);
  d.querySelector(".listRow:last-child button:nth-child(3)").click();
  assert.equal(d.querySelector("#listName").value, "Weekend");
  await submit("<b>Sunday</b>");
  assert.deepEqual(calls.at(-1), ["rename_list", "list-8", "<b>Sunday</b>"]);
  assert.equal(d.querySelector("#listRows b"), null);
  d.querySelector(".listRow:last-child button:last-child").click();
  d.querySelector("dialog").close("cancel");
  assert.equal(calls.length, 4);
  d.querySelector(".listRow:last-child button:last-child").click();
  d.querySelector("dialog").close("yes");
  await waitFor(() => d.querySelectorAll(".listRow").length === 2);
  assert.equal(calls.at(-1)[0], "delete_list");
});
test("View submenu and reader include private lists and safely handle stale links", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.listNames = { "list-8": "<b>Lunch</b>" };
  w.fixture.lists = { "list-8": [7] };
  await w.api.library();
  const view = d.querySelector("#listsChoices .dictToggle");
  d.querySelector("[aria-controls=listsChoices]").parentElement.onpointerenter({
    pointerType: "mouse",
  });
  view.focus();
  view.dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
  );
  assert.equal(d.activeElement.textContent, "Favorites");
  d.querySelector("#viewLists button:last-child").click();
  await waitFor(() => d.querySelector("h1")?.textContent === "<b>Lunch</b>");
  assert.equal(w.location.pathname, "/lists/list-8/");
  assert.equal(d.querySelector("h1 b"), null);
  assert.match(d.querySelector("#cards").textContent, /Pear/);
  await w.api.read(7);
  const mark = d.querySelector("#mark-list-8");
  assert.equal(mark.getAttribute("aria-pressed"), "true");
  await mark.onclick();
  assert.equal(mark.getAttribute("aria-pressed"), "false");
  w.fixture.listNames = {};
  w.history.replaceState(null, "", "/lists/list-8/");
  await w.api.startApp();
  assert.equal(d.querySelector("h1").textContent, "List unavailable");
});

test("Header hover and search order match the dashboard navigation", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.library();
  assert.deepEqual(
    [...d.querySelectorAll("#nav .manageToggle")].map((b) => b.textContent),
    ["Management", "Recipes", "Lists", "Drafts", "Templates"],
  );
  for (const key of ["recipes", "drafts", "templates"])
    assert.ok(
      d
        .querySelector("#" + key + "Choices")
        .firstElementChild.matches("form.menuSearch"),
    );
  const gear = d.querySelector("#accountMenu .manageMenu");
  gear.onpointerenter({ pointerType: "mouse" });
  assert.equal(d.querySelector("#accountChoices").hidden, false);
  gear.onpointerleave({ pointerType: "mouse" });
  assert.equal(d.querySelector("#accountChoices").hidden, true);
});
test("Dashboard honors the selected list, renamed default and deleted list", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.lists = { favorites: [7], "to-try": [], "list-3": [7] };
  w.fixture.listNames = { "to-try": "Later", "list-3": "<b>Dinner</b>" };
  await w.api.library(false, true);
  assert.match(d.querySelector(".homeLinks").textContent, /Later0 recipes/);
  await w.api.preferences();
  d.querySelector("#featuredList").value = "list-3";
  const calls = [];
  w.request = async (a, data) => {
    if (a === "timer") calls.push(data.featuredList);
    return w.fixture;
  };
  await w.api.savePrefs();
  assert.deepEqual(calls, ["list-3"]);
  await w.api.library(false, true);
  assert.equal(
    d.querySelector(".homeLinks a:nth-child(2)").pathname,
    "/lists/list-3/",
  );
  assert.match(d.querySelector(".homeLinks").textContent, /Dinner.*1 recipe/);
  assert.equal(d.querySelector(".homeLinks b"), null);
  d.querySelector("[aria-controls=homeListChoices]").click();
  assert.equal(d.querySelector("#homeListChoices").hidden, false);
  assert.equal(d.querySelectorAll("#homeListChoices button").length, 3);
  w.fixture.lists = { favorites: [] };
  w.fixture.listNames = {};
  w.fixture.featuredList = "";
  await w.api.library(false, true);
  assert.equal(
    d.querySelector(".homeLinks a:nth-child(2)").pathname,
    "/preferences/",
  );
  assert.equal(d.querySelectorAll("#homeListChoices button").length, 1);
  await w.api.library(false, false, "to-try");
  assert.equal(d.querySelector("h1").textContent, "List unavailable");
});
test("List trees keep only matching paths, read-only previews and uncategorized entries", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.rows[0].data.description = "Sweet";
  w.fixture.rows.push(
    { id: 9, date: "2026-03-01", data: { title: "Soup", category: "Food" } },
    { id: 10, date: "2026-03-02", data: { title: "Cake" } },
  );
  w.fixture.lists.favorites = [7, 10];
  await w.api.library(false, false, "favorites");
  assert.deepEqual(
    [...d.querySelectorAll("#folders details")].map((f) => f.dataset.path),
    ["Fruit", "Fruit/Pears", ""],
  );
  assert.doesNotMatch(d.querySelector("#folders").textContent, /Soup|Food/);
  const button = d.querySelector("#folders .treeRecipe");
  button.onpointerenter({ pointerType: "mouse" });
  assert.match(d.querySelector("#recipeTip").textContent, /Sweet/);
  for (const target of [button, d.querySelector("#folders summary")]) {
    target.dispatchEvent(new w.MouseEvent("contextmenu", { bubbles: true }));
    assert.equal(target.draggable, false);
    assert.equal(d.querySelector("dialog"), null);
  }
  await w.api.library(false, false, "to-try");
  assert.equal(d.querySelectorAll("#folders details").length, 0);
});

test("Pinned settings survives pointer leave and closes on outside press", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.library(false, true);
  const gear = d.querySelector("#accountMenu .manageMenu"),
    panel = d.querySelector("#accountChoices");
  gear.onpointerenter({ pointerType: "mouse" });
  gear.querySelector("button").click();
  gear.onpointerleave({ pointerType: "mouse" });
  d.querySelector("#nav .manageMenu").onpointerenter({ pointerType: "mouse" });
  assert.equal(panel.hidden, false);
  d.querySelector("h1").dispatchEvent(
    new w.Event("pointerdown", { bubbles: true }),
  );
  assert.equal(panel.hidden, true);
  gear.querySelector("button").click();
  gear.querySelector("button").click();
  assert.equal(panel.hidden, true);
});
test("Recipe tree lists support hover, repeated toggles, keyboard return and mobile back", async (t) => {
  const { w, d } = await treeFixture(t);
  w.fixture.staff = false;
  w.fixture.manager = false;
  w.fixture.listNames = { "list-8": "<b>Lunch</b>" };
  w.fixture.lists = { favorites: [], "to-try": [7], "list-8": [] };
  await w.api.library(false, true);
  const calls = [];
  w.request = async (action, data) => {
    calls.push([action, data.id, data.list, data.enabled]);
    return { ok: true };
  };
  d.querySelector(".treeRecipe").dispatchEvent(new w.MouseEvent("contextmenu"));
  const trigger = d.querySelector("[value=Lists]"),
    panel = d.querySelector("#treeLists");
  assert.ok(panel.hidden);
  trigger.onpointerenter({ pointerType: "mouse" });
  assert.equal(panel.hidden, false);
  assert.equal(panel.querySelector("b"), null);
  assert.equal(
    panel.querySelector('[data-list="to-try"]').getAttribute("aria-pressed"),
    "true",
  );
  await panel.querySelector('[data-list="favorites"]').onclick();
  assert.match(d.querySelector(".homeLinks").textContent, /Favorites1 recipe/);
  await panel.querySelector('[data-list="to-try"]').onclick();
  await panel.querySelector('[data-list="list-8"]').onclick();
  assert.deepEqual(calls, [
    ["membership", 7, "favorites", "yes"],
    ["membership", 7, "to-try", "no"],
    ["membership", 7, "list-8", "yes"],
  ]);
  assert.equal(panel.hidden, false);
  panel.dispatchEvent(
    new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  assert.ok(panel.hidden);
  assert.equal(d.activeElement, trigger);
  w.innerWidth = 360;
  trigger.click();
  assert.ok(d.querySelector(".treeContext.listDrill"));
  panel.querySelector(".treeListBack").click();
  assert.ok(panel.hidden);
});

test("Backup settings are restricted and persist midnight", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.management();
  assert.doesNotMatch(d.querySelector("#app").textContent, /Backups/);
  w.fixture.backupHour = 3;
  await w.api.backups();
  assert.equal(w.location.pathname, "/management/backups/");
  assert.equal(
    d.querySelector("#backupHour").selectedOptions[0].textContent,
    "03:12",
  );
  w.request = async (action, { hour }) => {
    assert.equal(action, "backup_schedule");
    assert.equal(hour, "0");
  };
  d.querySelector("#backupHour").value = "0";
  await d.querySelector("#backupSave").onclick();
  assert.equal(w.fixture.backupHour, 0);
});
test("German changelog has a translation for every homepage update", async (t) => {
  const w = editor(t);
  w.eval(
    readFileSync("locale.js", "utf8") +
      ";german=true;window.translate=translate;",
  );
  await w.api.library(false, true);
  const updates = w.document.querySelector(".updates").textContent;
  assert.match(updates, /Datensicherungen/);
  assert.doesNotMatch(
    updates,
    /Choose|Preview|Continue|Display name|Sort results|Duplicate|Copy a recipe|changelog|Administrators/,
  );
});

test("Authenticator setup confirms the code before changing settings", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.library();
  const calls = [];
  w.request = async (action) => {
    calls.push(action);
    return { qr: "abc", manual: "KEY" };
  };
  d.querySelector("#accountChoices button:nth-child(3)").click();
  const form = d.querySelector("dialog form");
  const send = () => form.onsubmit({ preventDefault() {} });
  await send();
  assert.ok(d.querySelector("#securityCode"));
  assert.ok(!w.fixture.hasAuthenticator);
  await send();
  assert.deepEqual(calls, ["begin_authenticator", "confirm_authenticator"]);
  assert.equal(w.fixture.hasAuthenticator, true);
  assert.doesNotMatch(
    d.querySelector("#accountChoices").textContent,
    /Set up authenticator/,
  );
});

test("Settings show current session and replace codes only after verification", async (t) => {
  const w = editor(t),
    d = w.document;
  w.fixture.hasAuthenticator = true;
  await w.api.library();
  w.request = async (action) =>
    action === "sessions"
      ? { sessions: [{ current: true, active: 100 }] }
      : { codes: ["sample-code"] };
  const click = (label) =>
    [...d.querySelectorAll("#accountChoices button")]
      .find((b) => b.textContent === label)
      .click();
  click("Active sessions");
  await waitFor(() => d.querySelector("dialog"));
  assert.match(d.querySelector("dialog").textContent, /This session/);
  d.querySelector("dialog").close();
  click("Replace recovery codes");
  assert.equal(d.querySelector("dialog pre"), null);
  await d.querySelector("dialog form").onsubmit({ preventDefault() {} });
  assert.equal(d.querySelector("dialog pre").textContent, "sample-code");
});

test("Strict CSP actions open recipes and keep user markup inert", async (t) => {
  const { w, d } = await treeFixture(t);
  const recipe = w.fixture.rows[0];
  recipe.data.title = '<em id="untrusted">Pear</em>';
  recipe.data.comments = '**fruit** <span id="unsafe">test</span>';
  await w.api.library();
  const entry = d.querySelector('article[data-action="read:7"]');
  assert.ok(entry);
  assert.equal(d.querySelector("#untrusted"), null);
  entry.querySelector("h2").click();
  await waitFor(() => d.querySelector("#cookingToggle"));
  assert.equal(
    d.querySelector("#unsafe,#untrusted,[onclick],[onchange]"),
    null,
  );
  d.querySelector('[data-action="toggleLayout"]').click();
  assert.ok(d.querySelector("#layout").classList.contains("split"));
});
test("Editor toolbar uses delegated formatting and undo actions", async (t) => {
  const w = editor(t),
    d = w.document;
  await w.api.edit();
  const field = d.querySelector("#comments");
  field.value = "hello";
  field.setSelectionRange(0, 5);
  d.querySelector('[data-target="comments"][data-format="b"]').click();
  assert.equal(field.value, "**hello**");
  assert.equal(d.querySelector("[onclick],[onmousedown],[onfocus]"), null);
  assert.equal(d.querySelector("#undoRecipe").dataset.action, "undo");
});

test("Only the demo extension can add a reset action", async (t) => {
  const w = editor(t);
  w.fixture.canReset = true;
  await w.api.management();
  assert.ok(w.document.querySelector('[data-action="resetDemo"]'));
  delete w.cookbookTools;
  await w.api.management();
  assert.equal(w.document.querySelector('[data-action="resetDemo"]'), null);
  assert.doesNotMatch(
    readFileSync("client.js", "utf8"),
    /demo_reset|resetDemo/,
  );
});
