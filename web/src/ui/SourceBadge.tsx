import type { Source } from "../services";

/** Shows the route the SDK actually reported. FIXTURE / NONE are never dressed up as a model route. */
export default function SourceBadge({ source }: { source: Source | "NONE" | undefined }) {
  if (!source) return null;
  const text: Record<string, string> = {
    ON_DEVICE: "On this device (Gemini Nano)",
    IN_CLOUD: "Cloud fallback (Gemini)",
    FIXTURE: "Fixture — no model ran",
    NONE: "No model — manual search",
  };
  const cls: Record<string, string> = {
    ON_DEVICE: "badge-device",
    IN_CLOUD: "badge-cloud",
    FIXTURE: "badge-fixture",
    NONE: "badge-fixture",
  };
  return (
    <span className={`badge ${cls[source]}`} data-source={source}>
      {text[source]}
    </span>
  );
}
