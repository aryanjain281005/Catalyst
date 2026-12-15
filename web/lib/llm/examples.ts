/** Requests with a recorded AI answer, offered as one-click examples when the demo has no AI key. */
export const CAMPAIGN_EXAMPLE = {
  segment: "Campus clubs and events", goal: "Win bulk poster orders from campus clubs before the January fests",
  budget: 5000, days: 14, platforms: ["instagram", "linkedin"],
} as const;

export const CONTENT_EXAMPLES = [
  { type: "social", topic: "Making a small hostel room feel like yours", platforms: ["instagram"] },
  { type: "social", topic: "Getting posters ready for a college fest without the last-minute rush", platforms: ["instagram", "linkedin"] },
  { type: "social", topic: "Giving a friend their favourite photo as a framed poster", platforms: ["instagram"], language: "hinglish" },
  { type: "email", topic: "Turning a favourite trip photo into a framed poster", platforms: [] },
  { type: "blog", topic: "How to choose the right poster size for your wall", platforms: [] },
  { type: "ad", topic: "Custom A3 posters for students", platforms: [] },
  { type: "ad", topic: "Framed posters for small cafes", platforms: [], language: "hindi" },
] as const;

/** The test form starts here, so the demo without a key can write it. */
export const TEST_EXAMPLE = { goal: "Get a reply" as string, step: 1, channel: "whatsapp" as "whatsapp" | "email" | "instagram" | "linkedin" };

export const COPILOT_EXAMPLES = [
  "Who should I contact first today?", "Write follow-ups for my two hottest quiet leads",
  "Which campaign made the most money?", "Plan a campaign for campus clubs before the January fests",
  "Where am I losing money?", "Which channel brings orders?", "What should I fix this week?",
] as const;
export const LEAD_EXAMPLES = ["Where do we stand with this lead?", "Write two follow-ups to move them forward"] as const;

/** An invented conversation. The number is not a real one. */
export const CHAT_EXAMPLE = `Nila Varma: Hi! Saw your page on insta
Nila Varma: do you print posters for college fests?
You: Yes we do! What size and how many?
Nila Varma: A3, around 40. It's for our dance club's fest
Nila Varma: need them by 10 January
You: Sure. Can I have your number?
Nila Varma: 00000 12345`;

/** Copied from Instagram, with the app's own words in between. Only a username, no phone number. */
export const INSTAGRAM_CHAT_EXAMPLE = `@nila.prints.demo
Active 5m ago
Replied to your story
Heyy love this wall!! how much for something like it
You sent
Thank you! That's our photo wall set, 12 prints. Is it for your room?
yess hostel room. want 2 sets, one for my roommate
Liked a message
You sent
Lovely. When do you need them?
before 5 January pls
Seen`;
/** Invented WhatsApp exports in public/samples: Android, iPhone, and one in Hinglish. The first matches a demo lead by phone number. */
export const SAMPLE_EXPORTS = ["WhatsApp Chat with +91 00000 15365.txt", "WhatsApp Chat - Zoya Contractor.txt", "WhatsApp Chat with Imran Cafe Chaukhat.txt"];
export const CHAT_EXAMPLES = { whatsapp: CHAT_EXAMPLE, instagram: INSTAGRAM_CHAT_EXAMPLE };

/** Shown when no key is set and nothing was recorded for a request. */
export const NOT_RECORDED = "Without an AI key, this demo plays back recorded examples, and there isn't one for this request. Add a free GEMINI_API_KEY or GROQ_API_KEY to web/.env.local to write it live.";
