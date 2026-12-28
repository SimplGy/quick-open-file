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

If you need the specificity of a descendant selector, write the full selector flat at the top level (for example, `body main { ... }`).

