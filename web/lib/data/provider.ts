import type { Business, TableName, Tables } from "./types";

export type Query<Row> = {
  eq?: Partial<Row>;
  in?: { [K in keyof Row]?: readonly Row[K][] };
  gte?: Partial<Row>;
  lte?: Partial<Row>;
  order?: { by: keyof Row & string; ascending?: boolean };
  limit?: number;
};

export type NewRow<T extends TableName> = Partial<Tables[T]>;
export type BusinessInput = Omit<Business, "id" | "created_at" | "public_slug">;

/**
 * The only door to stored data. Pages, API routes and the Copilot all use this
 * interface, so they behave the same on Supabase and in demo mode. Every call
 * is limited to one business.
 */
export interface Db {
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
}

/** The business profile itself, which exists before any scoped data does. */
export interface BusinessStore {
  find(): Promise<Business | null>;
  save(input: BusinessInput): Promise<Business>;
  /** Deletes the business and everything in it. */
  remove(): Promise<void>;
  db(businessId: string): Db;
}
