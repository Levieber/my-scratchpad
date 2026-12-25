import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared/ui/components/controls/button";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Notice } from "@/shared/ui/components/messages/notice";
import { t } from "@/shared/ui/helpers/lang";

type CreatedLinkProps = { title: string; hint: string; url: string; copiedNotice: string };

/** A link just made, whose secret is shown this once, with a way to copy it. */
export function CreatedLink({ title, hint, url, copiedNotice }: CreatedLinkProps) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3.5 max-wide:p-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold wrap-anywhere">{title}</span>
        <span className="text-caption text-muted-foreground">{hint}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input readOnly value={url} aria-label={title} className="min-w-0 flex-1 font-mono" />
        <Button variant="outline" onClick={() => void copy()}>
          <CopyIcon aria-hidden />
          {t.users.copyLink}
        </Button>
      </div>
      {copied && <Notice tone="success">{copiedNotice}</Notice>}
    </div>
  );
}
