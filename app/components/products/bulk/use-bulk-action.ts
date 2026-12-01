"use client";

import { useState } from "react";
import { toast } from "sonner";

import { toastActionError } from "@/app/lib/errors/action-error";

type ActionResult = { success: boolean; message: string };

/** Runs one bulk action: pending state, the result as a toast, stale tabs. */
export function useBulkAction(onSuccess: () => void) {
  const [pending, setPending] = useState(false);

  async function run(
    action: () => Promise<ActionResult>,
    fallback: string,
  ): Promise<boolean> {
    setPending(true);
    try {
      const result = await action();
      if (!result.success) {
        toast.error(result.message);
        return false;
      }
      toast.success(result.message);
      onSuccess();
      return true;
    } catch (error) {
      toastActionError(error, fallback);
      return false;
    } finally {
      setPending(false);
    }
  }

  return { pending, run };
}
