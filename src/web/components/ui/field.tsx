import { Field as FieldPrimitive } from "@base-ui/react/field";

function FieldRoot(props: FieldPrimitive.Root.Props) {
  return <FieldPrimitive.Root data-slot="pad-field" {...props} />;
}

function FieldLabel(props: FieldPrimitive.Label.Props) {
  return <FieldPrimitive.Label data-slot="pad-field-label" {...props} />;
}

function FieldError(props: FieldPrimitive.Error.Props) {
  return <FieldPrimitive.Error data-slot="pad-field-error" {...props} />;
}

export { FieldError, FieldLabel, FieldRoot };
