"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, messageOf } from "@/lib/client-api";
import { readLeads, type ImportField } from "@/lib/csv";
import { label } from "@/lib/format";

type Ready = { name: string; columns: ImportField[]; rows: Record<string, unknown>[] };
type Result = { added: number; duplicates: number; scored: boolean; problems: { row: number; message: string }[] };
const HEADINGS: Partial<Record<ImportField, string>> = { est_value: "Value", do_not_email: "No email" };

export function ImportLeads() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState<Ready | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const reset = () => { setReady(null); setResult(null); setError(""); };

  const choose = async (file: File | undefined) => {
    reset();
    if (!file) return;
    if (file.size > 2_000_000) return setError("This file is over 2 MB. Split it into smaller files.");
    const read = readLeads(await file.text());
    if ("error" in read) setError(read.error);
    else setReady({ name: file.name, ...read });
  };

  const send = () => start(async () => {
    try {
      const done = await api<Result>("/api/leads/import", "POST", { rows: ready!.rows });
      setResult(done);
      setReady(null);
      if (done.added) toast.success(`Added ${done.added} ${done.added === 1 ? "lead" : "leads"}`);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) reset(); }}>
      <DialogTrigger render={<Button variant="outline" />}><Upload /> Import CSV</DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import leads from a CSV file</DialogTitle>
          <DialogDescription>Needs a Name column, and Email or Phone. Source, Product, Value, Buyer type and Campaign are used when present.</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="grid gap-3 text-sm" role="status">
            <p className="text-lg font-semibold">{result.added} added, {result.duplicates} already in your list, {result.problems.length} skipped</p>
            {!result.scored && <p>Scoring is unavailable right now. Use &ldquo;Score now&rdquo; on the leads page later.</p>}
            {result.problems.length > 0 && (
              <ul className="max-h-48 overflow-y-auto rounded-md bg-muted p-3">
                {result.problems.map((p) => <li key={p.row}>Row {p.row}: {p.message}</li>)}
              </ul>
            )}
            <Button className="justify-self-end px-4" onClick={() => setOpen(false)}>Done</Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={(e) => void choose(e.target.files?.[0])}
              className="w-full rounded-lg border border-dashed border-input p-4 text-sm file:mr-4 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1.5 file:font-medium file:text-accent-foreground" />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {ready && (
              <>
                <div className="overflow-hidden rounded-md border">
                  <Table>
                    <TableHeader><TableRow>{ready.columns.map((c) => <TableHead key={c}>{HEADINGS[c] ?? label(c)}</TableHead>)}</TableRow></TableHeader>
                    <TableBody>
                      {ready.rows.slice(0, 4).map((row, i) => (
                        <TableRow key={i}>{ready.columns.map((c) => <TableCell key={c}>{c === "do_not_email" ? (row[c] ? "Yes" : "No") : (c === "source" || c === "buyer_type" || c === "language") && row[c] ? label(String(row[c])) : String(row[c] ?? "")}</TableCell>)}</TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex items-center justify-between gap-4 text-sm">
                  <p className="text-muted-foreground">{ready.rows.length > 4 ? `First 4 of ${ready.rows.length} rows` : `${ready.rows.length} ${ready.rows.length === 1 ? "row" : "rows"}`} from {ready.name}</p>
                  <Button disabled={pending} onClick={send}>{pending ? "Importing…" : `Import ${ready.rows.length} ${ready.rows.length === 1 ? "lead" : "leads"}`}</Button>
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
