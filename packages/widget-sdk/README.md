# LOAF Widget SDK — v0 design draft

The alpha includes first-party widgets, an editable grid, and independent widget instances. External executable plugins are **not** loaded yet. A future plugin registry must validate manifests and isolate untrusted code from credentials, private rooms, and privileged DOM APIs.

A widget should declare an ID, display name, version, category, supported sizes, capabilities, and whether it supports multiple instances. Data providers should expose structured data through capability-scoped host calls; never receive raw session tokens. Third-party UI should run in a separate origin/sandbox with a narrow, validated postMessage contract.

`manifest.example.json` is a proposed contract rather than a live marketplace or public runtime API. The actual first-party registry in `apps/web/public/app.js` can be extended today by a trusted source contributor.
