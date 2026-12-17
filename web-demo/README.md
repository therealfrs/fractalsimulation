# Fractal Aggregate & Light Scattering Web Demo

A zero-dependency, static ES-module web application bringing **FracMAP** 3D soot aggregate generation, live **2D TEM micrograph** projection analysis, **3D structure factor $S(q)$**, and precomputed **MSTM v2.2** electromagnetic scattering comparisons to any browser or personal website.

Styled in the warm-paper (`#ebe8e1` / `#ffffff`) and deep-maroon (`#800000`) publication aesthetic of [`therealfrs.github.io`](https://therealfrs.github.io/).

## Local Preview

Because ES modules and `fetch()` require HTTP rather than `file://`, serve the `web-demo/` directory over a local static server:

```bash
python3 -m http.server 8080 --directory web-demo
```

Then open:

- **Full Interactive Lab**: http://localhost:8080/
- **Compact Embed Widget**: http://localhost:8080/?embed=1

## Static Hosting & `therealfrs.github.io` Integration

The entire `web-demo/` directory is self-contained static HTML, CSS, JavaScript, and JSON data with zero npm dependencies or bundler step:

- **Inside `therealfrs.github.io`**: Copy `web-demo/` into `demos/fractal/` in your site repository. Visitors can open `/demos/fractal/` directly as a native-looking interactive page, or you can embed it inside any Markdown blog post with an `<iframe>` using `?embed=1`.
- **GitHub Pages / Netlify / Cloudflare Pages**: Publish `web-demo/` directly as the site root or a subpath. All asset paths in `index.html` and `src/app.js` are relative (`./`), so subpath hosting works without configuration.

## Embedding in a Blog Post (`?embed=1`)

Append `?embed=1` to hide the header, side parameter panel, analysis tabs, and footer so the interactive 3D viewport fills `100vw × 100vh` cleanly inside an `<iframe>` on a white-paper `.page`:

```html
<iframe
  src="/demos/fractal/?embed=1&amp;preset=thesis-300"
  width="100%"
  height="520"
  style="border:1px solid #b8b2a8;background:#ffffff;"
  loading="lazy"
  title="Interactive 3D Fractal Aggregate Simulation"
></iframe>
```

You can also use the **Embed** button in the top-right header of the full lab to generate and copy a snippet for any preset or custom morphology. Optional query parameters:

- `?embed=1&preset=<id>` — launch directly on a specific thesis preset from `data/presets.json` (`thesis-100`, `thesis-300`, `thesis-500`, `mstm-cube27`).
- `?embed=1&df=1.82&kf=1.30&n=150&seed=42` — generate a deterministic aggregate on load.

## Tests

Run the physics unit tests directly with Node.js (v18+):

```bash
node --test web-demo/tests/physics.test.mjs
```

Or via Bazel:

```bash
bazel test //web-demo:physics_test
```
