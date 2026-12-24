import { CheckIcon, CopyIcon, LinkIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type MouseEvent,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { opensElsewhere } from "@/app/ui/helpers/routes";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { t } from "@/shared/ui/helpers/lang";

/**
 * What a page made for reading adds to a note: a link on each section's heading, and a button that
 * copies a code block. Null elsewhere (a card's glimpse, the editor's Read view).
 */
export type ReadingTools = {
  hrefOf: (heading: string) => string;
  goTo: (heading: string) => void;
};
export const Reading = createContext<ReadingTools | null>(null);

// Waits for a hover only where there is one to wait for, and never from the keyboard.
const ON_HOVER = "desktop-mouse:opacity-0 desktop-mouse:focus-visible:opacity-100 print:hidden";

/** A section's heading (`h2`, `h3`), which can be linked to where the page says how. */
export const sectionHeading = (Tag: "h2" | "h3", className: string) =>
  function SectionHeading({ children, id, ...props }: ComponentProps<"h2">) {
    const tools = useContext(Reading);
    const own = useId();
    if (!tools || !id)
      return (
        <Tag {...props} id={id} className={className}>
          {children}
        </Tag>
      );
    const follow = (e: MouseEvent) => {
      if (opensElsewhere(e)) return;
      e.preventDefault();
      tools.goTo(id);
    };
    return (
      // Named by its text alone, without its link's.
      <Tag
        {...props}
        id={id}
        aria-labelledby={`${own}-text`}
        className={`${className} group/heading outline-none`}
      >
        <span id={`${own}-text`} data-heading-text>
          {children}
        </span>
        <a
          href={tools.hrefOf(id)}
          onClick={follow}
          aria-labelledby={`${own}-link ${own}-text`}
          className={`ml-1 inline-grid size-6 place-items-center rounded-sm align-middle text-muted-foreground hover:text-foreground focus-ring desktop-mouse:group-hover/heading:opacity-100 ${ON_HOVER}`}
        >
          <span id={`${own}-link`} className="sr-only">
            {t.visitor.linkTo}
          </span>
          <LinkIcon className="size-4" aria-hidden />
        </a>
      </Tag>
    );
  };

/** A code block, with a button that copies it where the page is for reading. */
export const codeBlock = (className: string) =>
  function CodeBlock(props: ComponentProps<"pre">) {
    const tools = useContext(Reading);
    const code = useRef<HTMLPreElement>(null);
    const [copied, setCopied] = useState(false);
    useEffect(() => {
      if (!copied) return undefined;
      const shown = setTimeout(() => setCopied(false), 2000);
      return () => clearTimeout(shown);
    }, [copied]);
    if (!tools) return <pre {...props} className={className} />;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(code.current?.textContent ?? "");
        setCopied(true);
        toast.success(t.visitor.codeCopied, { id: "code-copied" });
      } catch {
        toast.error(t.visitor.codeNotCopied, { id: "code-copied" });
      }
    };
    return (
      <div className="group/code relative">
        <pre {...props} ref={code} className={`${className} pr-12 print:pr-3`} />
        <IconButton
          label={t.visitor.copyCode}
          size="icon-sm"
          className={`absolute top-1.5 right-0 w-11 rounded-l-none bg-muted desktop-mouse:group-hover/code:opacity-100 ${ON_HOVER}`}
          onClick={() => void copy()}
        >
          {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
        </IconButton>
      </div>
    );
  };
