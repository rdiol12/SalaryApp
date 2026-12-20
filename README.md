# PRD1 Extension Integration Package

Contents:
- `prd-store.js`: Single storage owner for `keyframe.prd` in `chrome.storage.local` with strict `PRD1` validation and 2 MiB limit.
- `options.html` & `options.js`: Settings UI with PRD1 import/replace, clear, status display, and storage warning.
- `background.js`: Aligned `prd:*` message router delegating validation to `prd-store.js`.
- `make_prd.py`: CLI utility to validate and pack PEM/DER certificates and private keys into `PRD1` (requires `cryptography`).

Notes:
- `playready-cdm.js` and `playready-service.js` were not included in the repository files provided in this session, so their direct storage references were not audited.
- This package handles container storage and structural validation only; it does not implement DRM license bypass or stream decryption.
