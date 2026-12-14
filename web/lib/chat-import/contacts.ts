/** Contact details in free text. One place, so everything that hides them agrees. */
export const CONTACT = {
  email: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  /** name@bank, which has no dot after the @. */
  upi: /(?<![\w.@])[a-z0-9][\w.-]{1,255}@[a-z][a-z0-9]{1,63}(?![\w.@-])/gi,
  phone: /(?<![\w₹])\+?\(?\d(?:[\s().-]?\d){9,14}(?!\w)/g,
};

/** The copy of a message that we store and that AI may read. */
export const withoutContacts = (text: string) =>
  text.replace(CONTACT.email, "[email]").replace(CONTACT.upi, "[UPI ID]").replace(CONTACT.phone, "[phone number]");
