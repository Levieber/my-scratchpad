import { AUTHORING_LANG, unreadBlock } from "@/modules/blocks/domain/authoring-errors";
import type { ComponentError, ComponentName } from "@/modules/blocks/domain/components";
import { AlertCard } from "@/shared/ui/components/messages/alert-card";
import { t } from "@/shared/ui/helpers/lang";

/** Shown to editors in the Read view in place of a component block that can't be read. */
export function ComponentErrorCallout({
  name,
  errors,
}: {
  name: ComponentName;
  errors: readonly ComponentError[];
}) {
  return (
    <AlertCard
      slot="pad-component-error"
      tone="error"
      label={t.components.errorRegion(name)}
      className="my-3"
    >
      <AuthoringReasons {...unreadBlock(name, errors)} />
    </AlertCard>
  );
}

/** What is wrong with something written by hand, one line for each mistake. */
export const AuthoringReasons = ({
  heading,
  reasons,
}: {
  heading?: string;
  reasons: readonly string[];
}) => (
  <div lang={AUTHORING_LANG} className="flex flex-col gap-1">
    {heading && (
      <>
        <strong className="font-semibold">{heading}</strong>{" "}
      </>
    )}
    {reasons.length === 1 ? (
      <p>{reasons[0]}</p>
    ) : (
      <ul className="flex flex-col gap-1">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    )}
  </div>
);
