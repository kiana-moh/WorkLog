"use client";
/*
 * Logo — loads the company logo with a graceful fallback chain:
 *   1. /assets/company-logo.svg        (a company drops theirs here; gitignored)
 *   2. /assets/company-logo.default.svg (the committed generic Worklog mark)
 *   3. COMPANY_NAME text                (if no image loads at all)
 *
 * `companyName` comes from the server (env.COMPANY_NAME); this component is a
 * client component only so it can catch <img> load errors and step down the
 * chain. `compact` shows just the mark (collapsed sidebar).
 */
import { useState } from "react";
import { cn } from "../ui/cn";

const LOADED = "/assets/company-logo.svg";
const DEFAULT = "/assets/company-logo.default.svg";

export function Logo({ companyName, compact = false }: { companyName: string; compact?: boolean }) {
  const [src, setSrc] = useState(LOADED);
  const [textOnly, setTextOnly] = useState(false);

  if (textOnly) {
    return (
      <span className="select-none truncate text-subheading font-semibold tracking-tight text-primary">
        {companyName}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={companyName}
      className={cn("block h-7 w-auto select-none", compact ? "max-w-7" : "max-w-[160px]")}
      onError={() => {
        // Step down the chain: loaded → default → text.
        if (src !== DEFAULT) setSrc(DEFAULT);
        else setTextOnly(true);
      }}
    />
  );
}
