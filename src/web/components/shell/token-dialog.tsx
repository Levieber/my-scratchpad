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
import { provideToken } from "@/web/lib/session";

/**
 * Asks for the access token when the server refuses the one this browser has (or has none).
 * Nothing works without it, so it can't be dismissed: no close button, no Escape, no click
 * outside. Focus starts in the field and stays in the dialog.
 */
export function TokenDialog() {
  const open = useStore(needsToken);
  const [value, setValue] = useState("");
  return (
    <Dialog open={open} dismissible={false}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (value) provideToken(value);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t.shell.accessToken}</DialogTitle>
            <DialogDescription>{t.shell.accessTokenNeeded}</DialogDescription>
          </DialogHeader>
          <FormField label={t.shell.accessToken} labelHidden>
            <Input type="password" placeholder="PAD_TOKEN" value={value} onValueChange={setValue} />
          </FormField>
          <Button type="submit">{t.common.save}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
