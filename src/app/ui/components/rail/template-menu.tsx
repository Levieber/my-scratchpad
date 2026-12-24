import { ChevronDownIcon, FileTextIcon } from "lucide-react";

import { startFromTemplate, useTemplates } from "@/modules/notes/ui/hooks/templates.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { Loading } from "@/shared/ui/components/messages/loading";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/shared/ui/components/overlays/menu";
import { t } from "@/shared/ui/helpers/lang";

/**
 * The other half of New: a menu of the `kind:template` notes, each making a note from it. With
 * none, it says how to make one. `onPick` runs first, so a phone's drawer closes onto the note.
 */
export function TemplateMenu({ onPick }: { onPick?: (() => void) | undefined }) {
  const templates = useTemplates();
  const onAction = (id: string) => {
    const picked = templates?.find((template) => template.id === id);
    if (!picked) return;
    onPick?.();
    startFromTemplate(picked);
  };
  return (
    <Menu onAction={onAction}>
      <MenuTrigger
        render={
          <Button
            size="icon"
            className="w-7 rounded-l-none border-l-primary-foreground/30 data-open:bg-primary/80"
          />
        }
        aria-label={t.shell.newFromTemplate}
      >
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuContent align="end" className="w-auto min-w-52 max-w-[min(20rem,90vw)]">
        {templates === undefined ? (
          <Loading className="px-2 py-1.5" />
        ) : templates.length ? (
          templates.map((template) => (
            <MenuItem key={template.id} value={template.id}>
              <FileTextIcon />
              <span className="min-w-0 truncate" title={template.title}>
                {template.title.trim() || t.shell.untitledTemplate}
              </span>
            </MenuItem>
          ))
        ) : (
          <p className="px-2 py-1.5 text-sm">
            {t.shell.noTemplates}
            <span className="block text-xs text-muted-foreground">{t.shell.noTemplatesHint}</span>
          </p>
        )}
      </MenuContent>
    </Menu>
  );
}
