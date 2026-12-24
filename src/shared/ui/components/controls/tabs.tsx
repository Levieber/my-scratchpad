import type { ComponentProps } from "react";

import {
  Tabs as BaseTabs,
  TabsContent as BaseTabsContent,
  TabsList as BaseTabsList,
  TabsTrigger as BaseTabsTrigger,
} from "@/shared/ui/primitives/tabs";

type BaseTabsProps = ComponentProps<typeof BaseTabs>;

export type TabsProps<T extends string = string> = Omit<
  BaseTabsProps,
  "value" | "defaultValue" | "onValueChange"
> & {
  value?: T | undefined;
  defaultValue?: T | undefined;
  onValueChange?: ((value: T) => void) | undefined;
};

/** Tabs using the app's `value`/`onValueChange` contract and `data-orientation`. */
export function Tabs<T extends string = string>({
  value,
  defaultValue,
  onValueChange,
  ...props
}: TabsProps<T>) {
  return (
    <BaseTabs
      data-slot="pad-tabs"
      value={value}
      defaultValue={defaultValue}
      onValueChange={
        onValueChange
          ? (next) => {
              if (typeof next === "string") onValueChange(next as T);
            }
          : undefined
      }
      {...props}
    />
  );
}

export function TabsList(props: ComponentProps<typeof BaseTabsList>) {
  return <BaseTabsList data-slot="pad-tabs-list" {...props} />;
}

export function TabsTrigger(props: ComponentProps<typeof BaseTabsTrigger>) {
  return <BaseTabsTrigger data-slot="pad-tabs-trigger" {...props} />;
}

export function TabsContent(props: ComponentProps<typeof BaseTabsContent>) {
  return <BaseTabsContent data-slot="pad-tabs-content" {...props} />;
}
