// My things: where each thing was last put, as big picture cards. Tap one to hear it.
import { useEffect, useState } from "react";
import type { Entity, MemoryFact } from "@contracts";
import { toldWhen } from "../../services/assistant";
import { speak } from "../../speech/webSpeech";
import { useLang, useT } from "../../i18n";
import { Icon, type IconName } from "../icons";
import { Empty } from "./parts";
import { useDiarist, whenOf } from "./store";

export function itemIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (/glass|spec|चश्म|ऐनक|అద్దాలు/.test(n)) return "glasses";
  if (/key|चाब|తాళ/.test(n)) return "key";
  if (/wallet|purse|बटुआ|पर्स|పర్సు/.test(n)) return "wallet";
  if (/phone|mobile|फ़ोन|फोन|मोबाइल|ఫోన్|మొబైల్/.test(n)) return "phone";
  if (/bag|handbag/.test(n)) return "bag";
  if (/remote/.test(n)) return "remote";
  if (/tablet|pill|medic/.test(n)) return "pill";
  if (/book/.test(n)) return "book";
  return "box";
}

interface Row {
  entity: Entity;
  fact: MemoryFact;
}

export default function MyThings() {
  const { diary, entities, entries, zone, go } = useDiarist();
  const [facts, setFacts] = useState<MemoryFact[] | null>(null);
  const lang = useLang();
  const tr = useT();
  useEffect(() => {
    diary.listFacts().then(setFacts);
  }, [diary, entries]);

  const rows: Row[] = entities
    .filter((e) => e.kind !== "person")
    .map((entity) => {
      const fs = (facts ?? [])
        .filter((f) => f.entityId === entity.id && f.attribute === "location")
        .sort((a, b) => (b.eventTime ?? b.confirmedAt).localeCompare(a.eventTime ?? a.confirmedAt) || b.confirmedAt.localeCompare(a.confirmedAt));
      return fs[0] ? { entity, fact: fs[0] } : null;
    })
    .filter((r): r is Row => Boolean(r));

  if (facts && rows.length === 0) {
    return (
      <Empty icon="glasses" title={tr("tellWhereThings")}>
        <p className="big-hint">{tr("tellWhereHint")}</p>
        <button type="button" className="big-btn" onClick={() => go({ name: "talk", listen: true })}>
          <Icon name="mic" size={32} /> {tr("talk")}
        </button>
      </Empty>
    );
  }

  return (
    <div className="things-grid">
      {rows.map(({ entity, fact }) => {
        const entry = entries.find((e) => e.id === fact.sourceEntryId);
        const verb = /s$/i.test(entity.displayName) ? "are" : "is";
        const sentence =
          lang === "hi" ? `${entity.displayName} ${fact.value} है।` : lang === "te" ? `${entity.displayName} ${fact.value} ఉన్నాయి.` : `Your ${entity.displayName} ${verb} ${fact.value}.`;
        const when = entry && lang === "en" ? toldWhen(entry.recordedAt, zone) : "";
        return (
          <button key={entity.id} type="button" className="thing-card" onClick={() => speak(`${sentence} ${when}`, { id: `thing-${entity.id}` })}>
            <span className="tc-ic">
              <Icon name={itemIcon(entity.displayName)} size={52} />
            </span>
            <span className="tc-name">{entity.displayName}</span>
            <span className="tc-where">{fact.value}</span>
            <span className="tc-when">
              <Icon name="speaker" size={18} /> {entry ? new Date(whenOf(entry)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: zone }) : ""}
            </span>
          </button>
        );
      })}
    </div>
  );
}
