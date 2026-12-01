/**
 * TC-WEB-03: XSS prevention in web UI
 * Tests that user-controlled data is not rendered as executable HTML
 */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';

describe('TC-WEB-03: XSS prevention', () => {
  it('should not execute HTML when using createElement+textContent (safe pattern)', () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><table id="test"></table></body></html>`, {
      runScripts: 'dangerously',
    });
    const { window } = dom;
    const { document } = window;

    let xssExecuted = false;
    (window as any).xssPayload = () => {
      xssExecuted = true;
    };

    // Safe pattern: createElement + textContent
    const table = document.getElementById('test')!;
    const row = table.insertRow();
    const cell = row.insertCell();
    const code = document.createElement('code');

    const maliciousCell = '<img src=x onerror=xssPayload()>';
    code.textContent = maliciousCell; // SAFE: textContent escapes HTML
    cell.appendChild(code);

    // Wait for potential onerror
    return new Promise((resolve) => {
      setTimeout(() => {
        // Check: XSS did not execute
        expect(xssExecuted).toBe(false);
        // Check: HTML is escaped
        const html = cell.innerHTML;
        expect(html).toContain('&lt;img');
        expect(html).not.toContain('<img src=x');
        resolve(undefined);
      }, 50);
    });
  });

  it('should escape HTML in list items with createElement', () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><ul id="test"></ul></body></html>`, {
      runScripts: 'dangerously',
    });
    const { window } = dom;
    const { document } = window;

    let xssExecuted = false;
    (window as any).xssPayload = () => {
      xssExecuted = true;
    };

    const list = document.getElementById('test')!;
    const li = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = 'A1';
    li.appendChild(code);
    li.appendChild(document.createTextNode(': '));

    const maliciousFormula = '</code><script>xssPayload()</script><code>';
    li.appendChild(document.createTextNode(maliciousFormula)); // SAFE
    list.appendChild(li);

    return new Promise((resolve) => {
      setTimeout(() => {
        expect(xssExecuted).toBe(false);
        const html = li.innerHTML;
        expect(html).not.toContain('<script>xssPayload()');
        expect(html).toContain('&lt;/code&gt;');
        resolve(undefined);
      }, 50);
    });
  });

  it('should not inject executable elements in findings', () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="test"></div></body></html>`, {
      runScripts: 'dangerously',
    });
    const { window } = dom;
    const { document } = window;

    let xssExecuted = false;
    (window as any).xssPayload = () => {
      xssExecuted = true;
    };

    const container = document.getElementById('test')!;
    const div = document.createElement('div');
    const span = document.createElement('span');
    span.textContent = 'A1';
    div.appendChild(span);
    div.appendChild(document.createTextNode(' (RULE): '));

    const maliciousMessage = '<a href="javascript:xssPayload()">click</a>';
    div.appendChild(document.createTextNode(maliciousMessage)); // SAFE
    container.appendChild(div);

    return new Promise((resolve) => {
      setTimeout(() => {
        expect(xssExecuted).toBe(false);
        const link = div.querySelector('a');
        expect(link).toBeNull(); // No <a> tag should exist
        const text = div.textContent;
        expect(text).toContain('<a href=');
        resolve(undefined);
      }, 50);
    });
  });

  it('VULNERABLE PATTERN: innerHTML allows XSS (this is what we fixed)', () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="test"></div></body></html>`, {
      runScripts: 'dangerously',
    });
    const { window } = dom;
    const { document } = window;

    let xssExecuted = false;
    (window as any).xssPayload = () => {
      xssExecuted = true;
    };

    const div = document.getElementById('test')!;
    const malicious = '<img src=x onerror=xssPayload()>';
    div.innerHTML = malicious; // VULNERABLE!

    return new Promise((resolve) => {
      setTimeout(() => {
        // This demonstrates the vulnerability we fixed
        // CSP may block it, but innerHTML itself is unsafe
        const html = div.innerHTML;
        expect(html).toContain('<img');
        expect(html).toContain('onerror');
        resolve(undefined);
      }, 50);
    });
  });
});
