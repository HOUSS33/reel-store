"use client";

import { useState } from "react";
import { adminFetch, type Rules } from "@/lib/admin";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function RulesTab({ initial, onSaved }: { initial: Rules; onSaved: (r: Rules) => void }) {
  const [r, setR] = useState<Rules>(initial);
  const [state, setState] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const toggleDay = (d: number) =>
    setR({ ...r, allowed_weekdays: r.allowed_weekdays.includes(d) ? r.allowed_weekdays.filter((x) => x !== d) : [...r.allowed_weekdays, d].sort() });

  const setWindow = (i: number, k: 0 | 1, v: number) =>
    setR({ ...r, posting_windows: r.posting_windows.map((w, j) => (j === i ? ((k === 0 ? [v, w[1]] : [w[0], v]) as [number, number]) : w)) });

  async function save() {
    setState(null);
    try {
      const saved = await adminFetch<Rules>("/api/rules", { method: "PUT", body: JSON.stringify(r) });
      setR(saved);
      onSaved(saved);
      setState({ kind: "ok", text: "Rules saved. New jobs use them right away; already scheduled jobs keep their slot (use Reschedule > Next slot to re-plan)." });
    } catch (e) {
      setState({ kind: "err", text: e instanceof Error ? e.message : "Failed" });
    }
  }

  return (
    <div className="card max-w-3xl space-y-7 p-6">
      <div>
        <h2 className="text-base font-semibold">Posting rules</h2>
        <p className="mt-1 text-sm text-ink-muted">The scheduler never uploads outside these rules. Weekdays use 0 = Monday.</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label">Timezone (IANA)</label>
          <input className="input" value={r.timezone} onChange={(e) => setR({ ...r, timezone: e.target.value })} />
        </div>
        <div>
          <label className="label">Default privacy</label>
          <select className="input" value={r.default_privacy} onChange={(e) => setR({ ...r, default_privacy: e.target.value as Rules["default_privacy"] })}>
            <option value="private">private (safe testing)</option>
            <option value="unlisted">unlisted</option>
            <option value="public">public</option>
          </select>
        </div>
      </div>

      <div>
        <label className="label">Allowed weekdays</label>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d, i) => (
            <button
              key={d}
              onClick={() => toggleDay(i)}
              className={`w-14 rounded-lg border py-2 text-sm ${r.allowed_weekdays.includes(i) ? "border-ink bg-ink text-white" : "border-line text-ink-soft"}`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="label">Posting windows (24h, start inclusive, end exclusive)</label>
        <div className="space-y-2">
          {r.posting_windows.map((w, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className="input w-24" type="number" min={0} max={23} value={w[0]} onChange={(e) => setWindow(i, 0, Number(e.target.value))} />
              <span className="text-sm text-ink-muted">to</span>
              <input className="input w-24" type="number" min={1} max={24} value={w[1]} onChange={(e) => setWindow(i, 1, Number(e.target.value))} />
              <button className="btn-ghost btn-sm" onClick={() => setR({ ...r, posting_windows: r.posting_windows.filter((_, j) => j !== i) })} disabled={r.posting_windows.length === 1}>
                Remove
              </button>
            </div>
          ))}
          <button className="btn-ghost btn-sm" onClick={() => setR({ ...r, posting_windows: [...r.posting_windows, [9, 11]] })}>Add window</button>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-3">
        <div>
          <label className="label">Max uploads / day (1-6)</label>
          <input className="input" type="number" min={1} max={6} value={r.max_uploads_per_day} onChange={(e) => setR({ ...r, max_uploads_per_day: Number(e.target.value) })} />
        </div>
        <div>
          <label className="label">Min gap (hours)</label>
          <input className="input" type="number" min={0} step={0.5} value={r.min_gap_hours} onChange={(e) => setR({ ...r, min_gap_hours: Number(e.target.value) })} />
        </div>
        <div>
          <label className="label">Category cooldown (hours)</label>
          <input className="input" type="number" min={0} value={r.category_cooldown_hours} onChange={(e) => setR({ ...r, category_cooldown_hours: Number(e.target.value) })} />
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-3">
        <input type="checkbox" className="h-4 w-4 accent-black" checked={r.require_approval} onChange={(e) => setR({ ...r, require_approval: e.target.checked })} />
        <span className="text-sm">Require manual approval before a video can be scheduled</span>
      </label>

      <p className="text-xs text-ink-muted">Each upload costs 1,600 of YouTube&apos;s 10,000 daily quota units, so the cap is hard-limited to 6.</p>

      <div className="flex items-center gap-4 border-t border-line pt-5">
        <button className="btn-primary" onClick={save}>Save rules</button>
        {state && <span className={`text-sm ${state.kind === "ok" ? "text-emerald-700" : "text-red-600"}`}>{state.text}</span>}
      </div>
    </div>
  );
}
