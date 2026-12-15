import type { BusinessInput } from "../provider";

/**
 * The demo business. Products, prices, city, audience and tone are placeholders
 * until the owner supplies the real ones. This file is the only place to edit.
 */
export const IMPOSTER: BusinessInput = {
  name: "IMPOSTER",
  website: null,
  city: "Chennai",
  products: [
    { name: "Custom A3 poster", price: 299, unit: "print" },
    { name: "Custom A2 poster", price: 499, unit: "print" },
    { name: "Photo wall set", price: 999, unit: "set of 12" },
    { name: "Framed poster", price: 1299, unit: "piece" },
    { name: "Bulk event posters", price: 4999, unit: "50 prints" },
  ],
  audience: "College students decorating hostel rooms, campus clubs running events, and small cafes that want wall art.",
  tone: "Playful, direct and a little cheeky. Short sentences. Never pushy.",
  voice_examples: "Your wall called. It's bored.\nSend us the pic. We'll make it poster-worthy.",
  language: "english",
  brand_colours: ["#e0146c", "#00a0dc", "#ffd400", "#3520a8", "#15103d", "#ffffff"],
  keep_chat_text: false,
  // Not a real UPI handle, so no payment app will send money to it.
  upi_id: "imposter.demo@example",
  // Deliberately on example.com: the sample shop has no real review page.
  review_url: "https://example.com/imposter/review",
  // Meta's ids are unique, and every sample account copies this profile, so none is set.
  whatsapp_number_id: null,
  is_demo: true,
};
