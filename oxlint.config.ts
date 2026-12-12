import { defineConfig } from "oxlint";

export default defineConfig({
  // Vendored upstream source (read-only reference), linted by its own project.
  ignorePatterns: ["repos/**"],
  plugins: ["typescript", "node", "eslint", "unicorn", "oxc", "react", "jsx-a11y"],
  categories: {
    correctness: "error",
    suspicious: "error",
  },
  rules: {
    // Deprecated APIs are often no-ops rather than errors, so nothing else would catch them.
    // Type-aware, hence `typeAware` below.
    "typescript/no-deprecated": "error",
    // React 19 uses the automatic JSX runtime (`jsx: "react-jsx"`), so files never import React.
    "react/react-in-jsx-scope": "off",
    // Type assertions narrow JSON, DOM and Effect boundaries; TypeScript rejects impossible ones.
    "typescript/no-unsafe-type-assertion": "off",
    // Effect's tagged errors and discriminated unions use `_tag`.
    "eslint/no-underscore-dangle": ["error", { allow: ["_tag"] }],
    // Selected `pedantic` and `perf` rules that catch real bugs in this codebase.
    "typescript/switch-exhaustiveness-check": "error",
    "typescript/no-misused-promises": "error",
    "eslint/eqeqeq": "error",
    "eslint/no-promise-executor-return": "error",
    "unicorn/prefer-array-find": "error",
    "unicorn/prefer-set-has": "error",
    "react/jsx-no-constructed-context-values": "error",
  },
  overrides: [
    {
      // What the compiler reports itself (`typeCheck` below), so each is said once. They stay on
      // for JavaScript, which it doesn't read.
      files: ["**/*.{ts,tsx}"],
      rules: {
        "eslint/constructor-super": "off",
        "eslint/getter-return": "off",
        "eslint/no-class-assign": "off",
        "eslint/no-const-assign": "off",
        "eslint/no-dupe-keys": "off",
        "eslint/no-func-assign": "off",
        "eslint/no-import-assign": "off",
        "eslint/no-new-native-nonconstructor": "off",
        "eslint/no-obj-calls": "off",
        "eslint/no-setter-return": "off",
        "eslint/no-this-before-super": "off",
        "eslint/no-unsafe-negation": "off",
      },
    },
    {
      // A PWA file over ~200 lines of code is doing two things: split it (issue #3). Comments
      // don't count, so explaining a decision never pushes a file over.
      files: ["src/web/**/*.{ts,tsx}"],
      rules: {
        "eslint/max-lines": ["error", { max: 200, skipBlankLines: true, skipComments: true }],
        // A hook called conditionally works until the condition flips; nothing else catches it.
        "react/rules-of-hooks": "error",
      },
    },
    {
      // A board's columns take a dragged card. Dragging is the pointer's shortcut; the keyboard
      // and touch way is each card's "Move to" menu, so a column needs no handler of its own.
      files: ["src/web/components/notes/board-column.tsx"],
      rules: { "jsx-a11y/no-noninteractive-element-interactions": "off" },
    },
    {
      // A textarea's suggestions have no native element: a listbox the textarea drives with
      // aria-activedescendant, so the keys are its own and an option needs no handler for them.
      files: ["src/web/components/shell/caret-list.tsx"],
      rules: {
        "jsx-a11y/prefer-tag-over-role": "off",
        "jsx-a11y/click-events-have-key-events": "off",
      },
    },
    {
      // WAI-ARIA's window splitter is a focusable separator (an <hr>'s own role) carrying a value,
      // so keyboard and screen reader users can resize the list too; jsx-a11y treats every separator
      // as non-interactive.
      files: ["src/web/components/shell/splitter.tsx"],
      rules: {
        "jsx-a11y/no-noninteractive-element-interactions": "off",
        "jsx-a11y/no-noninteractive-tabindex": "off",
      },
    },
    {
      // shadcn's components, copied whole from its registry (see knip.ts).
      files: ["src/web/components/ui/**"],
      rules: {
        "eslint/max-lines": "off",
        "react/jsx-no-constructed-context-values": "off",
      },
    },
    {
      // Test files keep local helper closures beside the test or describe block that uses them.
      files: ["test/**/*.{ts,tsx}"],
      rules: { "unicorn/consistent-function-scoping": "off" },
    },
  ],
  options: {
    // The type check too, through tsrs: there is no `tsc` step.
    typeAware: true,
    typeCheck: true,
    maxWarnings: 0,
  },
  env: { builtin: true, es2024: true, browser: true, node: true },
});
