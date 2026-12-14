/** The request was understood but isn't allowed right now. The message is shown to the person as it is. */
export class Refused extends Error {}

/** This lead is already in the list. The page offers to open that one, or to add the new one anyway. */
export class Duplicate extends Refused {
  lead: { id: string; name: string };
  constructor({ id, name }: { id: string; name: string }) {
    super(`${name} is already in your leads with this email or phone number.`);
    this.lead = { id, name };
  }
}

/** The person asked too often. The message is shown as it is. */
export class TooMany extends Error {}
