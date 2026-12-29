const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { JSDOM } = require("jsdom");
const source = readFileSync("client.js", "utf8").replace(
  /landing\(\);\s*$/,
  "",
);
const waitFor = async (condition) => {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("Expected view did not appear after navigation");
};
function editor(t) {
  const dom = new JSDOM(
    "<div id=app></div><div id=nav></div><div id=alert></div><div id=clock></div>",
    {
      runScripts: "outside-only",
      pretendToBeVisual: true,
      url: "https://example.test",
    },
  );
  t.after(() => dom.window.close());
  const w = dom.window;
  w.translate = (text) => text;
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function (value) {
    this.returnValue = value;
    this.open = false;
    this.onclose();
  };
  w.fixture = {
    rows: [],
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
      ";state=window.fixture;post=(...args)=>window.request(...args);window.api={management,preferences,edit,library,ingredientDictionary,resetDemo,calculate,documentData};",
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
  const menu = d.querySelector(".manageToggle"),
    panel = d.querySelector(".manageOptions"),
    trigger = d.querySelector(".dictToggle"),
    sub = d.querySelector(".dictOptions");
  assert.ok(panel.hidden);
  menu.click();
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
  d.querySelector(".manageToggle").click();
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
