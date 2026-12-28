# Rules

## SCSS: never nest

**Applies to:** SCSS files (`*.scss`) only.

NEVER nest selectors in SCSS. Every selector gets its own flat, top-level rule block — no selector block may appear inside another selector block, and do not use the `&` parent-reference syntax (it requires nesting).

Do **not** do this:

```scss
body {
  margin: 0;

  main {
    display: grid;
  }
}
```

Do this instead:

```scss
body {
  margin: 0;
}

main {
  display: grid;
}
```

If you need the specificity of a descendant selector, write the full selector flat at the top level (for example, `.sidebar .nav-item { ... }`).

## CSS: use the minimum selector needed

**Applies to:** stylesheets (`*.scss`, `*.css`) only.

NEVER add redundant scoping. Use the shortest selector that unambiguously targets the element you intend to style. Do not prepend obvious ancestors like `body`, `html`, or wrapper elements, and do not add qualifiers that aren't needed.

Do **not** do this:

```scss
body main {
  display: grid;
}

body h1 {
  color: $accent;
}
```

Do this instead:

```scss
main {
  display: grid;
}

h1 {
  color: $accent;
}
```

## Mode switches: act mode is permission, not instruction

**Applies to:** every task, all files.

Switching from Plan mode to Act mode is NOT a go-ahead. Do NOT treat "the user approved switching to act mode" as approval to start executing a plan or to continue the previous conversation's plan. Act mode only means edits and commands are *allowed* — it does not mean any should begin.

After a Plan -> Act switch, stop and wait. Do not run commands, edit files, commit, push, or otherwise start doing anything until the user sends an explicit instruction telling you what to do (for example: "go ahead", "do it", "make that change"). If it is unclear what they want next, ask a short question instead of acting.

