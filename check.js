const assert = require("node:assert/strict");
const lines = (text) => (text || "").split("\n").filter((x) => x.trim()),
  esc = String;
const src = require("node:fs").readFileSync("client.js", "utf8");
const {
  calculate,
  parseIngredientLine,
  highlightAllocations,
  duration,
  timerLabel,
  ordered,
  cookingRows,
  guidedFrames,
} = require("node:vm").runInNewContext(
  src.slice(
    src.indexOf("let cachedTerms"),
    src.indexOf("async function read("),
  ) +
    "; ({calculate,parseIngredientLine,highlightAllocations,duration,timerLabel,ordered,cookingRows,guidedFrames})",
  {
    lines,
    state: {
      terms: [
        { term: "g" },
        { term: "cup", plural: "cups" },
        { term: "Prise", plural: "Prisen" },
        { term: "small box", plural: "small boxes" },
        { term: "stück" },
        { term: "scoops?|spoons?", pattern: true },
      ],
    },
    esc,
    translate: (value) => value,
  },
);
assert.match(
  calculate({ steps: "Mix flour (250 g)\nAdd flour (50 g)" }).list,
  /300 g/,
  "Two flour allocations of 250 g and 50 g must total 300 g",
);
assert.equal(
  calculate(
    {
      steps:
        "Mix eggs (1)\n[multiple] Divide\n[A] Add cocoa (10 g)\n[B] Add cinnamon (10 g)",
    },
    3,
    { A: 1.5, B: 1.5 },
  ).issues.length,
  0,
  "Three eggs in a shared batter must allow two 1.5-portion variations",
);
assert.equal(
  calculate({ steps: "[A] Mix eggs (1)\n[B] Mix eggs (1)" }, 3, {
    A: 1.5,
    B: 1.5,
  }).issues.length,
  2,
  "Separate batters must each report their fractional egg allocation",
);

assert.match(
  calculate(
    { ingredients: JSON.stringify([{ name: "Lemon", n: "1", policy: "up" }]) },
    1.5,
  ).list,
  /2/,
  "Round-up policy must turn 1.5 lemons into 2",
);
assert.match(
  calculate({ ingredients: "Rice | 20 | g | exact | Base" }, 2).list,
  /40 g/,
  "Doubling a legacy ingredient row must scale 20 g of rice to 40 g",
);
assert.equal(parseIngredientLine("• 200 g flour").name, "flour");
assert.equal(parseIngredientLine("2 eggs").n, "2");
assert.equal(parseIngredientLine("Milk (1,5 l)").n, "1.5");
assert.equal(
  highlightAllocations("Mix flour (20 g) and eggs **(2)**"),
  "Mix flour **(20 g)** and eggs **(2)**",
);
assert.equal(duration("10 min"), 600);
assert.equal(duration("10 Minuten"), 600);
assert.equal(duration("1 h"), 3600);
assert.equal(duration("5 kg"), 0);
const rows = [
  { type: "instructions", order: 2 },
  { type: "list" },
  { type: "instructions", order: 1 },
];
assert.equal(ordered(cookingRows(rows)).length, 2);
assert.equal(ordered(rows)[0].order, 1);
assert.equal(ordered(cookingRows([{ type: "list" }])).length, 1);
assert.equal(
  calculate({ steps: "[timer:10 min] Rest" }).steps[0].text,
  "[timer:10 min] Rest",
  "Leading timers must survive variation parsing",
);
console.log("Recipe authoring and scaling checks passed.");
assert.equal(duration("8:30min"), 510);
assert.equal(duration("1:30 h"), 5400);
assert.equal(duration("0:05 min"), 5);
assert.equal(duration("1:60h"), 0);
assert.equal(duration("1:30sec"), 0);
assert.equal(timerLabel(-62), "−1:02");
assert.equal(parseIngredientLine("3 Stück Eier").name, "Eier");
assert.equal(parseIngredientLine("3 scoops cocoa").unit, "scoops");
assert.equal(highlightAllocations("Eier ( 3 Stück)"), "Eier **( 3 Stück)**");
assert.match(calculate({ steps: "Eier ( 3 Stück)" }, 2).list, /6 Stück/);
const frames = guidedFrames(
  [
    { index: 0, text: "Chop. Mix." },
    { index: 1, text: "Bake. Serve." },
    { index: 2, text: "[timer:10 min]" },
  ],
  "en",
);
assert.deepEqual(
  Array.from(frames, (f) => f.text),
  ["Chop. Mix.", "Mix. Bake.", "Bake. Serve.", "[timer:10 min]"],
);
assert.equal(frames[3].index, 2);

const portionsTest = {
  base: 2,
  ingredients: "Flour | 2 | cups",
  steps: "Add Flour (1 cup)\nMix Flour (1 cups)",
};
const two = calculate(portionsTest);
assert.equal(two.issues.length, 0);
assert.match(two.list, /2 cups/);
assert.ok(two.steps.every((s) => s.text.includes("**(1 cup)**")));
const four = calculate(portionsTest, 4);
assert.match(four.list, /4 cups/);
assert.ok(four.steps.every((s) => s.text.includes("**(2 cups)**")));
assert.match(calculate(portionsTest, 1).list, /1 cup</);
assert.match(calculate(portionsTest, 1).steps[0].text, /0.5 cup\)/);
assert.match(calculate({ ingredients: "Milk | 1 | cup" }, 2).list, /2 cups/);
assert.match(
  calculate({ steps: "Salz (1 Prise)" }, 2).steps[0].text,
  /2 Prisen/,
);
assert.match(calculate({ steps: "Salz (2 g)" }, 2).steps[0].text, /4 g\)/);
assert.equal(parseIngredientLine("2 small boxes pasta").name, "pasta");
assert.match(
  calculate({ ingredients: "Rice | 1 | cup | up" }, 1.4).list,
  /2 cups/,
);
assert.ok(
  calculate({ ingredients: "Rice | 1 | cup", steps: "Rice (1 g)" }).issues
    .length,
);
