/** Tiny DOM helpers shared by the UI layer. */

/** `document.querySelector` that fails loudly when the markup is missing. */
export function el<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/** Create an element with a class name and optional text (textContent, never innerHTML). */
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The <main> every signed-in screen renders into (index.html). */
export function screenRoot(): HTMLElement {
  return el('#screen');
}
