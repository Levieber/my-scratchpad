import { useState } from "react";

import { QueryProblems } from "@/modules/search/ui/components/query-problems";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
import { refusedName } from "@/modules/views/ui/components/view-dialogs";
import { usePickedFor } from "@/modules/views/ui/hooks/layout.hook";
import {
  type NameRefusal,
  namingView,
  useViewMutations,
} from "@/modules/views/ui/hooks/views.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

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
