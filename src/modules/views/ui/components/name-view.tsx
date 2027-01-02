import { useState } from "react";

import { QueryProblems } from "@/modules/search/ui/components/query-problems";
import { useSearchValue } from "@/modules/search/ui/hooks/search.hook";
import { usePickedFor } from "@/modules/views/ui/hooks/layout.hook";
import { useViewForm } from "@/modules/views/ui/hooks/view-form.hook";
import { namingView, useViewMutations } from "@/modules/views/ui/hooks/views.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Notice } from "@/shared/ui/components/messages/notice";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

function NameViewForm() {
  const { save } = useViewMutations();
  const q = useSearchValue((s) => s.q);
  const how = usePickedFor();
  const [name, setName] = useState("");
  const { pending, nameError, failed, edited, send } = useViewForm(namingView, false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        void send(() => save(name.trim(), how));
      }}
    >
      <DialogHeader>
        <DialogTitle>{t.views.saveSearch}</DialogTitle>
      </DialogHeader>
      <FormField label={t.views.viewName} error={nameError}>
        <Input
          placeholder={t.views.namePlaceholder}
          value={name}
          readOnly={pending}
          onValueChange={(next) => {
            edited();
            setName(next);
          }}
        />
      </FormField>
      <QueryProblems q={q} />
      {failed && <Notice tone="error">{failed}</Notice>}
      <Button type="submit" className="self-end" pending={pending}>
        {t.common.save}
      </Button>
    </form>
  );
}

/** Names the search in force (the notes' header's Save view). */
export function NameViewDialog() {
  const open = useStore(namingView);
  return (
    <Dialog open={open} onOpenChange={(next) => namingView.set(next)}>
      <DialogContent className="sm:max-w-sm">
        <NameViewForm />
      </DialogContent>
    </Dialog>
  );
}
