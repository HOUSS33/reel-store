"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { adminFetch, adminUpload, AuthError, fmtInTz, toLocalInput, type Job, type JobStatus } from "@/lib/admin";
import { formatPrice, mediaUrl } from "@/lib/api";

const STATUS_STYLE: Record<JobStatus, string> = {
  QUEUED_INGEST: "bg-sky-50 text-sky-700 border-sky-200",
  PENDING_APPROVAL: "bg-amber-50 text-amber-800 border-amber-200",
  SCHEDULED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  PUBLISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  HOLD_RULE_BLOCKED: "bg-zinc-100 text-zinc-700 border-zinc-300",
  FAILED: "bg-red-50 text-red-700 border-red-200",
};

const LABEL: Record<JobStatus, string> = {
  QUEUED_INGEST: "Processing",
  PENDING_APPROVAL: "Needs approval",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
  HOLD_RULE_BLOCKED: "On hold",
  FAILED: "Failed",
};

export default function QueueTab({ tz, onAuthLost }: { tz: string; onAuthLost: () => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [form, setForm] = useState({ url: "", price: "", category: "", custom_notes: "" });
  const [mode, setMode] = useState<"url" | "file">("url");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [resched, setResched] = useState<{ id: number; value: string } | null>(null);
  const [filter, setFilter] = useState<JobStatus | "ALL">("ALL");

  const load = useCallback(async () => {
    try {
      setJobs(await adminFetch<Job[]>("/api/jobs"));
    } catch (e) {
      if (e instanceof AuthError) onAuthLost();
    }
  }, [onAuthLost]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "file") {
        if (!file) throw new Error("Choose a video file first");
        const fd = new FormData();
        fd.append("file", file);
        if (form.price) fd.append("price", form.price);
        if (form.category.trim()) fd.append("category", form.category.trim());
        fd.append("custom_notes", form.custom_notes);
        await adminUpload("/api/jobs/upload", fd);
        setFile(null);
        setFileKey((k) => k + 1);
      } else {
        await adminFetch("/api/jobs", {
          method: "POST",
          body: JSON.stringify({
            url: form.url.trim(),
            price: form.price ? Number(form.price) : null,
            category: form.category.trim() || null,
            custom_notes: form.custom_notes,
          }),
        });
      }
      setForm({ url: "", price: "", category: "", custom_notes: "" });
      setMsg({ kind: "ok", text: "Queued. Processing usually takes under a minute." });
      load();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof Error ? err.message : "Failed" });
    } finally {
      setBusy(false);
    }
  }

  async function act(id: number, action: string, body?: object, method = "POST") {
    setMsg(null);
    try {
      const path = action === "delete" ? `/api/jobs/${id}` : `/api/jobs/${id}/${action}`;
      const res = await adminFetch<Record<string, unknown>>(path, {
        method: action === "delete" ? "DELETE" : method,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (action === "dry-run") {
        const r = res as { preflight_ok: boolean; errors: { message: string }[]; simulated_video_id: string | null };
        setMsg(
          r.errors.length === 0
            ? { kind: "ok", text: `Dry-run OK for job #${id}: pre-flight passed, simulated id ${r.simulated_video_id}` }
            : { kind: "err", text: `Dry-run for job #${id} blocked: ${r.errors.map((x) => x.message).join("; ")}` },
        );
      }
      setResched(null);
      load();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof Error ? err.message : "Failed" });
    }
  }

  const counts = jobs.reduce<Record<string, number>>((a, j) => ({ ...a, [j.status]: (a[j.status] || 0) + 1 }), {});
  const shown = filter === "ALL" ? jobs : jobs.filter((j) => j.status === filter);

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="card grid gap-3 p-5 md:grid-cols-[2fr_110px_150px_1.5fr_auto] md:items-end">
        <div>
          <div className="mb-1.5 flex items-center gap-3">
            {(["url", "file"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`text-xs font-medium uppercase tracking-wide ${mode === m ? "text-ink" : "text-ink-faint hover:text-ink-muted"}`}
              >
                {m === "url" ? "Paste URL" : "Upload file"}
              </button>
            ))}
          </div>
          {mode === "url" ? (
            <input required className="input" placeholder="https://youtube.com/shorts/..." value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          ) : (
            <input
              key={fileKey}
              required
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv,.m4v"
              className="input py-2 file:mr-3 file:rounded-md file:border-0 file:bg-paper file:px-3 file:py-1 file:text-sm"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          )}
        </div>
        <div>
          <label className="label">Price</label>
          <input className="input" type="number" step="0.01" min="0" placeholder="auto" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        </div>
        <div>
          <label className="label">Category</label>
          <input className="input" placeholder="auto" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
        </div>
        <div>
          <label className="label">Notes for the copy</label>
          <input className="input" placeholder="optional" value={form.custom_notes} onChange={(e) => setForm({ ...form, custom_notes: e.target.value })} />
        </div>
        <button disabled={busy} className="btn-primary">{busy ? (mode === "file" ? "Uploading..." : "Adding...") : "Enqueue"}</button>
      </form>

      {msg && (
        <p className={`rounded-lg px-4 py-2.5 text-sm ${msg.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {(["ALL", "QUEUED_INGEST", "PENDING_APPROVAL", "SCHEDULED", "PUBLISHED", "HOLD_RULE_BLOCKED", "FAILED"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`rounded-full border px-3 py-1 text-xs ${filter === s ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-soft"}`}
          >
            {s === "ALL" ? "All" : LABEL[s]} <span className="opacity-60">{s === "ALL" ? jobs.length : counts[s] || 0}</span>
          </button>
        ))}
        <span className="ml-auto self-center text-xs text-ink-muted">Times shown in {tz}</span>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
              <th className="px-4 py-3 font-medium">Video</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Product</th>
              <th className="px-4 py-3 font-medium">Publish at</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-12 text-center text-ink-muted">No jobs yet. Paste a URL above.</td></tr>
            )}
            {shown.map((j) => (
              <Fragment key={j.id}>
                <tr className="border-b border-line align-top last:border-0">
                  <td className="px-4 py-3">
                    <div className="flex gap-3">
                      <div className="h-16 w-12 shrink-0 overflow-hidden rounded-md bg-paper">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {j.thumb_url && <img src={mediaUrl(j.thumb_url)} alt="" className="h-full w-full object-cover" />}
                      </div>
                      <div className="min-w-0">
                        <p className="line-clamp-2 max-w-[340px] font-medium">{j.yt_title || <span className="text-ink-muted">Processing...</span>}</p>
                        <a href={j.source_url} target="_blank" rel="noreferrer" className="block max-w-[340px] truncate text-xs text-ink-muted hover:underline">
                          #{j.id} {j.source_url}
                        </a>
                        <button onClick={() => setExpanded(expanded === j.id ? null : j.id)} className="mt-1 text-xs text-ink-muted hover:text-ink">
                          {expanded === j.id ? "Hide details" : "Details"}
                        </button>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[j.status]}`}>{LABEL[j.status]}</span>
                    {j.error_message && <p className="mt-1.5 max-w-[200px] text-xs text-red-600">{j.error_message}</p>}
                  </td>
                  <td className="px-4 py-3">
                    {j.product ? (
                      <div>
                        <p className="max-w-[180px] truncate">{j.product.name}</p>
                        <p className="text-xs text-ink-muted">{formatPrice(j.product.price)} / {j.product.category}{j.product.is_active ? "" : " / hidden"}</p>
                      </div>
                    ) : (
                      <span className="text-ink-muted">-</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {j.status === "PUBLISHED" ? (
                      <div>
                        <p>{fmtInTz(j.published_at, tz)}</p>
                        <p className="text-xs text-ink-muted">
                          {j.youtube_video_id?.startsWith("dryrun-") ? (
                            j.youtube_video_id
                          ) : (
                            <a className="hover:underline" target="_blank" rel="noreferrer" href={`https://youtube.com/shorts/${j.youtube_video_id}`}>
                              {j.youtube_video_id}
                            </a>
                          )}
                        </p>
                      </div>
                    ) : (
                      fmtInTz(j.scheduled_at, tz)
                    )}
                    {resched?.id === j.id && (
                      <div className="mt-2 flex flex-col gap-2">
                        <input type="datetime-local" className="input py-1.5" value={resched.value} onChange={(e) => setResched({ id: j.id, value: e.target.value })} />
                        <div className="flex gap-1.5">
                          <button className="btn-primary btn-sm" onClick={() => act(j.id, "reschedule", { scheduled_at: resched.value })}>Save</button>
                          <button className="btn-ghost btn-sm" onClick={() => act(j.id, "reschedule", {})}>Next slot</button>
                          <button className="btn-ghost btn-sm" onClick={() => setResched(null)}>Cancel</button>
                        </div>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {(j.status === "PENDING_APPROVAL" || j.status === "HOLD_RULE_BLOCKED") && j.has_final_video && (
                        <button className="btn-primary btn-sm" onClick={() => act(j.id, "approve")}>Approve</button>
                      )}
                      {(j.status === "PENDING_APPROVAL" || j.status === "SCHEDULED") && (
                        <button className="btn-ghost btn-sm" onClick={() => act(j.id, "hold")}>Hold</button>
                      )}
                      {j.status !== "PUBLISHED" && j.status !== "QUEUED_INGEST" && j.has_final_video && (
                        <button className="btn-ghost btn-sm" onClick={() => setResched({ id: j.id, value: toLocalInput(j.scheduled_at, tz) })}>Reschedule</button>
                      )}
                      {j.status !== "QUEUED_INGEST" && j.has_final_video && (
                        <button className="btn-ghost btn-sm" onClick={() => act(j.id, "dry-run")}>Force dry-run</button>
                      )}
                      {(j.status === "FAILED" || (j.status === "HOLD_RULE_BLOCKED" && !j.has_final_video)) && (
                        <button className="btn-ghost btn-sm" onClick={() => act(j.id, "retry")}>Retry</button>
                      )}
                      <button
                        className="btn-ghost btn-sm text-red-600"
                        onClick={() => {
                          if (!confirm(`Delete job #${j.id}? Its downloaded files are removed. The product stays in the store.`)) return;
                          act(j.id, "delete");
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
                {expanded === j.id && <JobDetails job={j} onSaved={load} />}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function JobDetails({ job, onSaved }: { job: Job; onSaved: () => void }) {
  const [title, setTitle] = useState(job.yt_title || "");
  const [desc, setDesc] = useState(job.yt_description || "");
  const [tags, setTags] = useState(job.yt_tags.join(", "));
  const [state, setState] = useState("");
  const editable = job.status !== "PUBLISHED" && job.status !== "QUEUED_INGEST";

  async function save() {
    setState("Saving...");
    try {
      await adminFetch(`/api/jobs/${job.id}`, {
        method: "PATCH",
        body: JSON.stringify({ yt_title: title, yt_description: desc, yt_tags: tags.split(",").map((t) => t.trim()).filter(Boolean) }),
      });
      setState("Saved");
      onSaved();
    } catch (e) {
      setState(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <tr className="border-b border-line bg-paper/60">
      <td colSpan={5} className="px-4 py-4">
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <div>
              <label className="label">YouTube title ({title.length}/100)</label>
              <input className="input" maxLength={100} value={title} disabled={!editable} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label className="label">Description</label>
              <textarea className="input min-h-[110px]" value={desc} disabled={!editable} onChange={(e) => setDesc(e.target.value)} />
            </div>
            <div>
              <label className="label">Tags (comma separated)</label>
              <input className="input" value={tags} disabled={!editable} onChange={(e) => setTags(e.target.value)} />
            </div>
            {editable && (
              <div className="flex items-center gap-3">
                <button className="btn-primary btn-sm" onClick={save}>Save metadata</button>
                <span className="text-xs text-ink-muted">{state}</span>
              </div>
            )}
          </div>
          <div className="flex gap-4">
            {job.final_video_url && (
              <div>
                <label className="label">YouTube version</label>
                <video src={mediaUrl(job.final_video_url)} controls muted playsInline className="aspect-[9/16] h-72 rounded-lg bg-black" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <label className="label">Log</label>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-white p-3 text-[11px] leading-relaxed text-ink-soft">{job.log}</pre>
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}
