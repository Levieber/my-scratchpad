import { Field as FieldPrimitive } from "@base-ui/react/field";

function FieldRoot(props: FieldPrimitive.Root.Props) {
  return <FieldPrimitive.Root data-slot="pad-field" {...props} />;
}

function FieldLabel(props: FieldPrimitive.Label.Props) {
  return <FieldPrimitive.Label data-slot="pad-field-label" {...props} />;
}

/** Ties a control of its own (`render`) to the field's label, description and error. */
function FieldControl(props: FieldPrimitive.Control.Props) {
  return <FieldPrimitive.Control {...props} />;
}

function FieldDescription(props: FieldPrimitive.Description.Props) {
  return <FieldPrimitive.Description data-slot="pad-field-description" {...props} />;
}

function FieldError(props: FieldPrimitive.Error.Props) {
  return <FieldPrimitive.Error data-slot="pad-field-error" {...props} />;
}

export { FieldControl, FieldDescription, FieldError, FieldLabel, FieldRoot };
