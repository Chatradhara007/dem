// Family tree: Rama in the middle, older generations above, younger below, friends and helpers
// to the side. Lines show how people connect ("Rakshit is your aunt's son" -> line from Kamala).
// Tap a person to hear who they are.
import { useLayoutEffect, useRef, useState } from "react";
import { placeOf, relationCore } from "../../services/people";
import { speak } from "../../speech/webSpeech";

export interface TreePerson {
  key: string;
  name: string;
  relation: string; // "your aunt's son"
  about?: string;
  photo?: string;
  source: "told" | "family";
}

interface Node extends TreePerson { gen: number; circle: boolean; parent: string | null }

const ROW_LABEL: Record<number, string> = { 2: "Grandparents", 1: "Parents, aunts & uncles", 0: "Your generation", [-1]: "Children", [-2]: "Grandchildren", [-3]: "Great-grandchildren" };
const ME = "__me";

function layout(people: TreePerson[]): Node[] {
  const byName = new Map(people.map((p) => [p.name.toLowerCase(), p]));
  const memo = new Map<string, Node>();
  const resolve = (p: TreePerson, depth = 0): Node => {
    const hit = memo.get(p.key);
    if (hit) return hit;
    const pl = placeOf(p.relation);
    let gen = pl.gen;
    let parent: string | null = pl.circle ? null : ME;
    if (pl.via) {
      // Connected through a named person ("Ravi's son") or a relation ("aunt's son").
      const viaName = byName.get(pl.via.toLowerCase());
      const viaRel = people.find((x) => x !== p && relationCore(x.relation).toLowerCase() === pl.via!.toLowerCase());
      const via = viaName ?? viaRel;
      if (via && depth < 5) {
        const v = resolve(via, depth + 1);
        if (viaName) gen = v.gen + pl.gen; // placeOf counted the name's generation as 0
        parent = /wife|husband|spouse|partner|पत्नी|पति|భార్య|భర్త/i.test(p.relation) ? v.key : v.key;
      }
    }
    const n: Node = { ...p, gen: Math.max(-3, Math.min(2, gen)), circle: pl.circle, parent };
    memo.set(p.key, n);
    return n;
  };
  return people.map((p) => resolve(p));
}

export default function FamilyTree({ me, people, onPick, picked }: { me: string; people: TreePerson[]; onPick?: (p: TreePerson) => void; picked?: string | null }) {
  const nodes = layout(people);
  const family = nodes.filter((n) => !n.circle);
  const circle = nodes.filter((n) => n.circle);
  const gens = [...new Set([0, ...family.map((n) => n.gen)])].sort((a, b) => b - a);
  const wrap = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ d: string; dashed: boolean }[]>([]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const draw = () => {
      const box = el.getBoundingClientRect();
      const at = (key: string) => {
        const n = el.querySelector<HTMLElement>(`[data-node="${CSS.escape(key)}"]`);
        if (!n) return null;
        const r = n.getBoundingClientRect();
        return { x: r.left - box.left + r.width / 2, top: r.top - box.top, bottom: r.bottom - box.top, mid: r.top - box.top + r.height / 2, left: r.left - box.left, right: r.right - box.left };
      };
      const out: { d: string; dashed: boolean }[] = [];
      for (const n of family) {
        if (!n.parent) continue;
        const a = at(n.parent), b = at(n.key);
        if (!a || !b) continue;
        if (Math.abs(a.mid - b.mid) < 10) {
          // Same row (wife, sister, cousin): a short side line.
          const [l, r] = a.x < b.x ? [a, b] : [b, a];
          out.push({ d: `M ${l.right} ${l.mid} L ${r.left} ${r.mid}`, dashed: false });
        } else {
          const [up, down] = a.mid < b.mid ? [a, b] : [b, a];
          const y1 = up.bottom, y2 = down.top, my = (y1 + y2) / 2;
          // A line that skips a generation (grandchild straight to Rama) is dashed, so it isn't read as a parent.
          const skips = n.parent === ME && Math.abs(n.gen) >= 2;
          out.push({ d: `M ${up.x} ${y1} C ${up.x} ${my}, ${down.x} ${my}, ${down.x} ${y2}`, dashed: skips });
        }
      }
      setLines(out);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people.map((p) => p.key + p.name + p.relation).join("|")]);

  const say = (n: TreePerson) => speak(`${n.name} is ${n.relation}.${n.about ? ` ${n.about}.` : ""}`, { id: `tree-${n.key}` });
  const card = (n: Node) => (
    <button key={n.key} type="button" className={`tree-node ${n.source}${picked === n.key ? " picked" : ""}`} data-node={n.key} onClick={() => (onPick ? onPick(n) : say(n))} aria-label={`${n.name}, ${n.relation}. Tap to see, edit or remove.`} aria-pressed={picked === n.key}>
      {n.photo ? <img src={n.photo} alt="" /> : <span className="tn-face">{n.name.replace(/^(Dr|Mrs|Mr|Ms)\.?\s+/i, "")[0]}</span>}
      <strong>{n.name}</strong>
      <small>{relationCore(n.relation)}</small>
    </button>
  );

  return (
    <div className="tree">
      <div className="tree-family" ref={wrap}>
        <svg className="tree-lines" aria-hidden="true">
          {lines.map((l, i) => <path key={i} d={l.d} className={l.dashed ? "dashed" : ""} />)}
        </svg>
        {gens.map((g) => {
          const row = family.filter((n) => n.gen === g);
          const half = Math.ceil(row.length / 2);
          return (
            <section key={g} className="tree-row">
              <h3>{ROW_LABEL[g] ?? ""}</h3>
              <div className="tree-nodes">
                {g === 0 ? (
                  <>
                    {row.slice(0, half).map(card)}
                    <div className="tree-node me" data-node={ME}>
                      <span className="tn-face">{me[0]}</span>
                      <strong>{me}</strong>
                      <small>you</small>
                    </div>
                    {row.slice(half).map(card)}
                  </>
                ) : (
                  row.map(card)
                )}
              </div>
            </section>
          );
        })}
      </div>
      {circle.length > 0 && (
        <section className="tree-circle">
          <h3>Friends &amp; helpers</h3>
          <div className="tree-nodes">{circle.map(card)}</div>
        </section>
      )}
    </div>
  );
}
