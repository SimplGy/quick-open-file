import { describe, expect, it } from 'vitest';
import { renderMarkdown, safeUrl } from './markdown';

describe('renderMarkdown()', () => {
  it('renders headings, emphasis, lists, code and quotes', () => {
    const html = renderMarkdown(
      '# Title\n\nA **bold** word and `code`.\n\n- one\n- two\n\n1. first\n\n> quoted\n\n```js\nconst x = 1;\n```\n',
    );
    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<li>one</li>');
    expect(html).toContain('<li>first</li>');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<pre><code class="language-js">');
  });

  it('renders an empty document as an empty string', () => {
    expect(renderMarkdown('')).toBe('');
  });

  it('renders plain text as a paragraph', () => {
    expect(renderMarkdown('just text')).toBe('<p>just text</p>\n');
  });

  it('shows raw HTML in the source as text instead of interpreting it', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\ntext <b onmouseover="x()">here</b>\n');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b ');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('keeps code examples verbatim, escaped', () => {
    const html = renderMarkdown('```html\n<div class="x">hi</div>\n```\n');
    expect(html).toContain('&lt;div class=&quot;x&quot;&gt;hi&lt;/div&gt;');
  });

  it('renders safe links and drops unsafe ones (keeping the label)', () => {
    const html = renderMarkdown(
      '[site](https://example.com/a?b=1) and [mail](mailto:me@example.com) and [bad](javascript:alert(1)) and [rel](/notes/todo.txt)',
    );
    expect(html).toContain('<a href="https://example.com/a?b=1">site</a>');
    expect(html).toContain('<a href="mailto:me@example.com">mail</a>');
    expect(html).toContain('<a href="/notes/todo.txt">rel</a>');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('bad');
  });

  it('renders safe images and drops unsafe ones (keeping the alt text)', () => {
    const html = renderMarkdown(
      '![alt text](https://example.com/i.png "Title") and ![x](data:text/html,<script>alert(1)</script>)',
    );
    expect(html).toContain('<img src="https://example.com/i.png" alt="alt text" title="Title">');
    expect(html).not.toContain('data:text/html');
    expect(html).not.toContain('<script');
    expect(html).toContain('x');
  });

  it('escapes quotes in labels and titles', () => {
    const html = renderMarkdown('[a"b](https://example.com "ti\\"tle")');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('&quot;');
  });
});

describe('safeUrl()', () => {
  it('allows http, https and mailto', () => {
    expect(safeUrl('http://example.com')).toBe('http://example.com');
    expect(safeUrl('https://example.com/x')).toBe('https://example.com/x');
    expect(safeUrl('HTTPS://EXAMPLE.COM')).toBe('HTTPS://EXAMPLE.COM');
    expect(safeUrl('mailto:me@example.com')).toBe('mailto:me@example.com');
  });

  it('allows relative URLs, fragments and queries', () => {
    expect(safeUrl('/notes/todo.txt')).toBe('/notes/todo.txt');
    expect(safeUrl('#section')).toBe('#section');
    expect(safeUrl('?q=1')).toBe('?q=1');
    expect(safeUrl('page.html')).toBe('page.html');
  });

  it('drops every other scheme', () => {
    expect(safeUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeUrl('JavaScript:alert(1)')).toBeUndefined();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(safeUrl('vbscript:msgbox(1)')).toBeUndefined();
    expect(safeUrl('file:///etc/passwd')).toBeUndefined();
  });

  it('drops empty and blank URLs', () => {
    expect(safeUrl('')).toBeUndefined();
    expect(safeUrl('   ')).toBeUndefined();
  });

  it('trims the URL it keeps', () => {
    expect(safeUrl('  https://example.com  ')).toBe('https://example.com');
  });
});
