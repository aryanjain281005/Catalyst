/** The request was understood but isn't allowed right now. The message is shown to the person as it is. */
export class Refused extends Error {}

/** The person asked too often. The message is shown as it is. */
export class TooMany extends Error {}
