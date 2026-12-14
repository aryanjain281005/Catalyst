# Instagram messages

## What works today

1. Copy a conversation from Instagram and open **Leads, Paste a chat**. Choose Instagram.
2. Usernames, phone numbers and email addresses are swapped for markers before the AI sees the text.
3. The AI fills in the lead form. Code checks that every name, number and date is in the chat. Nothing is saved until the owner presses save.
4. An Instagram username is enough to save a lead. Follow-ups for them can use the Instagram channel: one button copies the message and opens their chat, and the owner presses send.

## The webhook, a stub

`/api/webhooks/instagram` is the address Meta would send new messages to. It is off by default and answers 404. With `INSTAGRAM_WEBHOOK=true`, `INSTAGRAM_VERIFY_TOKEN` and `INSTAGRAM_APP_SECRET` set, it:

- answers Meta's check when the address is added
- refuses anything without a valid signature (`X-Hub-Signature-256`, made with the app secret)
- reads the texts customers sent, and leaves out the shop's own replies, reactions and pictures
- **saves nothing**, and says so in its answer (`"saved": 0`)

It has been tested with made-up messages signed in the tests, never with a real Meta app.

## Next step

1. A Meta app with the Instagram messaging permission, and Meta's app review. Each shop needs a professional Instagram account.
2. A "Connect Instagram" button in Settings, and a table that links an Instagram account to a business. Messages carry only the account's id, so without this we can't tell whose they are.
3. Keep each message id, because Meta can send the same message twice.
4. Look up the sender's username, then pass the conversation through the same checks as a pasted chat. Show it as a suggestion the owner accepts, so nothing is saved by itself.
