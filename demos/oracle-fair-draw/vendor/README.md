# noble.min.js

`@noble/curves` 1.9.8 and `@noble/hashes` 1.8.2, by Paul Miller, under the MIT licence in `LICENSE-noble.txt`. The Exiom server uses the same library.

It holds only the parts this demo needs: BLS12-381, Keccak-256 and SHA-256. To build it again, save this as `entry.js`:

```js
import { bls12_381 } from '@noble/curves/bls12-381'
import { keccak_256 } from '@noble/hashes/sha3'
import { sha256 } from '@noble/hashes/sha2'
globalThis.Noble = { bls12_381, keccak_256, sha256 }
```

```
npm i @noble/curves@1.9.8 @noble/hashes@1.8.2 esbuild
npx esbuild entry.js --bundle --minify --format=iife --legal-comments=inline --outfile=noble.min.js
```
