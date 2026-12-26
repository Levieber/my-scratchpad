import { useState } from "react";

import { limitTag } from "@/modules/access/domain/limit";
import type { CreateTokenInput } from "@/modules/access/domain/schemas";
import type { Scope } from "@/modules/access/domain/scopes";
import type { TokenExpiry } from "@/modules/access/domain/tokens";
import { LimitField } from "@/modules/access/ui/components/limit-field";
import { PermissionsPicker } from "@/modules/access/ui/components/permissions";
import { canBeLimited } from "@/modules/access/ui/helpers/limit";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Select } from "@/shared/ui/components/controls/select";
import { Input } from "@/shared/ui/components/controls/text-input";
import { t } from "@/shared/ui/helpers/lang";

export function TokensCreateForm({
  availableScopes,
  disabled,
  creating,
  onCreate,
}: {
  availableScopes: readonly Scope[];
  disabled: boolean;
  creating: boolean;
  onCreate: (input: CreateTokenInput) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["notes:read:self"]);
  const [expiresIn, setExpiresIn] = useState<TokenExpiry>("30d");
  const [author, setAuthor] = useState<"human" | "token">("token");
  const [client, setClient] = useState("");
  const [caller, setCaller] = useState("");
  const [limitedTo, setLimitedTo] = useState("");
  const tag = limitTag(limitedTo);
  // A limit takes the other permissions away, and gives them back when it is cleared.
  const offered = tag === null ? availableScopes : availableScopes.filter((s) => canBeLimited([s]));
  const held = scopes.filter((s) => offered.includes(s));

  const submit = async () => {
    if (!name.trim() || held.length === 0) return;
    const ok = await onCreate({
      name: name.trim(),
      scopes: held,
      expires_in: expiresIn,
      author,
      ...(client.trim() && { client: client.trim() }),
      ...(caller.trim() && { caller: caller.trim() }),
      ...(tag !== null && { limit: { tag } }),
    });
    if (ok) {
      setName("");
      setClient("");
      setCaller("");
      setLimitedTo("");
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="@container flex flex-col gap-4 rounded-lg border border-border bg-card p-4 max-wide:p-3"
    >
      <div className="grid gap-3 @lg:grid-cols-2">
        <FormField label={t.settings.tokenName}>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.settings.tokenNamePlaceholder}
            disabled={disabled || creating}
          />
        </FormField>
        <div className="flex min-w-0 flex-wrap items-end gap-3">
          <FormField label={t.settings.tokenExpiry}>
            <Select
              label={t.settings.tokenExpiry}
              value={expiresIn}
              onValueChange={(v) => setExpiresIn(v as TokenExpiry)}
              options={[
                { value: "1h", label: t.settings.tokenExpiry1h },
                { value: "1d", label: t.settings.tokenExpiry1d },
                { value: "30d", label: t.settings.tokenExpiry30d },
                { value: "never", label: t.settings.tokenExpiryNever },
              ]}
              disabled={disabled || creating}
            />
          </FormField>
          <FormField label={t.settings.tokenAuthor}>
            <Select
              label={t.settings.tokenAuthor}
              value={author}
              onValueChange={(v) => setAuthor(v as typeof author)}
              options={[
                { value: "token", label: t.settings.tokenAuthorToken },
                { value: "human", label: t.settings.tokenAuthorHuman },
              ]}
              disabled={disabled || creating}
            />
          </FormField>
        </div>
        <FormField label={t.settings.tokenClient}>
          <Input
            value={client}
            onChange={(e) => setClient(e.target.value)}
            disabled={disabled || creating}
          />
        </FormField>
        <FormField label={t.settings.tokenCaller}>
          <Input
            value={caller}
            onChange={(e) => setCaller(e.target.value)}
            disabled={disabled || creating}
          />
        </FormField>
      </div>

      <LimitField value={limitedTo} onChange={setLimitedTo} disabled={disabled || creating} />

      <PermissionsPicker
        available={offered}
        selected={held}
        onChange={(next) => setScopes([...scopes.filter((s) => !offered.includes(s)), ...next])}
        disabled={disabled || creating}
      />

      <div className="flex justify-end">
        <Button
          type="submit"
          pending={creating}
          disabled={disabled || !name.trim() || held.length === 0}
        >
          {t.settings.createToken}
        </Button>
      </div>
    </form>
  );
}
