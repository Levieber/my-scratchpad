import { type ComponentProps, useContext } from "react";

import { InFormField } from "@/shared/ui/components/controls/form-field";
import { FieldControl } from "@/shared/ui/primitives/field";
import { Input as BaseInput } from "@/shared/ui/primitives/input";
import { Textarea as BaseTextarea } from "@/shared/ui/primitives/textarea";

type BaseInputProps = ComponentProps<typeof BaseInput>;
type BaseTextareaProps = ComponentProps<typeof BaseTextarea>;

export type InputProps = Omit<BaseInputProps, "onValueChange"> & {
  onValueChange?: ((value: string) => void) | undefined;
};

export type TextareaProps = BaseTextareaProps & {
  onValueChange?: ((value: string) => void) | undefined;
};

/** Single-line text input (at least 1rem at every width, `value`/`onValueChange`). */
export function Input({ onValueChange, onChange, ...props }: InputProps) {
  return (
    <BaseInput
      data-slot="pad-input"
      onChange={
        onValueChange || onChange
          ? (e) => {
              onValueChange?.(e.target.value);
              onChange?.(e);
            }
          : undefined
      }
      {...props}
    />
  );
}

/** Multi-line text input (at least 1rem at every width, `value`/`onValueChange`). */
export function Textarea({ onValueChange, onChange, ...props }: TextareaProps) {
  const labelled = useContext(InFormField);
  const textarea = (
    <BaseTextarea
      data-slot="pad-textarea"
      onChange={
        onValueChange || onChange
          ? (e) => {
              onValueChange?.(e.target.value);
              onChange?.(e);
            }
          : undefined
      }
      {...props}
    />
  );
  return labelled ? <FieldControl render={textarea} /> : textarea;
}
