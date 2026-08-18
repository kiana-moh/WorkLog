import { ArrowClockwise16Regular, ErrorCircle20Regular } from "@fluentui/react-icons";
import { Button } from "./Button";
import { cn } from "./cn";

/*
 * ErrorState — icon + a literal description of the cause + an optional retry
 * action. `onRetry` may be supplied by client consumers; when omitted, no retry
 * control renders. Copy names the cause ("GitHub sync failed — showing cached
 * issues."), never an apology.
 */
export interface ErrorStateProps {
  description: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  description,
  onRetry,
  retryLabel = "Retry",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-4 py-12 text-center",
        className,
      )}
    >
      <ErrorCircle20Regular className="text-status-critical" aria-hidden />
      <p className="max-w-md text-body text-secondary">{description}</p>
      {onRetry && (
        <Button variant="secondary" size="small" icon={<ArrowClockwise16Regular />} onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
