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
    <div>
      <ul className="grid gap-2 md:hidden">
        {rows.map((l) => (
          <li key={l.id} className="sheet relative p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/leads/${l.id}`} className="block truncate font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring">{l.name}</Link>
                <p className="truncate text-sm text-muted-foreground">{l.interest || "No product noted"}, {money(l.est_value)}</p>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm"><BandTag band={l.band} />{label(l.status)}</p>
              </div>
              <span className="figure text-5xl text-overprint">{l.priority ?? "–"}</span>
            </div>
            <div className="mt-3"><ScoreBars fit={l.fit} engagement={l.engagement} /></div>
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-0">Lead</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Scores</TableHead>
            <TableHead>Stage</TableHead>
            <TableHead className="max-xl:hidden">Source</TableHead>
            <TableHead className="text-right">Value</TableHead>
            <TableHead className="pr-0 max-lg:hidden">Last contacted</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((l) => (
            <TableRow key={l.id} className="relative">
              <TableCell className="py-4 pl-0">
                <Link href={`/leads/${l.id}`} className="text-base font-semibold outline-none after:absolute after:inset-0 hover:underline focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset">{l.name}</Link>
                <p className="text-muted-foreground">{l.interest || "No product noted"}</p>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2.5">
                  <span className="figure w-11 text-4xl text-overprint">{l.priority ?? "–"}</span>
                  <BandTag band={l.band} />
                </div>
              </TableCell>
              <TableCell><ScoreBars fit={l.fit} engagement={l.engagement} /></TableCell>
              <TableCell>{label(l.status)}</TableCell>
              <TableCell className="max-xl:hidden">{label(l.source)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(l.est_value)}</TableCell>
              <TableCell className="pr-0 text-muted-foreground max-lg:hidden">{l.last_contacted_at ? ago(l.last_contacted_at) : "Never"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between py-5 text-sm">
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
