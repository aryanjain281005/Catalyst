import type { Business, ChatPlan, ChatSaved, TableName, Tables } from "./types";

export type Query<Row> = {
  eq?: Partial<Row>;
  in?: { [K in keyof Row]?: readonly Row[K][] };
  gte?: Partial<Row>;
  lte?: Partial<Row>;
  order?: { by: keyof Row & string; ascending?: boolean };
  limit?: number;
};

/** What a list needs to know about a lead beyond its own row. Leads with no score and no activity are missing. */
export type LeadStats = { lead_id: string; fit: number | null; engagement: number; opted_out: boolean; first_quote_request: string | null };

export type NewRow<T extends TableName> = Partial<Tables[T]>;
export type BusinessInput = Omit<Business, "id" | "created_at" | "public_slug">;

/**
 * The only door to stored data. Pages, API routes and the Copilot all use this
 * interface, so they behave the same on Supabase and in demo mode. Every call
 * is limited to one business.
 */
export interface Db {
  /** Scores and activity of every lead, already added up, for lists that don't need the details. */
  leadStats(now: Date): Promise<LeadStats[]>;
  list<T extends TableName>(table: T, query?: Query<Tables[T]>): Promise<Tables[T][]>;
  get<T extends TableName>(table: T, id: string): Promise<Tables[T] | null>;
  insert<T extends TableName>(table: T, rows: NewRow<T>[]): Promise<Tables[T][]>;
  update<T extends TableName>(table: T, id: string, patch: NewRow<T>): Promise<Tables[T]>;
  /**
   * Changes a row only if it still looks as expected, in one step. Returns null when
   * someone else changed it first, so two callers can never both do the same work.
   */
  claim<T extends TableName>(table: T, id: string, expected: Partial<Tables[T]>, patch: NewRow<T>): Promise<Tables[T] | null>;
  /** Rows that belong to it go too, such as a lead's timeline. */
  remove(table: TableName, id: string): Promise<void>;
  /** Saves one chat and everything it changes, all or nothing. Messages already there are skipped. */
  importChat(plan: ChatPlan): Promise<ChatSaved>;
  /** Takes one imported file back out, with leads it added that nobody has worked on since. Null when it's already gone. */
  removeChatImport(id: string): Promise<{ messages: number; leads: number } | null>;
}

/** The business profile itself, which exists before any scoped data does. */
export interface BusinessStore {
  find(): Promise<Business | null>;
  save(input: BusinessInput): Promise<Business>;
  /** Deletes the business and everything in it. */
  remove(): Promise<void>;
  db(businessId: string): Db;
}
