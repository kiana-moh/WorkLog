import { DocumentDismiss20Regular } from "@fluentui/react-icons";
import { EmptyState } from "../ui/EmptyState";
import { PageHeader } from "../ui/PageHeader";

/*
 * Placeholder page body: the page's header plus a literal "Not yet implemented."
 * empty state, so navigation is fully traversable before feature work lands.
 */
export function NotImplemented({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState icon={<DocumentDismiss20Regular />} description="Not yet implemented." />
    </>
  );
}
