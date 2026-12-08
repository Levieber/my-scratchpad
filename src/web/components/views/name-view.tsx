import { useState } from "react";

import { Button } from "@/web/components/shell/button";
import { ChipButton } from "@/web/components/shell/chip";
import { FormField } from "@/web/components/shell/form-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/web/components/shell/popover";
import { Input } from "@/web/components/shell/text-input";
import { refusedName } from "@/web/components/views/view-dialogs";
import { usePickedFor } from "@/web/hooks/layout.hook";
import { type NameRefusal, useViewMutations } from "@/web/hooks/views.hook";

/**
 * Names the search in force. A name already taken is the one failure the person can fix, so the
 * popover stays open and says so.
 */
export function NameView() {
  const { save } = useViewMutations();
  const how = usePickedFor();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [refusal, setRefusal] = useState<NameRefusal | null>(null);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setName("");
        setRefusal(null);
      }}
    >
      <PopoverTrigger render={<ChipButton />}>Save this search</PopoverTrigger>
      <PopoverContent align="start" aria-label="Save this search" className="w-64">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void (async () => {
              const result = await save(name.trim(), how);
              if (result === "saved") setOpen(false);
              else if (result === "taken" || result === "inTrash") setRefusal(result);
            })();
          }}
        >
          <FormField label="View name" error={refusedName(refusal)}>
            <Input
              placeholder="Name this view"
              value={name}
              onValueChange={(next) => {
                setRefusal(null);
                setName(next);
              }}
            />
          </FormField>
          <Button type="submit" size="sm" className="self-end">
            Save
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
