"use client";

import { useActionState } from "react";
import { refresh } from "./actions";

export function Controls() {
  const [report, action, pending] = useActionState(refresh, null);
  return (
    <form action={action}>
      <button name="intent" value="refresh" disabled={pending}>
        Refresh now
      </button>{" "}
      <button name="intent" value="preview" disabled={pending}>
        Preview changes
      </button>
      <div aria-live="polite">
        {pending && <p>Working…</p>}
        {!pending && report && (
          <>
            <h3>{report.heading}</h3>
            <ul>
              {report.lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </form>
  );
}
