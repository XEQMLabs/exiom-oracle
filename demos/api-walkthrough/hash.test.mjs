// Run: node --test
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import './hash.js'

const { utf8, sha256, keccak256, commitment, fingerprint } = globalThis.Hash

test('sha256 matches node:crypto across block boundaries', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 500]) {
    const s = 'a'.repeat(n)
    assert.equal(sha256(utf8(s)), createHash('sha256').update(s).digest('hex'), `length ${n}`)
  }
})

test('keccak256 matches published values', () => {
  assert.equal(keccak256(utf8('')), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470')
  assert.equal(keccak256(utf8('abc')), '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45')
  assert.equal(keccak256(utf8('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)')),
    '8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f')
})

test('the claim commitment matches the server', () => {
  // complianceCommitment(72, 0x5a…5a) in server/src/crypto/eip712.ts
  assert.equal(commitment(72, '0x' + '5a'.repeat(32)), '0x3c3fe1721865fb8548afbe460d1c150f7425f7c3e526d8c2e59baa703873d704')
})

test('a credential fingerprint matches the server', () => {
  // disclosureHash('00ff', 'kyc_status', 'verified') in server/src/services/credential.ts
  assert.equal(fingerprint('00ff', 'kyc_status', 'verified'), '78f6f2310e8b25ce389848ebc29391b295666b2383090199ea94e89527d9786a')
})
