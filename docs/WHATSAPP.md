# WhatsApp messages, live

## What works today

`/api/webhooks/whatsapp` is the address Meta's WhatsApp Cloud API sends a shop's messages to. It is off by default and answers 404. With `WHATSAPP_WEBHOOK=true`, `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET` set, it:

- answers Meta's check when the address is added (`hub.challenge`, only for the right verify token)
- refuses anything without a valid `X-Hub-Signature-256`, the HMAC-SHA256 of the exact body made with the app secret
- reads customers' messages (field `messages`) and the replies the owner sends from the WhatsApp Business app (field `smb_message_echoes`, available with coexistence). Pictures, voice notes and documents are kept as "image omitted" and so on, like an imported export. Delivery receipts, reactions, edits and deletions are left out
- finds the shop by the number the message was sent to (`metadata.phone_number_id`), which the owner enters in **Business profile, WhatsApp phone number ID**. Messages for a number no shop has are skipped and counted
- saves them through the same path as an imported chat: the customer is matched by phone number, or added as a lead that "Wrote to your WhatsApp number". Meta's message id is the key, so a message Meta delivers twice is saved once
- leaves new chats for the chat reader, which suggests facts from them as it does for imports, records the customer's answers as replies, stops follow-ups they have answered, and puts a "Reply to" card on Today. An enquiry still inside its first hour goes to the top of its group
- **sends nothing**. Owners keep replying from the WhatsApp Business app

Code: `web/lib/services/whatsapp-webhook.ts`, `web/app/api/webhooks/whatsapp/route.ts`. Tests: `web/tests/whatsapp.test.ts` (a valid signed delivery, a wrong signature, a changed body, a repeated delivery, an unknown number, parsing, matching a known customer).

**The keyless demo** has no number. **Play a sample WhatsApp message** on Today sends `web/lib/data/samples/whatsapp-webhook.json`, a webhook in Meta's shape with an invented customer, through the same reading and saving, then opens the new chat. The smoke test does the same.

It has been tested with recorded and made-up webhooks, never with a real Meta app or number.

## Connecting a real number (coexistence)

Coexistence lets a shop keep using the WhatsApp Business app on its phone while the same number is on the Cloud API. From Meta's guide, [Onboard WhatsApp Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users):

1. Whoever runs Catalyst must be a Meta **Solution Partner or Tech Provider**, or the shop goes through a WhatsApp solution provider that offers coexistence. A shop on its own can use a Meta developer app and a test number to try the webhook.
2. The shop needs WhatsApp Business app version 2.24.17 or later.
3. Onboarding runs through Embedded Signup with the business app option (`featureType: "whatsapp_business_app_onboarding"`, on by default in v5). Phone number registration is skipped.
4. In the Meta app's dashboard, set the callback URL to `https://<your host>/api/webhooks/whatsapp` with the verify token, and subscribe to `messages` and `smb_message_echoes` (Meta also lists `account_update`, `history` and `smb_app_state_sync` for coexistence).
5. Put the app secret in `WHATSAPP_APP_SECRET`, and the phone number ID in the shop's Business profile.

## Prices in India

Catalyst only receives, and messages customers start are free. These rates matter only if sending through the API is added later. Per delivered message, before 18% GST, as reported by several Indian providers in 2026 (Meta's own rate card is the authority, and the sources disagree on the date the current card took effect, 1 July or 1 October 2026):

| Kind | Rate |
| --- | --- |
| Service replies | First 1,000 a month free per number, then ₹0.115 |
| Utility | ₹0.115 |
| Authentication | ₹0.115 |
| Marketing | ₹0.8631 |

Sources: [Amomic](https://amomic.in/blog/whatsapp-business-api-pricing-india), [Messagify](https://www.messagify.in/blog/whatsapp-api-pricing-india), [Nicom Technology](https://www.nicomtechnology.com/whatsapp-business-api-pricing-india/), [CompareCrest](https://comparecrest.com/blog/whatsapp-business-api-pricing-india/).

## Still missing

- A real Meta app, a test number and a run against them. Nothing here has met Meta's servers.
- The six months of history Meta offers once, within 24 hours of onboarding (`history`). For now, old chats come in by importing the export.
- Contacts sync (`smb_app_state_sync`), so saved names would replace phone numbers.
- Customers who use a WhatsApp username instead of a phone number: echoes without a `to` number are skipped.
- Pictures and files themselves. Only that one was sent is kept.
- Sending from Catalyst. Out of scope: replies stay in the WhatsApp Business app, with the owner's click.
