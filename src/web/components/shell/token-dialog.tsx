import { useState } from "react";

import { Button } from "@/web/components/shell/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/web/components/shell/dialog";
import { FormField } from "@/web/components/shell/form-field";
import { Input } from "@/web/components/shell/text-input";
import { useStore } from "@/web/hooks/store.hook";
import { needsToken } from "@/web/lib/failures";
import { t } from "@/web/lib/lang";
import { signIn } from "@/web/lib/session";

/**
 * Asks for the access token when the server says this browser isn't signed in. Nothing works
 * without it, so it can't be dismissed: no close button, no Escape, no click outside. Focus starts
 * in the field and stays in the dialog.
 */
export function TokenDialog() {
  const open = useStore(needsToken);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async () => {
    setPending(true);
    const failed = await signIn(value);
    setPending(false);
    setError(failed);
    if (failed === null) setValue("");
  };
  return (
    <Dialog open={open} dismissible={false}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (value && !pending) void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t.shell.accessToken}</DialogTitle>
            <DialogDescription>{t.shell.accessTokenNeeded}</DialogDescription>
          </DialogHeader>
          <FormField label={t.shell.accessToken} labelHidden>
            <Input type="password" placeholder="PAD_TOKEN" value={value} onValueChange={setValue} />
          </FormField>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {t.shell.signIn}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
