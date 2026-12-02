import Link from "next/link";

import { PageHeader } from "@/components/common";
import { RunsTable } from "@/components/runs-table";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Runs" };

export default function RunsPage() {
  return (
    <div>
      <PageHeader
        kicker="Live runs"
        title="Research runs"
        description="Every run, newest first. Runs waiting for you are marked; open one to see its agent graph and live events."
        actions={
          <Button asChild>
            <Link href="/new">New research</Link>
          </Button>
        }
      />
      <RunsTable
        emptyTitle="No runs yet"
        emptyText="Start one from New research; it appears here with live progress."
      />
    </div>
  );
}
