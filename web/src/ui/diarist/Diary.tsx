// Diary: a vertical timeline by day (filters All / Notes / Voice / Photos),
// and a book-like page for each memory with Previous / Next and read-aloud.
import { useMemo, useState } from "react";
import type { DiaryEntry } from "@shared/contracts/types";
import type { MediaRecord } from "../../services/media";
import { formatDateTime } from "../../services/time";
import { Icon } from "../icons";
import { AudioPill, Empty, SpeakButton, useObjectUrl } from "./parts";
import { dayKey, dayLabel, useDiarist, whenOf } from "./store";

type Filter = "all" | "notes" | "voice" | "photos";

function kindOf(e: DiaryEntry, m?: MediaRecord): Filter {
  if (m?.photo) return "photos";
  if (m?.audio || e.inputMode === "voice") return "voice";
  return "notes";
}

export function sortByWhen(entries: DiaryEntry[]): DiaryEntry[] {
  return [...entries].sort(
    (a, b) =>
      whenOf(b).localeCompare(whenOf(a)) ||
      b.recordedAt.localeCompare(a.recordedAt),
  );
}

function Thumb({ m }: { m?: MediaRecord }) {
  const url = useObjectUrl(m?.photo);
  if (url) return <img className="thumb" src={url} alt="" />;
  return (
    <span className="thumb">
      <Icon name={m?.audio ? "mic" : "text"} size={26} />
    </span>
  );
}

export function EntryCard({
  e,
  onOpen,
}: {
  e: DiaryEntry;
  onOpen: () => void;
}) {
  const { mediaById } = useDiarist();
  const m = mediaById.get(e.id);
  return (
    <div
      className="entry-card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(ev) =>
        (ev.key === "Enter" || ev.key === " ") &&
        (ev.preventDefault(), onOpen())
      }
    >
      <Thumb m={m} />
      <span className="body">
        <span className="snippet">{e.originalText}</span>
        {m?.audio && (
          <AudioPill blob={m.audio} peaks={m.peaks} durationMs={m.durationMs} />
        )}
        <span className="meta">
          {new Date(e.recordedAt).toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
          })}
          {e.inputMode === "voice" && " · spoken"}
          {m?.photo && " · photo"}
          {e.eventTimePrecision === "unknown" && " · date not certain"}
        </span>
      </span>
      <Icon name="chevron" className="chev" />
    </div>
  );
}

export default function Diary() {
  const { entries, mediaById, zone, go, openCapture } = useDiarist();
  const [filter, setFilter] = useState<Filter>("all");

  const groups = useMemo(() => {
    const list = sortByWhen(entries).filter(
      (e) => filter === "all" || kindOf(e, mediaById.get(e.id)) === filter,
    );
    const out: {
      key: string;
      label: string;
      items: DiaryEntry[];
      today: boolean;
    }[] = [];
    const todayKey = dayKey(new Date().toISOString(), zone);
    for (const e of list) {
      const key = dayKey(whenOf(e), zone);
      let g = out.find((x) => x.key === key);
      if (!g) {
        g = {
          key,
          label: dayLabel(whenOf(e), zone),
          items: [],
          today: key === todayKey,
        };
        out.push(g);
      }
      g.items.push(e);
    }
    return out;
  }, [entries, mediaById, filter, zone]);

  return (
    <>
      <div className="chips" role="group" aria-label="Show">
        {(
          [
            ["all", "All"],
            ["notes", "Notes"],
            ["voice", "Voice"],
            ["photos", "Photos"],
          ] as [Filter, string][]
        ).map(([f, label]) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {label}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <Empty
          icon="diary"
          title={entries.length ? "Nothing here yet" : "Your diary is empty"}
        >
          <p>Memories you save will appear here, newest first.</p>
          <button type="button" onClick={() => openCapture()}>
            <Icon name="plus" /> Save a memory
          </button>
        </Empty>
      ) : (
        <ol className="timeline">
          {groups.map((g) => (
            <li key={g.key} className={`tl-day ${g.today ? "today" : ""}`}>
              <span className="tl-date">{g.label}</span>
              {g.items.map((e) => (
                <EntryCard
                  key={e.id}
                  e={e}
                  onOpen={() => go({ name: "entry", id: e.id })}
                />
              ))}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** One memory as a page of a book. */
export function EntryPage({ id }: { id: string }) {
  const { entries, mediaById, zone, go } = useDiarist();
  const list = sortByWhen(entries);
  const idx = list.findIndex((e) => e.id === id);
  const e = list[idx];
  const m = e ? mediaById.get(e.id) : undefined;
  const photo = useObjectUrl(m?.photo);
  if (!e) return <Empty icon="diary" title="This memory isn't here any more" />;

  const date = new Date(whenOf(e)).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: zone,
  });
  const spoken = `${date}. ${e.originalText}`;
  const how = e.inputMode === "voice" ? "You said this" : "You wrote this";

  return (
    <div className="narrow stack">
      <article className="page" aria-label={`Memory from ${date}`}>
        <p className="page-date">
          {dayLabel(whenOf(e), zone)
            .replace(" (Today)", " · Today")
            .replace(" (Yesterday)", " · Yesterday")}
        </p>
        <p className="page-text">{e.originalText}</p>
        {photo && (
          <img
            className="page-photo"
            src={photo}
            alt="Photo saved with this memory"
          />
        )}
        {m?.audio && (
          <AudioPill blob={m.audio} peaks={m.peaks} durationMs={m.durationMs} />
        )}
        <p className="source-line">
          {how} · saved {formatDateTime(e.recordedAt, zone)}
          {e.eventTimePrecision === "unknown"
            ? " · when it happened: not sure"
            : ""}
        </p>
      </article>
      <SpeakButton
        id={`page-${e.id}`}
        text={spoken}
        label="Read this page to me"
      />
      <div className="pager">
        <button
          type="button"
          className="secondary"
          disabled={idx <= 0}
          onClick={() => go({ name: "entry", id: list[idx - 1].id })}
        >
          <Icon name="back" /> Newer
        </button>
        <span className="count">
          Page {idx + 1} of {list.length}
        </span>
        <button
          type="button"
          disabled={idx >= list.length - 1}
          onClick={() => go({ name: "entry", id: list[idx + 1].id })}
        >
          Older <Icon name="chevron" />
        </button>
      </div>
    </div>
  );
}
