import { originWords } from "@/shared/author";
import type { AuthorizationRequest } from "@/shared/oauth";
import { SingleChoice, SingleChoiceItem } from "@/web/components/shell/choice";
import { FormField } from "@/web/components/shell/form-field";
import { Input } from "@/web/components/shell/text-input";
import type { ConsentAnswer } from "@/web/lib/api-access";
import { t } from "@/web/lib/lang";

type Writer = Pick<ConsentAnswer, "as" | "author">;

/**
 * Who the app's changes will be recorded as: the person, or a name they can change, so that
 * several programs of one maker can write as one author. Where they come from is the server's to
 * say, and only told.
 */
export function ConsentWriter({
  request,
  writer,
  onChange,
}: {
  request: AuthorizationRequest;
  writer: Writer;
  onChange: (next: Partial<Writer>) => void;
}) {
  const client = request.allowed_clients.join(t.query.or) || null;
  const origin = originWords({ client, caller: request.caller });
  return (
    <div className="flex flex-col gap-2.5">
      <span id="pad-consent-as" className="text-sm font-semibold">
        {t.oauth.writesAs}
      </span>
      <SingleChoice<Writer["as"]>
        aria-labelledby="pad-consent-as"
        value={writer.as}
        onValueChange={(as) => onChange({ as })}
        className="flex-wrap"
      >
        <SingleChoiceItem value="app">{t.oauth.asApp}</SingleChoiceItem>
        <SingleChoiceItem value="human">{t.oauth.asHuman}</SingleChoiceItem>
      </SingleChoice>
      {writer.as === "app" && (
        <FormField label={t.oauth.author}>
          <Input
            value={writer.author}
            maxLength={40}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            onValueChange={(author) => onChange({ author })}
          />
        </FormField>
      )}
      {origin && (
        <p className="text-xs text-muted-foreground wrap-break-word">
          {t.oauth.alsoRecorded} {origin}
        </p>
      )}
    </div>
  );
}
