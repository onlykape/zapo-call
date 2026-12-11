# zapo-call

[![test](https://github.com/onlykape/zapo-call/actions/workflows/test.yml/badge.svg)](https://github.com/onlykape/zapo-call/actions/workflows/test.yml)

Place a WhatsApp voice call from a [zapo-js](https://github.com/vinikjkkj/zapo) client. Let it ring and hang up to leave a missed call.

zapo-js can receive and reject calls, but it has no API to start one. This package builds the call `<offer>` stanza itself and sends it through zapo's own Signal sessions.

The main use is alerts that must not be missed. A text message can sit unread, but a ringing phone gets noticed. It was written for a WhatsApp bot that runs on a laptop and calls its owner when the battery drops to 30%.

## Status

- Tested on 2026-12-11 against zapo-js `1.12.2`. The recipient's phone and both linked devices rang (3 of 3).
- Audio is not supported. The call is never answered with media, so this is only good for ringing someone, not for talking.
- This package uses zapo-js internals (`client.message.messageDispatch.deps`). A zapo-js update may change them, so pin the version you tested. When the internals are missing, `offerCall` fails with a clear error instead of sending a broken stanza.

## Install

```sh
npm install github:onlykape/zapo-call
```

`zapo-js` is a peer dependency. TypeScript declarations are included and typed against zapo-js `WaClient`.

## Usage

```js
import { missedCall, offerCall } from 'zapo-call'

// `client` is your connected zapo-js client.
await missedCall(client, '1234567890@lid')                       // rings 20 s, then hangs up
await missedCall(client, '1234567890@lid', { ringMs: 10_000 })

// Full control: ring until you decide to stop.
const call = await offerCall(client, '1234567890@lid')
// ...
await call.terminate()
```

`offerCall` returns `{ callId, creator, devices, terminate }`. Here `devices` is the number of recipient devices the offer was encrypted for.

### Phone number or LID?

Many contacts are now addressed by LID. For those contacts, Signal sessions exist only on the `@lid` address. Calling, or even messaging, their `@s.whatsapp.net` address then fails with `no Signal session` (or `direct fanout missing signal sessions` for messages).

If you only know the phone number, look up the contact's LID in your contact store first (zapo's contact store has `getByPhoneNumber`), and call the LID.

## How it works

1. Resolve the recipient's devices with zapo's fanout resolver. Our own companion devices are left out.
2. Make sure a Signal session exists for each device.
3. Encrypt `Message { call: { callKey } }` for each device. The call key is 32 random bytes and the message is padded like a normal message.
4. Send this stanza:
   ```
   <call to=...><offer call-id call-creator>
     <audio enc=opus rate=16000/> <audio enc=opus rate=8000/>
     <net medium=3/> <capability ver=1/> <encopt keygen=2/>
     <destination> <to jid=device><enc v=2 type=pkmsg|msg/></to> ... </destination>
     <device-identity/>   (only when a new session was created)
   </offer></call>
   ```
5. To hang up, send `<call><terminate call-id call-creator/></call>`.

The stanza layout follows what WhatsApp Web sends, the same structure community Baileys forks use for their `offerCall`.

## Responsible use

This package places one call per function call. Do not loop it at people who did not ask for it. Calling strangers in bulk is harassment, and WhatsApp bans accounts that do it. Use it for alerts to yourself or to people who opted in.

## Test

```sh
npm test
```

The tests use a stubbed zapo client and check the shape of the stanza. They do not open a network connection.

## License

MIT
