# The editor bundle

`src/engine/vendor/prosemirror.js` is [ProseMirror](https://prosemirror.net) (MIT), bundled so the app itself needs no
build step. Don't edit the bundle. To update it, change the versions here, then:

```
cd tools/prosemirror
npm install
npm run build
```
