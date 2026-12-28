const assert = require("node:assert/strict");
const lines = (text) => (text || "").split("\n").filter((x) => x.trim()),
  esc = String;
const src = require("node:fs").readFileSync("client.js", "utf8");
require("node:vm").runInNewContext(
  src.slice(
    src.indexOf("function parseIngredients"),
    src.indexOf("function read("),
  ) + "; expose(calculate)",
  {
    lines,
    esc,
    translate: (value) => value,
    expose: (fn) => (global.calculate = fn),
  },
);
assert.match(
  calculate({ steps: "Mix flour (250 g)\nAdd flour (50 g)" }).list,
  /300 g/,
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
);
assert.equal(
  calculate({ steps: "[A] Mix eggs (1)\n[B] Mix eggs (1)" }, 3, {
    A: 1.5,
    B: 1.5,
  }).issues.length,
  2,
);
console.log("Scaling passed");

assert.match(
  calculate(
    { ingredients: JSON.stringify([{ name: "Lemon", n: "1", policy: "up" }]) },
    1.5,
  ).list,
  /2/,
);
assert.match(
  calculate({ ingredients: "Rice | 20 | g | exact | Base" }, 2).list,
  /40 g/,
);
