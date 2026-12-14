import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession, type Context } from "@/lib/context";
import { Refused, TooMany } from "@/lib/errors";
import { limitAi } from "@/lib/limits";
import { AiUnavailable } from "@/lib/llm";
import { ScoringUnavailable } from "@/lib/ml/client";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** Wraps a route: signs the user in, and turns known problems into clear messages. A null result means not found, and a Response is passed on as it is. `ai` marks routes that call a language model. */
export function route<P = unknown>(handler: (context: Context, request: Request, params: P) => Promise<unknown>, { ai = false } = {}) {
  return async (request: Request, { params }: { params: Promise<P> }) => {
    try {
      const session = await getSession();
      if (!session) return fail(401, "Sign in to continue.");
      const business = await session.store.find();
      if (!business) return fail(409, "Set up your business profile first.");
      const db = session.store.db(business.id);
      if (ai) await limitAi(db);
      const result = await handler({ ...session, business, db }, request, await params);
      if (result instanceof Response) return result;
      return result === null ? fail(404, "That record no longer exists.") : NextResponse.json(result);
    } catch (error) {
      if (error instanceof z.ZodError) return fail(400, error.issues[0].message);
      if (error instanceof SyntaxError) return fail(400, "The request was not valid JSON.");
      if (error instanceof ScoringUnavailable || error instanceof AiUnavailable) return fail(503, error.message);
      if (error instanceof TooMany) return fail(429, error.message);
      if (error instanceof Refused) return fail(409, error.message);
      console.error(error);
      return fail(500, "Something went wrong on our side. Your data is unchanged.");
    }
  };
}
