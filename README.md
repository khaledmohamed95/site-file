# site-file

ملف الموقع - تطبيق مواقع كاميرات المراقبة

`site-file-app.zip` is the built app (bundled JS, CSS, icons, pdf.js). The Pages workflow unpacks it and serves it at https://khaledmohamed95.github.io/site-file/ .

## One hand patch on the bundle

The app's TypeScript sources are not kept in this repo, so `app.js` inside the archive carries a hand patch:

- **Camera coverage fade** (`tools/patch-coverage.mjs`). The field-of-view sector used to be one flat wash at 14% over the whole wedge, which covered an uploaded PDF plan. It is now painted with a radial gradient that starts light at the camera and fades to almost nothing by 60% of the sector, so the plan stays readable. The wedge angle, its clipping to the room and the coverage percentage are unchanged, and the dashed outline still marks the exact footprint.

To rebuild it: unpack the archive, run

    node tools/patch-coverage.mjs app.js app.js.new

then rezip. The script is idempotent (it reports "already applied" on a patched bundle) and checks the result parses before writing.

Deploying is a push to `main` with the archive replaced; the workflow does the rest.
