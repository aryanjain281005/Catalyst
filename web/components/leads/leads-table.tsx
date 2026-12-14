"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ago, label, money } from "@/lib/format";
import type { ScoredLead } from "@/lib/services/leads";
import { BandTag, ScoreBars } from "./score";

const PAGE = 20;

export function LeadsTable({ leads }: { leads: ScoredLead[] }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(leads.length / PAGE);
  const rows = leads.slice(page * PAGE, (page + 1) * PAGE);
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Lead</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Scores</TableHead>
            <TableHead>Stage</TableHead>
            <TableHead>Source</TableHead>
            <TableHead className="text-right">Value</TableHead>
            <TableHead className="pr-4">Last contacted</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((l) => (
            <TableRow key={l.id} className="relative">
              <TableCell className="py-3 pl-4">
                <Link href={`/leads/${l.id}`} className="font-medium outline-none after:absolute after:inset-0 hover:underline focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{l.name}</Link>
                <p className="text-muted-foreground">{l.interest || "No product noted"}</p>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2.5">
                  <span className="w-8 text-right text-xl font-semibold tabular-nums">{l.priority ?? "–"}</span>
                  <BandTag band={l.band} />
                </div>
              </TableCell>
              <TableCell><ScoreBars fit={l.fit} engagement={l.engagement} /></TableCell>
              <TableCell>{label(l.status)}</TableCell>
              <TableCell>{label(l.source)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(l.est_value)}</TableCell>
              <TableCell className="pr-4 text-muted-foreground">{l.last_contacted_at ? ago(l.last_contacted_at) : "Never"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {pages > 1 && (
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
          <p className="text-muted-foreground">{page * PAGE + 1} to {Math.min(leads.length, (page + 1) * PAGE)} of {leads.length}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
