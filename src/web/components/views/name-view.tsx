import { useState } from "react";

import { QueryProblems } from "@/web/components/notes/query-problems";
import { Button } from "@/web/components/shell/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/web/components/shell/dialog";
import { FormField } from "@/web/components/shell/form-field";
import { Input } from "@/web/components/shell/text-input";
import { refusedName } from "@/web/components/views/view-dialogs";
import { usePickedFor } from "@/web/hooks/layout.hook";
import { useSearch } from "@/web/hooks/search.hook";
import { useStore } from "@/web/hooks/store.hook";
import { type NameRefusal, namingView, useViewMutations } from "@/web/hooks/views.hook";
import { t } from "@/web/lib/lang";

/**
 * Names the search in force (the notes' header's Save view). A name already taken is the one
 * failure the person can fix, so the dialog stays open and says so.
 */
export function NameViewDialog() {
  const open = useStore(namingView);
  const { save } = useViewMutations();
  const { q } = useSearch();
  const how = usePickedFor();
  const [name, setName] = useState("");
  const [refusal, setRefusal] = useState<NameRefusal | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        namingView.set(next);
        setName("");
        setRefusal(null);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void (async () => {
              const result = await save(name.trim(), how);
              // Always mounted, so the next search named starts from an empty field.
              if (result === "saved") {
                namingView.set(false);
                setName("");
              } else if (result === "taken" || result === "inTrash") setRefusal(result);
            })();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t.views.saveSearch}</DialogTitle>
          </DialogHeader>
          <FormField label={t.views.viewName} error={refusedName(refusal)}>
            <Input
              placeholder={t.views.namePlaceholder}
              value={name}
              onValueChange={(next) => {
                setRefusal(null);
                setName(next);
              }}
            />
          </FormField>
          <QueryProblems q={q} />
          <Button type="submit" className="self-end">
            {t.common.save}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
