import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    files: ["client.js", "locale.js"],
    languageOptions: {
      sourceType: "script",
      globals: { ...globals.browser, find: "off" },
    },
    rules: {
      // Django templates and generated onclick handlers call global functions.
      "no-unused-vars": ["error", { vars: "local" }],
    },
  },
  {
    files: ["client.js"],
    languageOptions: { globals: { translate: "readonly", german: "writable" } },
  },
  {
    files: ["check.js", "ui.test.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.node, calculate: "readonly" },
    },
  },
];
