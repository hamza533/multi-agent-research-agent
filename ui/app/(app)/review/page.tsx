import { PageHeader } from "@/components/common";
import { RunsTable } from "@/components/runs-table";

export const metadata = { title: "Report review" };

export default function ReviewQueuePage() {
  return (
    <div>
      <PageHeader
        kicker="Checkpoint 2"
        title="Reports waiting for review"
        description="Drafts that passed the reviewer agent. Check the claim badges, then approve, request changes or reject."
      />
      <RunsTable
        status="awaiting_report_approval"
        emptyTitle="Nothing to review"
        emptyText="When a run's report is ready, it shows up here for a person with the reviewer role."
      />
    </div>
  );
}
