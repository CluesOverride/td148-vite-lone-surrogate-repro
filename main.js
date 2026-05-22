// Repro for Vite 8.0.14 dep-optimizer lone-surrogate corruption.
// See: docs/upstream-issues/2026-05-22-vite-8.0.14-lone-surrogate-dep-optimizer.md
import katexPlugin from '@vscode/markdown-it-katex';
import markdownit from 'markdown-it';
import katex from 'katex';

const out = document.getElementById('out');

// === Runtime self-check ===
// KaTeX's tokenRegex contains the lone-surrogate-pair range fallback:
//   "|[\uD800-\uDBFF][\uDC00-\uDFFF]"
// If Vite's dep-optimizer corrupts the lone-surrogate escapes (as it does in 8.0.14),
// this regex will no longer match a surrogate-pair emoji at the start of a string,
// and KaTeX's lexer breaks on multi-character control words.

// Construct a small probe regex equivalent to the corrupted fragment.
// Built from a SOURCE constant so the dep-optimizer that ate KaTeX's literal can
// also corrupt this one — and we can compare expected-vs-live code units.
const probeSrc = "[\uD800-\uDBFF][\uDC00-\uDFFF]";
const expectedCodeUnits = [0x5B, 0xD800, 0x2D, 0xDBFF, 0x5D, 0x5B, 0xDC00, 0x2D, 0xDFFF, 0x5D];
const liveCodeUnits = [...probeSrc].map(c => c.charCodeAt(0));
const sourceMatch = JSON.stringify(liveCodeUnits) === JSON.stringify(expectedCodeUnits);

// Render a KaTeX expression via the dep-optimized markdown-it-katex plugin path.
const md = markdownit();
md.use(katexPlugin.default || katexPlugin);
let renderedSqrt;
try { renderedSqrt = md.render(String.raw`Inline: $\sqrt{x}$`); } catch (e) { renderedSqrt = '<span style="color:red">' + e.message + '</span>'; }

// Detect broken-KaTeX symptom: when the dep-optimizer corruption hits, KaTeX's
// tokenizer only consumes the backslash + first char of `\sqrt`, leaving `qrt` as
// math letters. Healthy output contains `mord` class + the sqrt SVG/HTML.
const hasSqrtSvg = renderedSqrt.includes('katex-mathml') && renderedSqrt.match(/sqrt|square root|surd/i);

out.innerHTML = `
  <h2>Vite ${import.meta.env ? '' : '???'}dev-mode dep-optimizer lone-surrogate repro</h2>
  <p>Runtime self-check (look at the booleans):</p>
  <table border=1 cellpadding=4>
    <tr><th>Check</th><th>Expected</th><th>Live</th><th>OK?</th></tr>
    <tr>
      <td><code>probeSrc</code> code units</td>
      <td><code>${expectedCodeUnits.map(c => '0x' + c.toString(16).toUpperCase()).join(', ')}</code></td>
      <td><code>${liveCodeUnits.map(c => '0x' + c.toString(16).toUpperCase()).join(', ')}</code></td>
      <td>${sourceMatch ? 'YES' : 'NO — CORRUPTED'}</td>
    </tr>
    <tr>
      <td>KaTeX renders <code>\\sqrt{x}</code></td>
      <td>HTML containing katex-mathml + sqrt glyph</td>
      <td><code>${(renderedSqrt || '').slice(0,140).replace(/</g,'&lt;')}...</code></td>
      <td>${hasSqrtSvg ? 'YES' : 'NO'}</td>
    </tr>
  </table>
  <hr/>
  <p>Rendered output (visually inspect for broken \\sqrt):</p>
  <div style="font-size:18px">${renderedSqrt}</div>
`;

console.log('=== Vite 8.0.14 lone-surrogate dep-optimizer probe ===');
console.log('probeSrc code units (expected):', expectedCodeUnits);
console.log('probeSrc code units (live):    ', liveCodeUnits);
console.log('source preserved?', sourceMatch);
console.log('KaTeX renderToString sqrt produces katex-mathml + glyph?', !!hasSqrtSvg);
console.log('rendered:', renderedSqrt);

// Also import the global katex to compare ESM path (which is NOT corrupted)
try {
  const directSqrt = katex.renderToString('\\sqrt{x}', { output: 'html', throwOnError: false });
  console.log('direct katex.renderToString \\sqrt{x} (CJS via dep-optimizer):', directSqrt.slice(0, 120));
} catch (e) {
  console.log('direct katex error:', e.message);
}
