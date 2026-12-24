import { useState } from "react";
import { toast } from "sonner";

import { ShowcaseCard, StateRow } from "@/app/ui/components/dev/workbench-frame";
import { Button } from "@/shared/ui/components/controls/button";
import { FormField } from "@/shared/ui/components/controls/form-field";
import { Input } from "@/shared/ui/components/controls/text-input";
import { ConfirmDialog } from "@/shared/ui/components/overlays/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/components/overlays/dialog";
import { Drawer, DrawerContent } from "@/shared/ui/components/overlays/drawer";

export function OverlayModalsCard() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [destructiveConfirmOpen, setDestructiveConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <>
      <ShowcaseCard title="Dialog, ConfirmDialog, Drawer & Toaster" note="interactive overlays">
        <StateRow label="Modal overlays">
          <Button variant="outline" onClick={() => setDialogOpen(true)}>
            Open dialog
          </Button>
          <Button variant="outline" onClick={() => setConfirmOpen(true)}>
            Confirm action
          </Button>
          <Button variant="outline" destructive onClick={() => setDestructiveConfirmOpen(true)}>
            Destructive confirm
          </Button>
          <Button variant="outline" onClick={() => setDrawerOpen(true)}>
            Open drawer
          </Button>
        </StateRow>

        <StateRow label="Toasts (Toaster)">
          <Button
            variant="outline"
            size="sm"
            onClick={() => toast("Saved locally. Will sync when back online.")}
          >
            Default toast
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => toast.success("Note restored from trash.")}
          >
            Success toast
          </Button>
          <Button
            variant="outline"
            size="sm"
            destructive
            onClick={() => toast.error("Could not save changes.")}
          >
            Error toast
          </Button>
        </StateRow>
      </ShowcaseCard>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sample dialog</DialogTitle>
            <DialogDescription>
              Standard modal dialog on the popover surface with warm focus management.
            </DialogDescription>
          </DialogHeader>
          <FormField label="Label">
            <Input defaultValue="Weekly review" />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setDialogOpen(false)}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Archive snapshot?"
        description="Moves this draft out of the active workspace list."
        confirmLabel="Archive"
        onConfirm={() => setConfirmOpen(false)}
      />

      <ConfirmDialog
        open={destructiveConfirmOpen}
        onOpenChange={setDestructiveConfirmOpen}
        title="Delete note permanently?"
        description="This removes the note and all of its revisions."
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => setDestructiveConfirmOpen(false)}
      />

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent aria-label="Sample drawer">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold">Sample drawer</h2>
            <Button variant="ghost" size="sm" onClick={() => setDrawerOpen(false)}>
              Close
            </Button>
          </div>
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            <p className="text-caption text-muted-foreground">
              Slides in from the right over the page, full width on phones.
            </p>
            <FormField label="Status">
              <Input defaultValue="In progress" />
            </FormField>
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
