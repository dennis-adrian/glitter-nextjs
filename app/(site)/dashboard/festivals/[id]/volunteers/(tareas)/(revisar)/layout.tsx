import type { ReactNode } from "react";

import { ReviewPane } from "@/app/components/volunteers/admin/tasks/review-frame";
import {
  NoCallState,
  ReviewStrip,
} from "@/app/components/volunteers/admin/tasks/task-layouts";
import { VolunteerTaskSummary } from "@/app/components/volunteers/admin/tasks/volunteer-task-frame";
import { volunteerFilterOptions } from "@/app/lib/volunteers/admin-list-filters";
import { loadVolunteerTaskPage } from "@/app/lib/volunteers/admin-task-page";
import { fetchPendingReviewPage } from "@/app/lib/volunteers/admin-task-queries";
import {
  DEFAULT_VOLUNTEER_REVIEW_SORT,
  VOLUNTEER_LIST_BATCH,
  remainingPlaces,
} from "@/app/lib/volunteers/admin-tasks";

/**
 * Revisar, below the tasks' header: the pending list, kept across the
 * applications opened from it, so picking one only loads that application
 * (`children`).
 * A layout gets no search params, so it sends the first batch of the plain
 * list (oldest first, nothing narrowed); the list loads any other order,
 * search or filter itself.
 */
export default async function VolunteerReviewLayout(props: {
  params: Promise<{ id: string }>;
  children: ReactNode;
}) {
  const { festivalId, call } = await loadVolunteerTaskPage(
    (await props.params).id,
  );
  const firstBatch = call.settings
    ? await fetchPendingReviewPage(
        festivalId,
        DEFAULT_VOLUNTEER_REVIEW_SORT,
        [],
        VOLUNTEER_LIST_BATCH,
      )
    : null;

  return (
    <>
      <VolunteerTaskSummary
        task="revisar"
        pending={call.statusTotals.pending}
        places={remainingPlaces(call.shifts).places}
        strip={<ReviewStrip call={call} />}
      />
      <ReviewPane
        festivalId={festivalId}
        noCall={<NoCallState festivalId={festivalId} />}
        firstBatch={firstBatch}
        total={call.statusTotals.pending}
        shiftTotal={call.shifts.filter((shift) => shift.isActive).length}
        options={volunteerFilterOptions(call)}
      >
        {props.children}
      </ReviewPane>
    </>
  );
}
