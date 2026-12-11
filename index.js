import { randomBytes } from 'node:crypto'
import { proto, writeRandomPadMax16 } from 'zapo-js'

// zapo-js can receive and reject calls but has no API to place one. This builds the voice-call <offer> stanza the
// way WhatsApp Web does: a random 32-byte call key is Signal-encrypted for every device of the recipient and sent
// inside <destination>. The call rings until it is terminated, which shows up as a missed call.
//
// It relies on zapo-js internals (client.message.messageDispatch.deps), so pin the zapo-js version you tested.

const userOf = (jid) => String(jid).split('@')[0].split(':')[0]
const hexId = (bytes) => randomBytes(bytes).toString('hex').toUpperCase()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function internals(client) {
  const dispatch = client?.message?.messageDispatch
  const deps = dispatch?.deps
  if (!deps?.signalProtocol || !deps.fanoutResolver || !deps.sessionResolver || !client?.lowlevel?.query) {
    throw new Error('zapo-call: zapo-js internals not found (unsupported zapo-js version?)')
  }
  return { dispatch, deps }
}

/**
 * Start ringing `toJid`. Returns a handle with `callId`, `creator`, `devices` and `terminate()`.
 * Contacts that moved to LID addressing only have Signal sessions on their LID, so pass the @lid JID for them.
 */
export async function offerCall(client, toJid) {
  const { dispatch, deps } = internals(client)
  const creds = deps.getCurrentCredentials()
  const creator = deps.fanoutResolver.resolveSelfDeviceJidForRecipient(toJid, creds.meJid, creds.meLid)
  // The direct fanout also lists our own companion devices; a call goes to the recipient's devices only.
  const devices = (await deps.fanoutResolver.resolveDirectFanoutDeviceJids(toJid, creator))
    .filter((jid) => userOf(jid) === userOf(toJid))
  const sessions = await deps.sessionResolver.ensureSessionsBatch(devices, new Map())
  if (!sessions.length) throw new Error(`zapo-call: no Signal session for any of ${devices.length} device(s) of ${toJid}`)

  const plaintext = await writeRandomPadMax16(proto.Message.encode({ call: { callKey: randomBytes(32) } }).finish())
  const encrypted = await deps.signalProtocol.encryptMessagesBatch(
    sessions.map((s) => ({ address: s.address, plaintext })),
    sessions.map((s) => ({ address: s.address, session: s.session })),
  )
  const destination = sessions.map((s, i) => ({
    tag: 'to',
    attrs: { jid: s.jid },
    content: [{ tag: 'enc', attrs: { v: '2', type: encrypted[i].type }, content: encrypted[i].ciphertext }],
  }))
  // A fresh session (pkmsg) needs our signed device identity, same as a regular message.
  const needsIdentity = encrypted.some((e) => e.type === 'pkmsg')

  const callId = hexId(16)
  await client.lowlevel.query({
    tag: 'call',
    attrs: { id: hexId(8), to: toJid },
    content: [{
      tag: 'offer',
      attrs: { 'call-id': callId, 'call-creator': creator },
      content: [
        { tag: 'audio', attrs: { enc: 'opus', rate: '16000' } },
        { tag: 'audio', attrs: { enc: 'opus', rate: '8000' } },
        { tag: 'net', attrs: { medium: '3' } },
        { tag: 'capability', attrs: { ver: '1' }, content: new Uint8Array([1, 4, 255, 131, 207, 4]) },
        { tag: 'encopt', attrs: { keygen: '2' } },
        { tag: 'destination', attrs: {}, content: destination },
        ...(needsIdentity ? [{ tag: 'device-identity', attrs: {}, content: dispatch.getEncodedSignedDeviceIdentity() }] : []),
      ],
    }],
  })

  const terminate = () => client.lowlevel.query({
    tag: 'call',
    attrs: { id: hexId(8), to: toJid },
    content: [{ tag: 'terminate', attrs: { 'call-id': callId, 'call-creator': creator } }],
  })
  return { callId, creator, devices: sessions.length, terminate }
}

/** Ring `toJid` for `ringMs` (default 20 s), then hang up so it lands as a missed call. */
export async function missedCall(client, toJid, { ringMs = 20000 } = {}) {
  const call = await offerCall(client, toJid)
  await sleep(ringMs)
  await call.terminate()
  return { callId: call.callId, devices: call.devices }
}
