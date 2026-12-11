// Stanza shape check with a stubbed zapo client (no network). Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { missedCall, offerCall } from '../index.js'

function stubClient() {
  const sent = []
  const client = {
    lowlevel: { query: async (node) => { sent.push(node); return { tag: 'ack' } } },
    message: {
      messageDispatch: {
        getEncodedSignedDeviceIdentity: () => new Uint8Array([9]),
        deps: {
          getCurrentCredentials: () => ({ meJid: '100:5@s.whatsapp.net', meLid: '111:5@lid' }),
          fanoutResolver: {
            resolveSelfDeviceJidForRecipient: (to, pn, lid) => (to.endsWith('@lid') ? lid : pn),
            resolveDirectFanoutDeviceJids: async () => ['777@lid', '777:33@lid', '111:7@lid'],
          },
          sessionResolver: { ensureSessionsBatch: async (jids) => jids.map((jid) => ({ jid, address: { jid }, session: {} })) },
          signalProtocol: {
            encryptMessagesBatch: async (reqs) => reqs.map((_, i) => ({ type: i ? 'msg' : 'pkmsg', ciphertext: new Uint8Array([i]) })),
          },
        },
      },
    },
  }
  return { client, sent }
}

test('offer goes to the recipient devices only, with LID creator and device identity', async () => {
  const { client, sent } = stubClient()
  const call = await offerCall(client, '777@lid')
  const offer = sent[0].content[0]
  assert.equal(sent[0].attrs.to, '777@lid')
  assert.equal(offer.attrs['call-creator'], '111:5@lid')
  const destination = offer.content.find((c) => c.tag === 'destination').content
  assert.deepEqual(destination.map((d) => d.attrs.jid), ['777@lid', '777:33@lid'])
  assert.ok(offer.content.some((c) => c.tag === 'device-identity'))
  assert.equal(call.devices, 2)
})

test('missedCall terminates the same call after ringing', async () => {
  const { client, sent } = stubClient()
  const res = await missedCall(client, '777@lid', { ringMs: 5 })
  assert.equal(sent[1].content[0].tag, 'terminate')
  assert.equal(sent[1].content[0].attrs['call-id'], res.callId)
})

test('fails clearly when zapo internals are missing', async () => {
  await assert.rejects(offerCall({}, '777@lid'), /internals not found/)
})
